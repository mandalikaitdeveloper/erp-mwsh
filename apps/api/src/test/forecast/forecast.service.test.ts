import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import {
    run, get, detail, updateManual, upsertSafetyRatio, finalize, deleteByPeriod, resetByFg,
} from "../../modules/application/forecast/forecast.service.js";

const ACTOR = "forecast.service@test.local";
const FG_PREFIX = "FC-SVC-";
const CHANNEL_PREFIX = "FC_SVC_";

async function cleanupDeleteRollbackTrigger() {
    await prisma.$executeRaw`DROP TRIGGER IF EXISTS test_block_forecast_safety_delete ON "fg_safety_stocks"`;
    await prisma.$executeRaw`DROP FUNCTION IF EXISTS test_block_forecast_safety_delete()`;
}

async function cleanup() {
    await cleanupDeleteRollbackTrigger();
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
        expect(result.processed_record_count).toBe(3);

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

    test("rejects an FG with old history but no issuance in the anchor month", async () => {
        const fg = await createFg("RUN-ANCHOR");
        const channel = await createChannel("RUN-ANCHOR");
        await prisma.fGIssuance.create({
            data: { fg_id: fg.id, channel_id: channel.id, year: 2025, month: 10, qty: 100, created_by: ACTOR },
        });

        await expect(
            run({ fg_id: fg.id, start_month: 1, start_year: 2026, horizon: 1, model_used: "AUTO" }, ACTOR),
        ).rejects.toThrow("Tidak ada data issuance pada bulan anchor 12/2025");
    });

    test("does not change forecast or safety stock when rerunning a FINALIZED period", async () => {
        const fg = await createFg("RUN3");
        const channel = await createChannel("RUN3");
        for (let i = 0; i < 12; i++) {
            await prisma.fGIssuance.create({
                data: { fg_id: fg.id, channel_id: channel.id, year: 2025, month: i + 1, qty: 100 + i, created_by: ACTOR },
            });
        }

        const request = {
            fg_id: fg.id,
            start_month: 1,
            start_year: 2026,
            horizon: 1,
            model_used: "SIMPLE_MOVING_AVERAGE" as const,
        };
        await run(request, ACTOR);
        await finalize({ month: 1, year: 2026 }, ACTOR);

        const forecastBefore = await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: fg.id, month: 1, year: 2026 } },
        });
        const safetyStockBefore = await prisma.fGSafetyStock.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: fg.id, month: 1, year: 2026 } },
        });

        await prisma.fGIssuance.updateMany({
            where: { fg_id: fg.id },
            data: { qty: 1_000 },
        });
        const rerunResult = await run(request, "rerun@test.local");

        const forecastAfter = await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: fg.id, month: 1, year: 2026 } },
        });
        const safetyStockAfter = await prisma.fGSafetyStock.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: fg.id, month: 1, year: 2026 } },
        });

        expect(forecastAfter).toEqual(forecastBefore);
        expect(safetyStockAfter).toEqual(safetyStockBefore);
        expect(rerunResult.processed_record_count).toBe(0);
    });

    test("keeps forecast and safety stock consistent when run races finalize", async () => {
        const target = await createFg("RACE1");
        const channel = await createChannel("RACE");
        for (let i = 0; i < 12; i++) {
            await prisma.fGIssuance.create({
                data: { fg_id: target.id, channel_id: channel.id, year: 2025, month: i + 1, qty: 100 + i, created_by: ACTOR },
            });
        }

        const request = {
            start_month: 1,
            start_year: 2026,
            horizon: 1,
            model_used: "SIMPLE_MOVING_AVERAGE" as const,
        };
        await run({ ...request, fg_id: target.id }, ACTOR);

        const targetForecastBefore = await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: target.id, month: 1, year: 2026 } },
        });
        const targetSafetyBefore = await prisma.fGSafetyStock.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: target.id, month: 1, year: 2026 } },
        });

        await prisma.fGIssuance.updateMany({
            where: { fg_id: target.id },
            data: { qty: 1_000 },
        });

        let rerunPromise: ReturnType<typeof run> | undefined;
        await prisma.$transaction(async (tx) => {
            await tx.forecast.updateMany({
                where: { fg_id: target.id, month: 1, year: 2026 },
                data: { status: "FINALIZED", updated_by: "finalizer@test.local" },
            });
            rerunPromise = run({ ...request, fg_id: target.id }, "rerun@test.local");
        });

        if (!rerunPromise) throw new Error("rerun forecast tidak dimulai");
        const rerunResult = await rerunPromise;

        const targetForecastAfter = await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: target.id, month: 1, year: 2026 } },
        });
        const targetSafetyAfter = await prisma.fGSafetyStock.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: target.id, month: 1, year: 2026 } },
        });

        expect(targetForecastAfter.status).toBe("FINALIZED");
        expect(targetForecastAfter.base_forecast).toEqual(targetForecastBefore.base_forecast);
        expect(targetForecastAfter.final_forecast).toEqual(targetForecastBefore.final_forecast);
        expect(targetSafetyAfter).toEqual(targetSafetyBefore);
        expect(rerunResult.processed_record_count).toBe(0);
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

    test("applies status filtering before default code pagination", async () => {
        const draftFg = await createFg("STATUS-DRAFT");
        const adjustedFg = await createFg("STATUS-ADJUSTED");
        for (const [fg, status] of [[draftFg, "DRAFT"], [adjustedFg, "ADJUSTED"]] as const) {
            await prisma.forecast.create({
                data: {
                    fg_id: fg.id, month: 1, year: 2026, status, base_forecast: 10, final_forecast: 10,
                    forecast_for: forecastFor(2026, 1), generated_in: new Date(),
                },
            });
        }

        const result = await get({
            search: FG_PREFIX, status: "DRAFT", start_month: 1, start_year: 2026,
            horizon: 1, page: 1, take: 25, sortBy: "code", sortOrder: "asc",
        });

        expect(result.total).toBe(1);
        expect(result.items.map((item) => item.fg_id)).toEqual([draftFg.id]);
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

    test("does not expose a soft-deleted FG", async () => {
        const fg = await createFg("DT-DELETED");
        await prisma.forecast.create({
            data: {
                fg_id: fg.id, month: 1, year: 2026, base_forecast: 10, final_forecast: 10,
                forecast_for: forecastFor(2026, 1), generated_in: new Date(),
            },
        });
        await prisma.finishGood.update({ where: { id: fg.id }, data: { deleted_at: new Date() } });

        await expect(detail(fg.id, 1, 2026)).rejects.toThrow("FG tidak ditemukan / tidak aktif");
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

    test("stores final_forecast override directly without changing the engine base", async () => {
        const fg = await createFg("MU-DIRECT");
        await prisma.forecast.create({
            data: {
                fg_id: fg.id, month: 1, year: 2026, is_actionable: true,
                base_forecast: 100, final_forecast: 120,
                forecast_for: forecastFor(2026, 1), generated_in: new Date(),
            },
        });
        await prisma.fGSafetyStock.create({
            data: {
                fg_id: fg.id, month: 1, year: 2026, mean_absolute_error: 10,
                safety_stock_quantity: 10, safety_stock_ratio: 10, z_value_used: 1.65,
            },
        });

        await updateManual({ fg_id: fg.id, month: 1, year: 2026, final_forecast: 150 }, ACTOR);

        const row = await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: fg.id, month: 1, year: 2026 } },
        });
        expect(Number(row.base_forecast)).toBe(100);
        expect(Number(row.final_forecast)).toBe(150);
        expect((await detail(fg.id, 1, 2026, 1)).monthly_data[0]?.final_forecast).toBe(150);
    });
});

describe("forecast.service.upsertSafetyRatio", () => {
    test("recalculates from the transaction's current forecast row", async () => {
        const fg = await createFg("SR-TX");
        await prisma.forecast.create({
            data: {
                fg_id: fg.id, month: 1, year: 2026, is_actionable: true,
                base_forecast: 100, final_forecast: 100,
                forecast_for: forecastFor(2026, 1), generated_in: new Date(),
            },
        });

        await upsertSafetyRatio({ fg_id: fg.id, month: 1, year: 2026, add_ss_ratio: 5 }, ACTOR);

        const row = await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: fg.id, month: 1, year: 2026 } },
        });
        expect(Number(row.final_forecast)).toBe(105);
    });
});

describe("forecast.service.deleteByPeriod", () => {
    test("deletes Forecast and FGSafetyStock rows atomically for a period", async () => {
        const fg = await createFg("DEL-PERIOD");
        await prisma.forecast.create({
            data: {
                fg_id: fg.id, month: 1, year: 2026, base_forecast: 10, final_forecast: 10,
                forecast_for: forecastFor(2026, 1), generated_in: new Date(),
            },
        });
        await prisma.fGSafetyStock.create({
            data: {
                fg_id: fg.id, month: 1, year: 2026, mean_absolute_error: 1,
                safety_stock_quantity: 1, safety_stock_ratio: 1, z_value_used: 1.65,
            },
        });

        await deleteByPeriod({ month: 1, year: 2026 }, ACTOR);

        expect(await prisma.forecast.count({ where: { fg_id: fg.id, month: 1, year: 2026 } })).toBe(0);
        expect(await prisma.fGSafetyStock.count({ where: { fg_id: fg.id, month: 1, year: 2026 } })).toBe(0);
    });

    test("rolls back Forecast deletion when FGSafetyStock deletion fails", async () => {
        const fg = await createFg("ROLLBACK");
        await prisma.forecast.create({
            data: {
                fg_id: fg.id, month: 2, year: 2026, base_forecast: 10, final_forecast: 10,
                forecast_for: forecastFor(2026, 2), generated_in: new Date(),
            },
        });
        await prisma.fGSafetyStock.create({
            data: {
                fg_id: fg.id, month: 2, year: 2026, mean_absolute_error: 1,
                safety_stock_quantity: 1, safety_stock_ratio: 1, z_value_used: 1.65,
            },
        });

        try {
            await cleanupDeleteRollbackTrigger();
            await prisma.$executeRaw`
                CREATE FUNCTION test_block_forecast_safety_delete()
                RETURNS trigger LANGUAGE plpgsql AS $$
                BEGIN
                    IF EXISTS (
                        SELECT 1 FROM "finish_goods"
                        WHERE id = OLD.fg_id AND code LIKE 'FC-SVC-ROLLBACK%'
                    ) THEN
                        RAISE EXCEPTION 'blocked test safety-stock delete';
                    END IF;
                    RETURN OLD;
                END;
                $$
            `;
            await prisma.$executeRaw`
                CREATE TRIGGER test_block_forecast_safety_delete
                BEFORE DELETE ON "fg_safety_stocks"
                FOR EACH ROW EXECUTE FUNCTION test_block_forecast_safety_delete()
            `;

            await expect(deleteByPeriod({ month: 2, year: 2026 }, ACTOR)).rejects.toThrow("blocked test safety-stock delete");
            expect(await prisma.forecast.count({ where: { fg_id: fg.id, month: 2, year: 2026 } })).toBe(1);
            expect(await prisma.fGSafetyStock.count({ where: { fg_id: fg.id, month: 2, year: 2026 } })).toBe(1);
        } finally {
            await cleanupDeleteRollbackTrigger();
        }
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

        const result = await resetByFg(fg.id, ACTOR);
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
        await prisma.fGIssuance.create({
            data: { fg_id: fg.id, channel_id: channel.id, year: 2026, month: 2, qty: 120, created_by: ACTOR },
        });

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
        for (let i = 0; i < 4; i++) {
            await prisma.fGIssuance.create({
                data: { fg_id: fg.id, channel_id: channel.id, year: 2025, month: i + 9, qty: 50 + i * 10, created_by: ACTOR },
            });
        }
        await prisma.fGIssuance.create({
            data: { fg_id: fg.id, channel_id: channel.id, year: 2026, month: 3, qty: 90, created_by: ACTOR },
        });

        await run({ fg_id: fg.id, start_month: 4, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);

        const ss = await prisma.fGSafetyStock.findFirstOrThrow({ where: { fg_id: fg.id } });
        expect(Number(ss.safety_stock_quantity)).toBeCloseTo(2 * Number(ss.mean_absolute_error), 1);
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
        await prisma.fGIssuance.create({
            data: { fg_id: fg.id, channel_id: channel.id, year: 2026, month: 5, qty: 120, created_by: ACTOR },
        });

        const first = await run({ fg_id: fg.id, start_month: 6, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);
        expect(first.processed_record_count).toBeGreaterThan(0);

        await prisma.forecast.updateMany({
            where: { fg_id: fg.id, month: 6, year: 2026 },
            data: { status: "FINALIZED", updated_by: ACTOR },
        });

        const ssBefore = await prisma.fGSafetyStock.findFirstOrThrow({ where: { fg_id: fg.id } });
        const safetyBefore = Number(ssBefore.safety_stock_quantity);

        const second = await run({ fg_id: fg.id, start_month: 6, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);
        expect(second.processed_record_count).toBe(0);

        const ssAfter = await prisma.fGSafetyStock.findFirstOrThrow({ where: { fg_id: fg.id } });
        expect(Number(ssAfter.safety_stock_quantity)).toBe(safetyBefore);
        expect(Number(ssAfter.mean_absolute_error)).toBe(Number(ssBefore.mean_absolute_error));
    });
});

describe("forecast.service — system_ratio percentage point", () => {
    test("system_ratio = ((first_forecast - last_actual)/last_actual) * 100", async () => {
        const fg = await createFg("SYS1");
        const channel = await createChannel("SYS1");
        for (let m = 1; m <= 11; m++) {
            await prisma.fGIssuance.create({
                data: { fg_id: fg.id, channel_id: channel.id, year: 2025, month: m, qty: 175, created_by: ACTOR },
            });
        }
        await prisma.fGIssuance.create({
            data: { fg_id: fg.id, channel_id: channel.id, year: 2025, month: 12, qty: 175, created_by: ACTOR },
        });
        await prisma.fGIssuance.create({
            data: { fg_id: fg.id, channel_id: channel.id, year: 2026, month: 1, qty: 100, created_by: ACTOR },
        });

        await run({ fg_id: fg.id, start_month: 2, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);

        const row = await prisma.forecast.findFirstOrThrow({ where: { fg_id: fg.id, month: 2, year: 2026 } });
        const firstForecast = Number(row.base_forecast);
        const lastActual = 100;
        const expected = ((firstForecast - lastActual) / lastActual) * 100;
        expect(Number(row.system_ratio)).toBeCloseTo(expected, 5);
    });
});

describe("forecast.service — anchor month boundary", () => {
    test("January start anchors to December of the previous year", async () => {
        const fg = await createFg("JAN1");
        const channel = await createChannel("JAN1");
        for (let m = 1; m <= 11; m++) {
            await prisma.fGIssuance.create({
                data: { fg_id: fg.id, channel_id: channel.id, year: 2025, month: m, qty: 100 + m, created_by: ACTOR },
            });
        }
        await prisma.fGIssuance.create({
            data: { fg_id: fg.id, channel_id: channel.id, year: 2025, month: 12, qty: 200, created_by: ACTOR },
        });

        const result = await run({ fg_id: fg.id, start_month: 1, start_year: 2026, horizon: 1, model_used: "AUTO" }, ACTOR);
        expect(result.processed_record_count).toBe(1);
        expect(result.skipped_fg_count).toBe(0);
    });

    test("skips an FG whose anchor (Dec of prev year) has zero issuance", async () => {
        const fg = await createFg("JAN0");
        const channel = await createChannel("JAN0");
        for (let m = 1; m <= 11; m++) {
            await prisma.fGIssuance.create({
                data: { fg_id: fg.id, channel_id: channel.id, year: 2025, month: m, qty: 100, created_by: ACTOR },
            });
        }

        await expect(
            run({ fg_id: fg.id, start_month: 1, start_year: 2026, horizon: 1, model_used: "AUTO" }, ACTOR),
        ).rejects.toThrow("Tidak ada data issuance pada bulan anchor 12/2025");
    });
});

describe("forecast.service — channel summation", () => {
    test("sums issuance across multiple channels for the anchor and history", async () => {
        const fg = await createFg("CHSUM");
        const a = await createChannel("CHSUM_A");
        const b = await createChannel("CHSUM_B");
        for (let m = 1; m <= 12; m++) {
            await prisma.fGIssuance.create({ data: { fg_id: fg.id, channel_id: a.id, year: 2025, month: m, qty: 50, created_by: ACTOR } });
            await prisma.fGIssuance.create({ data: { fg_id: fg.id, channel_id: b.id, year: 2025, month: m, qty: 70, created_by: ACTOR } });
        }
        await prisma.fGIssuance.create({ data: { fg_id: fg.id, channel_id: a.id, year: 2026, month: 3, qty: 60, created_by: ACTOR } });
        await prisma.fGIssuance.create({ data: { fg_id: fg.id, channel_id: b.id, year: 2026, month: 3, qty: 90, created_by: ACTOR } });

        const result = await run({ fg_id: fg.id, start_month: 4, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);
        expect(result.processed_record_count).toBe(1);
        const row = await prisma.forecast.findFirstOrThrow({ where: { fg_id: fg.id, month: 4, year: 2026 } });
        expect(Number(row.base_forecast)).toBeGreaterThan(0);
    });
});

describe("forecast.service — finalize unrelated-row isolation", () => {
    test("finalize only locks the targeted period, leaving other periods as-is", async () => {
        const fg = await createFg("ISO1");
        for (const [month, status] of [[3, "DRAFT"], [4, "DRAFT"], [5, "DRAFT"]] as const) {
            await prisma.forecast.create({
                data: {
                    fg_id: fg.id, month, year: 2026, status, base_forecast: 10, final_forecast: 10,
                    forecast_for: forecastFor(2026, month), generated_in: new Date(),
                },
            });
        }

        const result = await finalize({ month: 4, year: 2026 }, ACTOR);
        expect(result.count).toBe(1);

        const rows = await prisma.forecast.findMany({ where: { fg_id: fg.id }, orderBy: { month: "asc" } });
        expect(rows[0]?.status).toBe("DRAFT");
        expect(rows[1]?.status).toBe("FINALIZED");
        expect(rows[2]?.status).toBe("DRAFT");
    });
});
