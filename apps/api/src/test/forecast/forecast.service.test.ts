import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import {
    run, get, detail, updateManual, upsertSafetyRatio, finalize, deleteByPeriod, resetByFg, bulkReset, updateSetting,
    buildSafetyStockResetWhere, getSettingResponse, retryForecastWriteConflict,
} from "../../modules/application/forecast/forecast.service.js";

const ACTOR = "forecast.service@test.local";
const FG_PREFIX = "FC-SVC-";
const CHANNEL_PREFIX = "FC_SVC_";

describe("forecast reset transaction safeguards", () => {
    test("retries Prisma P2034 conflicts before succeeding", async () => {
        let attempts = 0;
        const result = await retryForecastWriteConflict(async () => {
            attempts += 1;
            if (attempts < 3) throw { code: "P2034" };
            return "ok";
        });

        expect(result).toBe("ok");
        expect(attempts).toBe(3);
    });

    test("maps an exhausted Prisma P2034 conflict to HTTP 409", async () => {
        let attempts = 0;
        await expect(retryForecastWriteConflict(async () => {
            attempts += 1;
            throw { code: "P2034" };
        })).rejects.toEqual(expect.objectContaining({ statusCode: 409 }));
        expect(attempts).toBe(3);
    });

    test("groups safety-stock keys by period instead of one OR branch per row", () => {
        const keys = [
            { fg_id: "fg-1", month: 1, year: 2026 },
            { fg_id: "fg-2", month: 1, year: 2026 },
            { fg_id: "fg-1", month: 2, year: 2026 },
            { fg_id: "fg-2", month: 2, year: 2026 },
        ];

        expect(buildSafetyStockResetWhere(keys)).toEqual({
            OR: [
                { month: 1, year: 2026, fg_id: { in: ["fg-1", "fg-2"] } },
                { month: 2, year: 2026, fg_id: { in: ["fg-1", "fg-2"] } },
            ],
        });
    });
});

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

        const result = await deleteByPeriod({ month: 1, year: 2026 }, ACTOR);

        expect(result.skipped_count).toBe(0);
        expect(await prisma.forecast.count({ where: { fg_id: fg.id, month: 1, year: 2026 } })).toBe(0);
        expect(await prisma.fGSafetyStock.count({ where: { fg_id: fg.id, month: 1, year: 2026 } })).toBe(0);
    });

    test("does not delete FINALIZED forecast or its safety stock for the same period", async () => {
        const fg = await createFg("DEL-FINAL");
        await prisma.forecast.create({
            data: {
                fg_id: fg.id, month: 3, year: 2099, status: "FINALIZED",
                base_forecast: 10, final_forecast: 10,
                forecast_for: forecastFor(2099, 3), generated_in: new Date(),
            },
        });
        await prisma.fGSafetyStock.create({
            data: {
                fg_id: fg.id, month: 3, year: 2099, mean_absolute_error: 1,
                safety_stock_quantity: 1, safety_stock_ratio: 1, z_value_used: 1.65,
            },
        });

        const result = await deleteByPeriod({ month: 3, year: 2099 }, ACTOR);

        expect(result.forecast).toBe(0);
        expect(result.safety_stock).toBe(0);
        expect(result.skipped_count).toBe(1);
        expect(await prisma.forecast.count({ where: { fg_id: fg.id, month: 3, year: 2099 } })).toBe(1);
        expect(await prisma.fGSafetyStock.count({ where: { fg_id: fg.id, month: 3, year: 2099 } })).toBe(1);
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
    test("deletes forecast + safety stock rows for the active period forward", async () => {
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

        const result = await resetByFg(fg.id, 6, 2026, ACTOR);
        expect(result).toEqual({ forecast: 1, safety_stock: 1, skipped_count: 0 });
        expect(await prisma.forecast.count({ where: { fg_id: fg.id } })).toBe(0);
    });

    test("does not delete a past period relative to the active month/year", async () => {
        const fg = await createFg("RST-PAST");
        await prisma.forecast.create({
            data: {
                fg_id: fg.id, month: 1, year: 2026, base_forecast: 1, final_forecast: 1,
                forecast_for: forecastFor(2026, 1), generated_in: new Date(),
            },
        });

        const result = await resetByFg(fg.id, 6, 2026, ACTOR);

        expect(result.forecast).toBe(0);
        expect(await prisma.forecast.count({ where: { fg_id: fg.id, month: 1, year: 2026 } })).toBe(1);
    });

    test("does not delete a FINALIZED forecast or its safety stock in the active period", async () => {
        const fg = await createFg("RST-FINAL");
        await prisma.forecast.create({
            data: {
                fg_id: fg.id, month: 6, year: 2026, status: "FINALIZED",
                base_forecast: 1, final_forecast: 1,
                forecast_for: forecastFor(2026, 6), generated_in: new Date(),
            },
        });
        await prisma.fGSafetyStock.create({
            data: {
                fg_id: fg.id, month: 6, year: 2026, mean_absolute_error: 0,
                safety_stock_quantity: 0, safety_stock_ratio: 0, z_value_used: 1.65,
            },
        });

        const result = await resetByFg(fg.id, 6, 2026, ACTOR);

        expect(result.forecast).toBe(0);
        expect(result.safety_stock).toBe(0);
        expect(result.skipped_count).toBe(1);
        expect(await prisma.forecast.count({ where: { fg_id: fg.id } })).toBe(1);
        expect(await prisma.fGSafetyStock.count({ where: { fg_id: fg.id } })).toBe(1);
    });

    test("deletes a future period relative to the active month/year", async () => {
        const fg = await createFg("RST-FUTURE");
        await prisma.forecast.create({
            data: {
                fg_id: fg.id, month: 1, year: 2027, base_forecast: 1, final_forecast: 1,
                forecast_for: forecastFor(2027, 1), generated_in: new Date(),
            },
        });

        const result = await resetByFg(fg.id, 6, 2026, ACTOR);

        expect(result.forecast).toBe(1);
        expect(result.skipped_count).toBe(0);
        expect(await prisma.forecast.count({ where: { fg_id: fg.id } })).toBe(0);
    });
});

describe("forecast.service.bulkReset", () => {
    test("deletes resettable rows and reports selected FGs without a resettable row as skipped", async () => {
        const fg1 = await createFg("BULK1");
        const fg2 = await createFg("BULK2");
        const fg3 = await createFg("BULK3");
        await prisma.forecast.createMany({
            data: [
                {
                    fg_id: fg1.id, month: 6, year: 2026, base_forecast: 1, final_forecast: 1,
                    forecast_for: forecastFor(2026, 6), generated_in: new Date(),
                },
                {
                    fg_id: fg2.id, month: 6, year: 2026, status: "FINALIZED",
                    base_forecast: 1, final_forecast: 1,
                    forecast_for: forecastFor(2026, 6), generated_in: new Date(),
                },
                {
                    fg_id: fg3.id, month: 1, year: 2026, base_forecast: 1, final_forecast: 1,
                    forecast_for: forecastFor(2026, 1), generated_in: new Date(),
                },
            ],
        });
        await prisma.fGSafetyStock.create({
            data: {
                fg_id: fg2.id, month: 6, year: 2026, mean_absolute_error: 0,
                safety_stock_quantity: 0, safety_stock_ratio: 0, z_value_used: 1.65,
            },
        });

        const result = await bulkReset([fg1.id, fg2.id, fg3.id], 6, 2026);

        expect(result).toEqual({ forecast: 1, safety_stock: 0, skipped_count: 2 });
        expect(await prisma.forecast.count({ where: { fg_id: fg1.id } })).toBe(0);
        expect(await prisma.forecast.count({ where: { fg_id: fg2.id } })).toBe(1);
        expect(await prisma.fGSafetyStock.count({ where: { fg_id: fg2.id } })).toBe(1);
        expect(await prisma.forecast.count({ where: { fg_id: fg3.id } })).toBe(1);
    });

    test("deletes matching FGSafetyStock rows for every resettable forecast period", async () => {
        const fg = await createFg("BULKSS");
        for (const { month, year } of [{ month: 4, year: 2026 }, { month: 1, year: 2027 }]) {
            await prisma.forecast.create({
                data: {
                    fg_id: fg.id, month, year, base_forecast: 1, final_forecast: 1,
                    forecast_for: forecastFor(year, month), generated_in: new Date(),
                },
            });
            await prisma.fGSafetyStock.create({
                data: {
                    fg_id: fg.id, month, year, mean_absolute_error: 0,
                    safety_stock_quantity: 0, safety_stock_ratio: 0, z_value_used: 1.65,
                },
            });
        }

        const result = await bulkReset([fg.id], 4, 2026);

        expect(result).toEqual({ forecast: 2, safety_stock: 2, skipped_count: 0 });
        expect(await prisma.forecast.count({ where: { fg_id: fg.id } })).toBe(0);
        expect(await prisma.fGSafetyStock.count({ where: { fg_id: fg.id } })).toBe(0);
    });

    test("deduplicates requested FG ids when calculating skipped_count", async () => {
        const fg = await createFg("BULKDUP");
        await prisma.forecast.create({
            data: {
                fg_id: fg.id, month: 8, year: 2026, base_forecast: 1, final_forecast: 1,
                forecast_for: forecastFor(2026, 8), generated_in: new Date(),
            },
        });

        const result = await bulkReset([fg.id, fg.id], 8, 2026);

        expect(result.skipped_count).toBe(0);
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

describe("forecast.service — updateSetting concurrent first-write race (fix #4)", () => {
    let originalSetting: { use_lead_time: boolean } | null = null;

    beforeEach(async () => {
        originalSetting = await prisma.forecastSetting.findUnique({ where: { id: 1 } });
        await prisma.forecastSetting.deleteMany({ where: { id: 1 } });
    });

    afterEach(async () => {
        await prisma.forecastSetting.deleteMany({ where: { id: 1 } });
        if (originalSetting) {
            await prisma.forecastSetting.create({ data: { id: 1, use_lead_time: originalSetting.use_lead_time } });
        }
    });

    test("both callers' own values land — the P2002 loser must not read back the winner's value instead of writing its own", async () => {
        // Starts with no row (id:1 deleted above). Whichever call's upsert
        // creates first wins; the other previously caught P2002 and
        // silently returned the winner's value via findUniqueOrThrow. It
        // must now `update` with its own body instead.
        const [a, b] = await Promise.all([
            updateSetting({ use_lead_time: true }, "actor-a@test.local"),
            updateSetting({ use_lead_time: false }, "actor-b@test.local"),
        ]);
        expect(a.use_lead_time).toBe(true);
        expect(a.updated_by).toBe("actor-a@test.local");
        expect(b.use_lead_time).toBe(false);
        expect(b.updated_by).toBe("actor-b@test.local");
    });
});

describe("forecast.service — Mother Formula: safety stock applies to M1 (actionable) only", () => {
    test("safety_ratio + add_ss_ratio apply to M1; M2+ get additional_ratio only, no safety component", async () => {
        const fg = await createFg("MF-ALL", { z_value: 1.65, lead_time: 30 });
        const channel = await createChannel("MF-ALL");
        for (let m = 1; m <= 12; m++) {
            await prisma.fGIssuance.create({
                data: { fg_id: fg.id, channel_id: channel.id, year: 2025, month: m, qty: 100 + m, created_by: ACTOR },
            });
        }
        await prisma.fGIssuance.create({
            data: { fg_id: fg.id, channel_id: channel.id, year: 2026, month: 2, qty: 120, created_by: ACTOR },
        });

        await run({ fg_id: fg.id, start_month: 3, start_year: 2026, horizon: 3, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);

        const rows = await prisma.forecast.findMany({
            where: { fg_id: fg.id }, orderBy: { month: "asc" },
        });
        const ssRows = await prisma.fGSafetyStock.findMany({ where: { fg_id: fg.id }, orderBy: { month: "asc" } });

        expect(rows).toHaveLength(3);
        expect(rows[0]!.is_actionable).toBe(true);
        expect(rows[1]!.is_actionable).toBe(false);
        expect(rows[2]!.is_actionable).toBe(false);
        for (let i = 0; i < rows.length; i++) {
            const row = rows[i]!;
            const ss = ssRows[i]!;
            const ssRatio = Number(ss.safety_stock_ratio);
            const addSsRatio = Number(ss.additional_ratio);
            const manualRatio = Number(row.additional_ratio ?? 0);
            const expectedRatio = row.is_actionable ? ssRatio + addSsRatio + manualRatio : manualRatio;
            const expected = Number(row.base_forecast) * (1 + expectedRatio / 100);
            expect(Number(row.final_forecast)).toBeCloseTo(expected, 1);
            expect(Number(ss.additional_ratio)).toBe(0);
        }
    });
});

describe("forecast.service — need_produce stays in sync immediately after a mutation (fix #6/#7)", () => {
    async function seedActionable(suffix: string) {
        const fg = await createFg(suffix, { z_value: 1.65, lead_time: 30 });
        const channel = await createChannel(suffix);
        for (let m = 1; m <= 12; m++) {
            await prisma.fGIssuance.create({
                data: { fg_id: fg.id, channel_id: channel.id, year: 2025, month: m, qty: 100 + m, created_by: ACTOR },
            });
        }
        await prisma.fGIssuance.create({
            data: { fg_id: fg.id, channel_id: channel.id, year: 2026, month: 2, qty: 120, created_by: ACTOR },
        });
        await run({ fg_id: fg.id, start_month: 3, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);
        return fg;
    }

    test("updateManual (additional_ratio) immediately syncs need_produce on Forecast and an existing FGSafetyStock mirror — no rerun required", async () => {
        const fg = await seedActionable("NP-MU-RATIO");
        // Give this period a real FGSafetyStock row so the mirror-update path runs.
        await upsertSafetyRatio({ fg_id: fg.id, month: 3, year: 2026, add_ss_ratio: 0 }, ACTOR);
        const before = await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: fg.id, month: 3, year: 2026 } },
        });

        await updateManual({ fg_id: fg.id, month: 3, year: 2026, additional_ratio: 20 }, ACTOR);

        const forecastRow = await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: fg.id, month: 3, year: 2026 } },
        });
        const ssRow = await prisma.fGSafetyStock.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: fg.id, month: 3, year: 2026 } },
        });
        const expectedNeedProduce = Math.max(0, Number(forecastRow.final_forecast) - 0);
        expect(Number(forecastRow.need_produce)).toBeCloseTo(expectedNeedProduce, 6);
        expect(Number(forecastRow.need_produce)).not.toBe(Number(before.need_produce));
        expect(Number(ssRow.need_produce)).toBeCloseTo(Number(forecastRow.need_produce), 6);

        const result = await detail(fg.id, 3, 2026, 1);
        expect(result.need_produce).toBeCloseTo(Number(forecastRow.need_produce), 6);
    });

    test("updateManual (direct final_forecast) immediately syncs need_produce from the stored value — Mother Formula is not re-run", async () => {
        const fg = await createFg("NP-MU-DIRECT");
        await prisma.forecast.create({
            data: {
                fg_id: fg.id, month: 1, year: 2026, status: "DRAFT", is_actionable: true,
                base_forecast: 100, final_forecast: 100,
                forecast_for: forecastFor(2026, 1), generated_in: new Date(),
            },
        });

        await updateManual({ fg_id: fg.id, month: 1, year: 2026, final_forecast: 250 }, ACTOR);

        const row = await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: fg.id, month: 1, year: 2026 } },
        });
        expect(Number(row.final_forecast)).toBe(250);
        expect(Number(row.need_produce)).toBe(250);
    });

    test("upsertSafetyRatio immediately syncs need_produce identically on Forecast and FGSafetyStock", async () => {
        const fg = await seedActionable("NP-SR");
        const before = await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: fg.id, month: 3, year: 2026 } },
        });

        await upsertSafetyRatio({ fg_id: fg.id, month: 3, year: 2026, add_ss_ratio: 25 }, ACTOR);

        const forecastRow = await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: fg.id, month: 3, year: 2026 } },
        });
        const ssRow = await prisma.fGSafetyStock.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: fg.id, month: 3, year: 2026 } },
        });
        expect(Number(forecastRow.need_produce)).not.toBe(Number(before.need_produce));
        expect(Number(ssRow.need_produce)).toBeCloseTo(Number(forecastRow.need_produce), 6);
    });

    test("non-actionable month keeps need_produce at 0 through updateManual", async () => {
        const fg = await createFg("NP-NONACT2");
        await prisma.forecast.create({
            data: {
                fg_id: fg.id, month: 2, year: 2026, status: "DRAFT", is_actionable: false,
                base_forecast: 100, final_forecast: 100,
                forecast_for: forecastFor(2026, 2), generated_in: new Date(),
            },
        });
        await updateManual({ fg_id: fg.id, month: 2, year: 2026, additional_ratio: 50 }, ACTOR);
        const row = await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: fg.id, month: 2, year: 2026 } },
        });
        expect(Number(row.need_produce)).toBe(0);
    });

    test("need_produce clamps to 0 when current stock already covers final_forecast", async () => {
        const fg = await createFg("NP-CLAMP");
        await prisma.forecast.create({
            data: {
                fg_id: fg.id, month: 1, year: 2026, status: "DRAFT", is_actionable: true,
                base_forecast: 100, final_forecast: 100,
                forecast_for: forecastFor(2026, 1), generated_in: new Date(),
            },
        });
        await prisma.fGStock.create({
            data: { fg_id: fg.id, location_id: "WH-NP-CLAMP", period_month: forecastFor(2026, 1), qty: 200, updated_by: ACTOR },
        });
        await updateManual({ fg_id: fg.id, month: 1, year: 2026, additional_ratio: 0 }, ACTOR);
        const row = await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: fg.id, month: 1, year: 2026 } },
        });
        expect(Number(row.need_produce)).toBe(0);
    });

    test("updateManual on a period with no existing FGSafetyStock row never creates one while syncing need_produce", async () => {
        const fg = await createFg("NP-NO-SS2");
        await prisma.forecast.create({
            data: {
                fg_id: fg.id, month: 1, year: 2026, status: "DRAFT", is_actionable: true,
                base_forecast: 100, final_forecast: 100,
                forecast_for: forecastFor(2026, 1), generated_in: new Date(),
            },
        });
        await updateManual({ fg_id: fg.id, month: 1, year: 2026, additional_ratio: 10 }, ACTOR);
        const count = await prisma.fGSafetyStock.count({ where: { fg_id: fg.id, month: 1, year: 2026 } });
        expect(count).toBe(0);
    });
});

describe("forecast.service — rerun refreshes base_forecast, preserves only user-owned ratios (fix #8)", () => {
    test("DRAFT rerun picks up the new engine candidate after issuance history changes", async () => {
        const fg = await createFg("RERUN-BASE1");
        const channel = await createChannel("RERUN-BASE1");
        for (let m = 1; m <= 12; m++) {
            await prisma.fGIssuance.create({
                data: { fg_id: fg.id, channel_id: channel.id, year: 2025, month: m, qty: 100, created_by: ACTOR },
            });
        }
        await prisma.fGIssuance.create({
            data: { fg_id: fg.id, channel_id: channel.id, year: 2026, month: 2, qty: 100, created_by: ACTOR },
        });

        await run({ fg_id: fg.id, start_month: 3, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);
        const first = await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: fg.id, month: 3, year: 2026 } },
        });

        // Sharply shift the month right before the anchor — guaranteed to sit
        // inside any reasonable moving-average window on rerun.
        await prisma.fGIssuance.update({
            where: { fg_id_channel_id_year_month: { fg_id: fg.id, channel_id: channel.id, year: 2025, month: 12 } },
            data: { qty: 800 },
        });

        const second = await run({ fg_id: fg.id, start_month: 3, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);
        expect(second.processed_record_count).toBeGreaterThan(0);

        const after = await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: fg.id, month: 3, year: 2026 } },
        });
        expect(Number(after.base_forecast)).not.toBeCloseTo(Number(first.base_forecast), 1);
    });

    test("ADJUSTED rerun refreshes base_forecast but preserves Forecast.additional_ratio and FGSafetyStock.additional_ratio", async () => {
        const fg = await createFg("RERUN-BASE2");
        const channel = await createChannel("RERUN-BASE2");
        for (let m = 1; m <= 12; m++) {
            await prisma.fGIssuance.create({
                data: { fg_id: fg.id, channel_id: channel.id, year: 2025, month: m, qty: 100, created_by: ACTOR },
            });
        }
        await prisma.fGIssuance.create({
            data: { fg_id: fg.id, channel_id: channel.id, year: 2026, month: 2, qty: 100, created_by: ACTOR },
        });

        await run({ fg_id: fg.id, start_month: 3, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);
        await updateManual({ fg_id: fg.id, month: 3, year: 2026, additional_ratio: 18 }, ACTOR);
        await upsertSafetyRatio({ fg_id: fg.id, month: 3, year: 2026, add_ss_ratio: 7 }, ACTOR);

        const before = await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: fg.id, month: 3, year: 2026 } },
        });
        expect(before.status).toBe("ADJUSTED");

        await prisma.fGIssuance.update({
            where: { fg_id_channel_id_year_month: { fg_id: fg.id, channel_id: channel.id, year: 2025, month: 12 } },
            data: { qty: 800 },
        });
        await run({ fg_id: fg.id, start_month: 3, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);

        const after = await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: fg.id, month: 3, year: 2026 } },
        });
        const afterSs = await prisma.fGSafetyStock.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: fg.id, month: 3, year: 2026 } },
        });
        expect(Number(after.base_forecast)).not.toBeCloseTo(Number(before.base_forecast), 1);
        expect(Number(after.additional_ratio)).toBe(18);
        expect(Number(afterSs.additional_ratio)).toBe(7);
    });

    test("rerun with a different model updates model_used and base_forecast together, not just metadata", async () => {
        const fg = await createFg("RERUN-MODEL");
        const channel = await createChannel("RERUN-MODEL");
        for (let m = 1; m <= 12; m++) {
            await prisma.fGIssuance.create({
                data: { fg_id: fg.id, channel_id: channel.id, year: 2025, month: m, qty: 100 + m * 5, created_by: ACTOR },
            });
        }
        await prisma.fGIssuance.create({
            data: { fg_id: fg.id, channel_id: channel.id, year: 2026, month: 2, qty: 200, created_by: ACTOR },
        });

        await run({ fg_id: fg.id, start_month: 3, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);
        const first = await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: fg.id, month: 3, year: 2026 } },
        });
        expect(first.model_used).toBe("SIMPLE_MOVING_AVERAGE");

        await run({ fg_id: fg.id, start_month: 3, start_year: 2026, horizon: 1, model_used: "LINEAR_REGRESSION" }, ACTOR);
        const second = await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: fg.id, month: 3, year: 2026 } },
        });
        expect(second.model_used).toBe("LINEAR_REGRESSION");
        expect(Number(second.base_forecast)).not.toBeCloseTo(Number(first.base_forecast), 1);
    });
});

describe("forecast.service — upsertSafetyRatio keeps manual additional_ratio (fix #2)", () => {
    test("manual additional_ratio is preserved in final when only %SAFETY changes", async () => {
        const fg = await createFg("SR-MANUAL");
        await prisma.forecast.create({
            data: {
                fg_id: fg.id, month: 1, year: 2026, is_actionable: true,
                base_forecast: 100, final_forecast: 120, additional_ratio: 20,
                forecast_for: forecastFor(2026, 1), generated_in: new Date(),
            },
        });

        await upsertSafetyRatio({ fg_id: fg.id, month: 1, year: 2026, add_ss_ratio: 5 }, ACTOR);

        const row = await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: fg.id, month: 1, year: 2026 } },
        });
        expect(Number(row.additional_ratio)).toBe(20);
        expect(Number(row.final_forecast)).toBeCloseTo(100 * (1 + (0 + 5 + 20) / 100), 6);
    });
});

describe("forecast.service — safety terms only enter the formula for the actionable (M1) row", () => {
    test("updateManual ignores an existing FGSafetyStock row on a non-actionable month", async () => {
        const fg = await createFg("MU-NONACT");
        await prisma.forecast.create({
            data: {
                fg_id: fg.id, month: 2, year: 2026, is_actionable: false,
                base_forecast: 100, final_forecast: 100,
                forecast_for: forecastFor(2026, 2), generated_in: new Date(),
            },
        });
        // Simulates a row run() would have created for every period in the horizon.
        await prisma.fGSafetyStock.create({
            data: {
                fg_id: fg.id, month: 2, year: 2026,
                mean_absolute_error: 0, safety_stock_quantity: 0,
                safety_stock_ratio: 15, additional_ratio: 5, z_value_used: 1.65, need_produce: 0,
            },
        });

        await updateManual({ fg_id: fg.id, month: 2, year: 2026, additional_ratio: 10 }, ACTOR);

        const row = await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: fg.id, month: 2, year: 2026 } },
        });
        expect(Number(row.final_forecast)).toBeCloseTo(100 * (1 + 10 / 100), 6);
    });

    test("upsertSafetyRatio does not fold safety terms into final_forecast on a non-actionable month", async () => {
        const fg = await createFg("SR-NONACT");
        await prisma.forecast.create({
            data: {
                fg_id: fg.id, month: 2, year: 2026, is_actionable: false,
                base_forecast: 100, final_forecast: 100, additional_ratio: 10,
                forecast_for: forecastFor(2026, 2), generated_in: new Date(),
            },
        });

        await upsertSafetyRatio({ fg_id: fg.id, month: 2, year: 2026, add_ss_ratio: 5 }, ACTOR);

        const row = await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: fg.id, month: 2, year: 2026 } },
        });
        const ss = await prisma.fGSafetyStock.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: fg.id, month: 2, year: 2026 } },
        });
        expect(Number(ss.additional_ratio)).toBe(5); // still persisted for audit/continuity
        expect(Number(row.final_forecast)).toBeCloseTo(100 * (1 + 10 / 100), 6); // but not folded in
    });
});

describe("forecast.service — updateManual must not write safety stock (fix #5)", () => {
    test("manual ratio update leaves no dangling FGSafetyStock row", async () => {
        const fg = await createFg("MU-NOSS");
        await prisma.forecast.create({
            data: {
                fg_id: fg.id, month: 1, year: 2026, is_actionable: true,
                base_forecast: 100, final_forecast: 100,
                forecast_for: forecastFor(2026, 1), generated_in: new Date(),
            },
        });

        await updateManual({ fg_id: fg.id, month: 1, year: 2026, additional_ratio: 10 }, ACTOR);

        expect(await prisma.fGSafetyStock.count({ where: { fg_id: fg.id, month: 1, year: 2026 } })).toBe(0);
        const row = await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: fg.id, month: 1, year: 2026 } },
        });
        expect(Number(row.additional_ratio)).toBe(10);
    });
});

describe("forecast.service — missing row preview applies SS only at actionable month (fix #3)", () => {
    test("month without a Forecast row yields a computed preview, SS term only on the anchor month", async () => {
        const fg = await createFg("MISSING");
        const channel = await createChannel("MISSING");
        for (let m = 1; m <= 12; m++) {
            await prisma.fGIssuance.create({
                data: { fg_id: fg.id, channel_id: channel.id, year: 2025, month: m, qty: 100, created_by: ACTOR },
            });
        }
        await prisma.fGIssuance.create({
            data: { fg_id: fg.id, channel_id: channel.id, year: 2026, month: 1, qty: 100, created_by: ACTOR },
        });

        await run({ fg_id: fg.id, start_month: 1, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);

        const result = await detail(fg.id, 1, 2026, 2);
        expect(result.monthly_data).toHaveLength(2);
        expect(result.monthly_data[0]?.final_forecast).not.toBeNull();
        const m2 = result.monthly_data[1]!;
        expect(m2.final_forecast).not.toBeNull();
        expect(m2.final_forecast).toBe(0);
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

describe("forecast.service — race matrix (Task 7d Step 5)", () => {
    let originalSetting: { use_lead_time: boolean } | null = null;

    beforeEach(async () => {
        originalSetting = await prisma.forecastSetting.findUnique({ where: { id: 1 } });
    });

    afterEach(async () => {
        await prisma.forecastSetting.deleteMany({ where: { id: 1 } });
        if (originalSetting) {
            await prisma.forecastSetting.create({ data: { id: 1, use_lead_time: originalSetting.use_lead_time } });
        }
    });

    async function seedRunnable(suffix: string, month: number, year: number) {
        const fg = await createFg(suffix);
        const channel = await createChannel(suffix);
        for (let m = 1; m <= 12; m++) {
            await prisma.fGIssuance.create({
                data: { fg_id: fg.id, channel_id: channel.id, year: year - 1, month: m, qty: 100 + m, created_by: ACTOR },
            });
        }
        const anchor = month === 1 ? { month: 12, year: year - 1 } : { month: month - 1, year };
        await prisma.fGIssuance.create({
            data: { fg_id: fg.id, channel_id: channel.id, year: anchor.year, month: anchor.month, qty: 120, created_by: ACTOR },
        });
        return fg;
    }

    test("manual vs finalize on the same row: row lock serializes — finalize always lands, manual either applies before or is rejected after", async () => {
        const fg = await createFg("RACE-MF");
        await prisma.forecast.create({
            data: {
                fg_id: fg.id, month: 1, year: 2026, status: "DRAFT", is_actionable: true,
                base_forecast: 100, final_forecast: 100,
                forecast_for: forecastFor(2026, 1), generated_in: new Date(),
            },
        });

        const results = await Promise.allSettled([
            updateManual({ fg_id: fg.id, month: 1, year: 2026, additional_ratio: 15 }, ACTOR),
            finalize({ month: 1, year: 2026 }, ACTOR),
        ]);

        // finalize targets whatever status the row holds at lock time
        // (DRAFT or ADJUSTED) — it always succeeds regardless of interleaving.
        expect(results[1].status).toBe("fulfilled");
        if (results[0].status === "rejected") {
            expect(String((results[0] as PromiseRejectedResult).reason)).toContain("sudah di-finalize");
        }

        const row = await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: fg.id, month: 1, year: 2026 } },
        });
        expect(row.status).toBe("FINALIZED");
    });

    test("safety vs finalize on the same row: rejected upsertSafetyRatio rolls back fully — no orphan FGSafetyStock row", async () => {
        const fg = await createFg("RACE-SF");
        await prisma.forecast.create({
            data: {
                fg_id: fg.id, month: 1, year: 2026, status: "DRAFT", is_actionable: true,
                base_forecast: 100, final_forecast: 100,
                forecast_for: forecastFor(2026, 1), generated_in: new Date(),
            },
        });

        const results = await Promise.allSettled([
            upsertSafetyRatio({ fg_id: fg.id, month: 1, year: 2026, add_ss_ratio: 5 }, ACTOR),
            finalize({ month: 1, year: 2026 }, ACTOR),
        ]);

        expect(results[1].status).toBe("fulfilled");
        const row = await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: fg.id, month: 1, year: 2026 } },
        });
        expect(row.status).toBe("FINALIZED");

        if (results[0].status === "rejected") {
            expect(String((results[0] as PromiseRejectedResult).reason)).toContain("sudah di-finalize");
            const ss = await prisma.fGSafetyStock.findUnique({
                where: { fg_id_month_year: { fg_id: fg.id, month: 1, year: 2026 } },
            });
            expect(ss).toBeNull();
        }
    });

    test("run() vs updateManual on the same period: row lock serializes, neither call throws", async () => {
        const fg = await seedRunnable("RACE-RM", 6, 2026);
        await run({ fg_id: fg.id, start_month: 6, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);

        const results = await Promise.allSettled([
            run({ fg_id: fg.id, start_month: 6, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR),
            updateManual({ fg_id: fg.id, month: 6, year: 2026, additional_ratio: 12 }, ACTOR),
        ]);

        expect(results.every((r) => r.status === "fulfilled")).toBe(true);
        const row = await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: fg.id, month: 6, year: 2026 } },
        });
        expect(row.status).not.toBe("FINALIZED");
    });

    test("run() vs upsertSafetyRatio on the same period: row lock serializes, neither call throws", async () => {
        const fg = await seedRunnable("RACE-RS", 6, 2026);
        await run({ fg_id: fg.id, start_month: 6, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);

        const results = await Promise.allSettled([
            run({ fg_id: fg.id, start_month: 6, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR),
            upsertSafetyRatio({ fg_id: fg.id, month: 6, year: 2026, add_ss_ratio: 8 }, ACTOR),
        ]);

        expect(results.every((r) => r.status === "fulfilled")).toBe(true);
    });

    test("concurrent getSettingResponse on a never-configured row both resolve without error", async () => {
        await prisma.forecastSetting.deleteMany({ where: { id: 1 } });
        const results = await Promise.allSettled([getSettingResponse(), getSettingResponse()]);
        expect(results.every((r) => r.status === "fulfilled")).toBe(true);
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
