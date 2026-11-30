import { describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { runRmForecast } from "../../../modules/application/forecast/rm/internal/rm-forecast.run.shared.js";
import { resolveForecastRmRunStatus } from "../../../modules/application/forecast/rm/run/run.service.js";

const EMPTY_PROGRESS = { processed_rm_count: 0, processed_record_count: 0 };

const FLIP_PREFIX = "RMFLIP-";
const FLIP_ACTOR = "rm-run-flip@test.local";

const cleanupFlipFixtures = async (): Promise<void> => {
    const rmIds = (await prisma.rawMaterial.findMany({
        where: { barcode: { startsWith: FLIP_PREFIX } },
        select: { id: true },
    })).map(({ id }) => id);
    const fgIds = (await prisma.finishGood.findMany({
        where: { code: { startsWith: FLIP_PREFIX } },
        select: { id: true },
    })).map(({ id }) => id);
    await prisma.rMForecast.deleteMany({ where: { rm_id: { in: rmIds } } });
    await prisma.rMSafetyStock.deleteMany({ where: { rm_id: { in: rmIds } } });
    await prisma.rMIssuance.deleteMany({ where: { rm_id: { in: rmIds } } });
    await prisma.rawMaterialForecastParam.deleteMany({ where: { rm_id: { in: rmIds } } });
    await prisma.fGIssuance.deleteMany({ where: { fg_id: { in: fgIds } } });
    await prisma.fGRecipeItem.deleteMany({ where: { fg_id: { in: fgIds } } });
    await prisma.fGRecipe.deleteMany({ where: { fg_id: { in: fgIds } } });
    await prisma.finishGood.deleteMany({ where: { id: { in: fgIds } } });
    await prisma.rawMaterial.deleteMany({ where: { id: { in: rmIds } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: "RMFLIP_" } } });
};

// A client whose forecast setting turns inactive on the first RM read of the run,
// after the run has taken its mode snapshot.
const flipAfterFirstRmRead = (target: typeof prisma): typeof prisma =>
    new Proxy(target, {
        get(db, prop) {
            if (prop !== "rawMaterial") {
                const value = Reflect.get(db, prop, db);
                return typeof value === "function" ? value.bind(db) : value;
            }
            return new Proxy(db.rawMaterial, {
                get(delegate, key) {
                    if (key !== "findMany") return Reflect.get(delegate, key, delegate);
                    return async (args: Parameters<typeof db.rawMaterial.findMany>[0]) => {
                        await db.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: false } });
                        return delegate.findMany(args);
                    };
                },
            });
        },
    });

describe("RM run reads the FG Forecast mode once (BR11)", () => {
    test("a setting that turns inactive during the run keeps the start mode for usage, metric, and safety", async () => {
        await cleanupFlipFixtures();
        const channel = await prisma.issuanceChannel.create({ data: { code: "RMFLIP_ALL", name: "RMFLIP ALL", created_by: FLIP_ACTOR } });
        const rm = await prisma.rawMaterial.create({
            data: { barcode: `${FLIP_PREFIX}RM`, slug: "rmflip-rm", name: "RMFLIP RM", is_others: false, updated_by: FLIP_ACTOR },
        });
        await prisma.rawMaterialForecastParam.create({ data: { rm_id: rm.id, z_value: 1.65 } });
        const fg = await prisma.finishGood.create({
            data: { code: `${FLIP_PREFIX}FG`, slug: "rmflip-fg", name: "RMFLIP FG", status: "ACTIVE", updated_by: FLIP_ACTOR },
        });
        await prisma.fGRecipe.create({ data: { fg_id: fg.id, updated_by: FLIP_ACTOR } });
        await prisma.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: rm.id, quantity: 1, use_size_calc: false } });
        const months = [7, 8, 9, 10];
        for (const [i, month] of months.entries()) {
            await prisma.fGIssuance.create({
                data: { fg_id: fg.id, channel_id: channel.id, year: 2026, month, qty: [10, 10, 10, 11][i]!, created_by: FLIP_ACTOR },
            });
            // RM Issuance adds 5 per month; it counts only while the snapshot is inactive.
            await prisma.rMIssuance.create({
                data: { rm_id: rm.id, channel_id: channel.id, year: 2026, month, qty: 5, created_by: FLIP_ACTOR },
            });
        }
        await prisma.forecastSetting.upsert({
            where: { id: 1 },
            create: { id: 1, fg_forecast_active: true },
            update: { fg_forecast_active: true },
        });

        try {
            await runRmForecast(flipAfterFirstRmRead(prisma), {
                rm_slug: "rmflip-rm",
                start_year: 2026,
                start_month: 11,
                horizon: 1,
                model_used: "SIMPLE_MOVING_AVERAGE",
            }, FLIP_ACTOR);

            const forecast = await prisma.rMForecast.findFirst({ where: { rm_id: rm.id, year: 2026, month: 11 } });
            const safety = await prisma.rMSafetyStock.findFirst({ where: { rm_id: rm.id, year: 2026, month: 11 } });
            expect(Number(forecast?.base_forecast)).toBe(10);
            expect(Number(safety?.safety_stock_quantity)).toBeCloseTo(0.55, 2);
        } finally {
            const setting = await prisma.forecastSetting.findUnique({ where: { id: 1 } });
            if (setting?.fg_forecast_active === false) {
                await prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: true } });
            }
            await cleanupFlipFixtures();
        }
    });
});

describe("forecast RM run status", () => {
    test("reports a completed job with a malformed result as failed", () => {
        expect(resolveForecastRmRunStatus("job-1", "completed", EMPTY_PROGRESS, { message: "incomplete" })).toEqual({
            jobId: "job-1",
            state: "failed",
            progress: EMPTY_PROGRESS,
            error: "Forecast RM run gagal. Periksa log worker untuk detail.",
        });
    });

    test("returns explicit queued, active, failed, and valid completed branches", () => {
        expect(resolveForecastRmRunStatus("queued", "delayed", EMPTY_PROGRESS, undefined).state).toBe("queued");
        expect(resolveForecastRmRunStatus("active", "active", EMPTY_PROGRESS, undefined).state).toBe("active");
        expect(resolveForecastRmRunStatus("failed", "failed", EMPTY_PROGRESS, undefined).state).toBe("failed");
        expect(resolveForecastRmRunStatus("completed", "completed", EMPTY_PROGRESS, {
            message: "ok",
            processed_rm_count: 1,
            processed_record_count: 2,
            skipped_rm_count: 0,
            skipped_rms: [],
        }).state).toBe("completed");
    });
});
