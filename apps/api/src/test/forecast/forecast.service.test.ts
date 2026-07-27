import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { run, get, detail, updateManual, finalize, resetByFg } from "../../modules/application/forecast/forecast.service.js";

const ACTOR = "forecast.service@test.local";
const FG_PREFIX = "FC-SVC-";
const CHANNEL_PREFIX = "FC_SVC_";

async function cleanup() {
    await prisma.forecast.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.fGSafetyStock.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.fGIssuance.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.fGStock.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.finishGoodForecastParam.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: FG_PREFIX } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: CHANNEL_PREFIX } } });
}

async function createFg(suffix: string, params: { z_value?: number; lead_time?: number } = {}) {
    const fg = await prisma.finishGood.create({
        data: {
            code: `${FG_PREFIX}${suffix}`,
            slug: `${FG_PREFIX}${suffix}`.toLowerCase(),
            name: `Forecast Service ${suffix}`,
            updated_by: ACTOR,
        },
    });
    await prisma.finishGoodForecastParam.create({
        data: { fg_id: fg.id, z_value: params.z_value ?? 1.65, lead_time: params.lead_time ?? 30 },
    });
    return fg;
}

async function createChannel(suffix: string) {
    return prisma.issuanceChannel.create({
        data: { code: `${CHANNEL_PREFIX}${suffix}`, name: `Forecast Service ${suffix}`, created_by: ACTOR },
    });
}

beforeEach(cleanup);
afterEach(cleanup);

describe("forecast.service.run", () => {
    test("throws NotFoundError when the target fg_id doesn't exist", async () => {
        await expect(
            run({ fg_id: crypto.randomUUID(), start_month: 1, start_year: 2026, horizon: 3, model_used: "AUTO" }, ACTOR),
        ).rejects.toThrow("FG tidak ditemukan");
    });

    test("creates Forecast + FGSafetyStock rows from real FGIssuance history", async () => {
        const fg = await createFg("RUN1");
        const channel = await createChannel("RUN1");
        for (let i = 0; i < 12; i++) {
            await prisma.fGIssuance.create({
                data: { fg_id: fg.id, channel_id: channel.id, year: 2025, month: i + 1, qty: 100 + i, created_by: ACTOR },
            });
        }

        const result = await run({ fg_id: fg.id, start_month: 1, start_year: 2026, horizon: 3, model_used: "AUTO" }, ACTOR);
        expect(result.processed_records).toBe(3);

        const rows = await prisma.forecast.findMany({ where: { fg_id: fg.id }, orderBy: { month: "asc" } });
        expect(rows).toHaveLength(3);
        expect(rows[0]?.is_actionable).toBe(true);
        expect(Number(rows[0]?.base_forecast)).toBeGreaterThan(0);
        expect(rows[0]?.updated_by).toBe(ACTOR);

        const ss = await prisma.fGSafetyStock.findFirst({ where: { fg_id: fg.id } });
        expect(ss).not.toBeNull();
    });

    test("throws BadRequestError when the FG exists but has zero anchor-month issuance history", async () => {
        const fg = await createFg("RUN2");
        await expect(
            run({ fg_id: fg.id, start_month: 1, start_year: 2026, horizon: 3, model_used: "AUTO" }, ACTOR),
        ).rejects.toThrow("Tidak ada data issuance");
    });
});

describe("forecast.service.get", () => {
    test("returns empty items when search matches no FG", async () => {
        const result = await get({
            search: `${FG_PREFIX}NOPE`, start_month: 1, start_year: 2026, horizon: 3,
            page: 1, take: 25, sortBy: "code", sortOrder: "asc",
        });
        expect(result.items).toEqual([]);
        expect(result.total).toBe(0);
        expect(result.page).toBe(1);
        expect(result.take).toBe(25);
    });

    test("sortBy=need_produce paginates from Forecast, not FinishGood — FGs never run() for the anchor period drop out", async () => {
        const withForecast = await createFg("NP1");
        const withoutForecast = await createFg("NP2");
        const channel = await createChannel("NP1");
        for (let i = 0; i < 12; i++) {
            await prisma.fGIssuance.create({
                data: { fg_id: withForecast.id, channel_id: channel.id, year: 2025, month: i + 1, qty: 50, created_by: ACTOR },
            });
        }
        await run({ fg_id: withForecast.id, start_month: 1, start_year: 2026, horizon: 1, model_used: "AUTO" }, ACTOR);

        const result = await get({
            search: FG_PREFIX, start_month: 1, start_year: 2026, horizon: 1,
            page: 1, take: 25, sortBy: "need_produce", sortOrder: "desc",
        });
        expect(result.total).toBe(1);
        expect(result.items.map((d) => d.fg_id)).toEqual([withForecast.id]);
        expect(result.items.some((d) => d.fg_id === withoutForecast.id)).toBe(false);
    });
});

describe("forecast.service.detail", () => {
    test("throws NotFoundError when the FG doesn't exist", async () => {
        await expect(detail(crypto.randomUUID(), 1, 2026)).rejects.toThrow("FG tidak ditemukan");
    });

    test("throws NotFoundError when the FG exists but hasn't been run() for the period", async () => {
        const fg = await createFg("DT1");
        await expect(detail(fg.id, 1, 2026)).rejects.toThrow("belum di-run");
    });

    test("returns the full ResponseForecastDTO shape, not a raw Forecast row", async () => {
        const fg = await createFg("DT2");
        const channel = await createChannel("DT2");
        for (let i = 0; i < 12; i++) {
            await prisma.fGIssuance.create({
                data: { fg_id: fg.id, channel_id: channel.id, year: 2025, month: i + 1, qty: 80, created_by: ACTOR },
            });
        }
        await run({ fg_id: fg.id, start_month: 1, start_year: 2026, horizon: 2, model_used: "AUTO" }, ACTOR);

        const result = await detail(fg.id, 1, 2026, 2);
        expect(result.fg_id).toBe(fg.id);
        expect(result.fg_code).toBe(fg.code);
        expect(result.fg_name).toBe(fg.name);
        expect(result.monthly_data).toHaveLength(2);
        expect(result.safety_stock_summary).not.toBeNull();
        expect(typeof result.total_forecast).toBe("number");
    });
});

const forecastFor = (year: number, month: number) => new Date(Date.UTC(year, month - 1, 1));

describe("forecast.service.updateManual", () => {
    test("throws ConflictError when the target period is FINALIZED", async () => {
        const fg = await createFg("MU1");
        await prisma.forecast.create({
            data: {
                fg_id: fg.id, month: 1, year: 2026, status: "FINALIZED", is_actionable: true,
                base_forecast: 100, final_forecast: 100,
                forecast_for: forecastFor(2026, 1), generated_in: new Date(),
            },
        });
        await expect(
            updateManual({ fg_id: fg.id, month: 1, year: 2026, additional_ratio: 5 }, ACTOR),
        ).rejects.toThrow("sudah di-finalize");
    });

    test("throws NotFoundError when no row exists for the period", async () => {
        const fg = await createFg("MU2");
        await expect(
            updateManual({ fg_id: fg.id, month: 1, year: 2026, additional_ratio: 5 }, ACTOR),
        ).rejects.toThrow("belum di-run");
    });
});

describe("forecast.service.finalize", () => {
    test("flips DRAFT/ADJUSTED rows to FINALIZED for a period", async () => {
        const fg1 = await createFg("FIN1");
        const fg2 = await createFg("FIN2");
        for (const fg of [fg1, fg2]) {
            await prisma.forecast.create({
                data: {
                    fg_id: fg.id, month: 5, year: 2026, status: "DRAFT",
                    base_forecast: 10, final_forecast: 10,
                    forecast_for: forecastFor(2026, 5), generated_in: new Date(),
                },
            });
        }
        const result = await finalize({ month: 5, year: 2026 }, ACTOR);
        expect(result.count).toBe(2);
        const rows = await prisma.forecast.findMany({ where: { fg_id: { in: [fg1.id, fg2.id] } } });
        expect(rows.every((r) => r.status === "FINALIZED")).toBe(true);
        expect(rows.every((r) => r.updated_by === ACTOR)).toBe(true);
    });
});

describe("forecast.service.resetByFg", () => {
    test("deletes forecast + safety stock rows together via $transaction", async () => {
        const fg = await createFg("RST1");
        await prisma.forecast.create({
            data: {
                fg_id: fg.id, month: 6, year: 2026, base_forecast: 1, final_forecast: 1,
                forecast_for: forecastFor(2026, 6), generated_in: new Date(),
            },
        });
        await prisma.fGSafetyStock.create({
            data: {
                fg_id: fg.id, month: 6, year: 2026, mean_absolute_error: 0,
                safety_stock_quantity: 0, safety_stock_ratio: 0, z_value_used: 1.65,
            },
        });

        const result = await resetByFg(fg.id);
        expect(result).toEqual({ forecast: 1, safety_stock: 1 });
        expect(await prisma.forecast.count({ where: { fg_id: fg.id } })).toBe(0);
    });
});

describe("forecast.service — Mother Formula", () => {
    test("final_forecast = base * (1 + (ss% + add%)/100) for the actionable month", async () => {
        const fg = await createFg("MF1", { z_value: 1.65, lead_time: 30 });
        const channel = await createChannel("MF1");
        for (let m = 1; m <= 12; m++) {
            await prisma.fGIssuance.create({
                data: { fg_id: fg.id, channel_id: channel.id, year: 2025, month: m, qty: 100 + m, created_by: ACTOR },
            });
        }

        await run({ fg_id: fg.id, start_month: 3, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);

        const row = await prisma.forecast.findFirstOrThrow({ where: { fg_id: fg.id, month: 3, year: 2026 } });
        const ss = await prisma.fGSafetyStock.findFirstOrThrow({ where: { fg_id: fg.id } });
        const expectedFinal =
            Number(row.base_forecast) * (1 + (Number(ss.safety_stock_ratio) + Number(row.additional_ratio ?? 0)) / 100);
        expect(Number(row.final_forecast)).toBeGreaterThan(0);
        expect(Number(row.final_forecast)).toBeCloseTo(expectedFinal, 0);
    });
});

describe("forecast.service — lead_time toggle", () => {
    let originalSetting: { use_lead_time: boolean } | null = null;

    beforeEach(async () => {
        originalSetting = await prisma.forecastSetting.findUnique({ where: { id: 1 } });
    });

    afterEach(async () => {
        if (originalSetting) {
            await prisma.forecastSetting.update({
                where: { id: 1 }, data: { use_lead_time: originalSetting.use_lead_time },
            });
        } else {
            await prisma.forecastSetting.deleteMany({ where: { id: 1 } });
        }
    });

    test("use_lead_time=false makes the lead_time factor 1 (ss_qty = z * mae)", async () => {
        await prisma.forecastSetting.upsert({
            where: { id: 1 }, create: { id: 1, use_lead_time: false }, update: { use_lead_time: false },
        });
        const fg = await createFg("LT1", { z_value: 2, lead_time: 60 });
        const channel = await createChannel("LT1");
        for (let i = 0; i < 3; i++) {
            await prisma.fGIssuance.create({
                data: { fg_id: fg.id, channel_id: channel.id, year: 2025, month: i + 10, qty: 50 + i * 10, created_by: ACTOR },
            });
        }

        await run({ fg_id: fg.id, start_month: 4, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);

        const ss = await prisma.fGSafetyStock.findFirstOrThrow({ where: { fg_id: fg.id } });
        expect(Number(ss.safety_stock_quantity)).toBeCloseTo(2 * Number(ss.mean_absolute_error), 5);
    });
});

describe("forecast.service — FINALIZED lock", () => {
    test("rerun() against a FINALIZED period does not mutate safety stock", async () => {
        const fg = await createFg("FL1", { z_value: 1.65, lead_time: 30 });
        const channel = await createChannel("FL1");
        for (let m = 1; m <= 12; m++) {
            await prisma.fGIssuance.create({
                data: { fg_id: fg.id, channel_id: channel.id, year: 2025, month: m, qty: 100 + m, created_by: ACTOR },
            });
        }

        const first = await run({ fg_id: fg.id, start_month: 6, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);
        expect(first.processed_records).toBeGreaterThan(0);

        await prisma.forecast.updateMany({
            where: { fg_id: fg.id, month: 6, year: 2026 },
            data: { status: "FINALIZED", updated_by: ACTOR },
        });

        const ssBefore = await prisma.fGSafetyStock.findFirstOrThrow({ where: { fg_id: fg.id } });
        const safetyBefore = Number(ssBefore.safety_stock_quantity);

        const second = await run({ fg_id: fg.id, start_month: 6, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);
        expect(second.processed_records).toBe(0);

        const ssAfter = await prisma.fGSafetyStock.findFirstOrThrow({ where: { fg_id: fg.id } });
        expect(Number(ssAfter.safety_stock_quantity)).toBe(safetyBefore);
        expect(Number(ssAfter.mean_absolute_error)).toBe(Number(ssBefore.mean_absolute_error));
    });
});
