import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { run, get, detail } from "../../modules/application/forecast/forecast.service.js";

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
