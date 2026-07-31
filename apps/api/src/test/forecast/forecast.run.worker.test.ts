import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { redisClient } from "../../config/redis.js";
import {
    processForecastRunJob,
    createForecastRunWorker,
    FORECAST_RUN_LOCK_DURATION_MS,
} from "../../modules/application/forecast/run/queue/run.worker.js";
import { GLOBAL_FORECAST_RUN_LOCK_KEY } from "../../modules/application/forecast/run/queue/run.queue.js";

const ACTOR = "forecast-worker@test.local";
const FG_PREFIX = "FC-WORKER-";
const CH_PREFIX = "FC_WORKER_";

async function cleanup() {
    await redisClient.del(GLOBAL_FORECAST_RUN_LOCK_KEY);
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
    await prisma.forecast.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.fGSafetyStock.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.fGIssuance.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.finishGoodForecastParam.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: FG_PREFIX } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: CH_PREFIX } } });
}

async function seedRunnableFg() {
    const suffix = crypto.randomUUID().slice(0, 8);
    const fg = await prisma.finishGood.create({
        data: {
            code: `${FG_PREFIX}${suffix}`,
            slug: `${FG_PREFIX}${suffix}`.toLowerCase(),
            name: `Forecast Worker ${suffix}`,
            updated_by: ACTOR,
            forecast_param: { create: { z_value: 1.65, lead_time: 30 } },
        },
    });
    const channel = await prisma.issuanceChannel.create({
        data: { code: `${CH_PREFIX}${suffix}`, name: `Worker ${suffix}`, created_by: ACTOR },
    });
    await prisma.fGIssuance.createMany({
        data: Array.from({ length: 12 }, (_, index) => ({
            fg_id: fg.id,
            channel_id: channel.id,
            year: 2025,
            month: index + 1,
            qty: 100,
            created_by: ACTOR,
        })),
    });
    return fg;
}

describe("forecast run worker", () => {
    beforeEach(cleanup);
    afterEach(cleanup);

    test("creates a worker with a lock margin above the transaction timeout", () => {
        const worker = createForecastRunWorker();
        expect(worker).toBeDefined();
        expect(typeof worker.close).toBe("function");
        expect(FORECAST_RUN_LOCK_DURATION_MS).toBeGreaterThan(120_000);
        void worker.close();
    });

    test("runs forecast, updates progress, and logs activity after success", async () => {
        const fg = await seedRunnableFg();
        const progress: unknown[] = [];
        const result = await processForecastRunJob({
            data: {
                request: { fg_slug: fg.slug, start_month: 1, start_year: 2026, horizon: 2 },
                actorEmail: ACTOR,
            },
            updateProgress: async (value: unknown) => {
                progress.push(value);
            },
        });

        expect(result.processed_record_count).toBe(2);
        expect(progress.at(-1)).toEqual({
            processed_fg_count: 1,
            processed_record_count: 2,
        });
        const activity = await prisma.loggingActivity.findFirst({
            where: { email: ACTOR, activity: "CREATE" },
            orderBy: { id: "desc" },
        });
        expect(activity?.description).toContain("Forecast Run:");
        expect(await prisma.loggingActivity.count({
            where: { email: ACTOR, activity: "CREATE", description: { contains: "Forecast Run" } },
        })).toBe(1);
    });

    test("propagates service failure without writing success activity", async () => {
        await expect(
            processForecastRunJob({
                data: {
                    request: { fg_slug: "missing-forecast-fg", start_month: 1, start_year: 2026 },
                    actorEmail: ACTOR,
                },
                updateProgress: async () => undefined,
            }),
        ).rejects.toThrow("FG tidak ditemukan");
        expect(await prisma.loggingActivity.count({ where: { email: ACTOR } })).toBe(0);
    });

    test("keeps the global lock when BullMQ will retry the failed job", async () => {
        const lockToken = crypto.randomUUID();
        await redisClient.set(GLOBAL_FORECAST_RUN_LOCK_KEY, lockToken, "EX", 3600);

        await expect(
            processForecastRunJob({
                data: {
                    request: { start_month: 1, start_year: 2026 },
                    actorEmail: ACTOR,
                    lockToken,
                },
                attemptsMade: 0,
                opts: { attempts: 3 },
                updateProgress: async () => undefined,
            }),
        ).rejects.toThrow();

        const lockValue = await redisClient.get(GLOBAL_FORECAST_RUN_LOCK_KEY);
        expect(lockValue).toBe(lockToken);
    });

    test("does NOT delete the lock when token does not match (ownership guard)", async () => {
        const otherToken = crypto.randomUUID();
        await redisClient.set(GLOBAL_FORECAST_RUN_LOCK_KEY, otherToken, "EX", 3600);

        await expect(
            processForecastRunJob({
                data: {
                    request: { start_month: 1, start_year: 2026 },
                    actorEmail: ACTOR,
                    lockToken: crypto.randomUUID(),
                },
                attemptsMade: 2,
                opts: { attempts: 3 },
                updateProgress: async () => undefined,
            }),
        ).rejects.toThrow();

        const lockValue = await redisClient.get(GLOBAL_FORECAST_RUN_LOCK_KEY);
        expect(lockValue).toBe(otherToken);
    });
});
