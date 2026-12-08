import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { redisClient } from "../../config/redis.js";
import {
    processForecastRunJob,
    createForecastRunWorker,
    FORECAST_RUN_LOCK_DURATION_MS,
} from "../../modules/application/forecast/run/queue/run.worker.js";
import { GLOBAL_FORECAST_RUN_LOCK_KEY } from "../../modules/application/forecast/run/queue/run.queue.js";
import { itemForecastFixture } from "./fixtures/item-forecast.fixture.js";

const ACTOR = "forecast-worker@test.local";
const fixture = itemForecastFixture({ prefix: "FCW-" });

async function cleanup() {
    await redisClient.del(GLOBAL_FORECAST_RUN_LOCK_KEY);
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
    await fixture.cleanup();
}

async function seedRunnableItem() {
    const suffix = crypto.randomUUID().slice(0, 8);
    const item = await fixture.createFgItem({ suffix });
    const channel = await fixture.createChannel(suffix);
    await fixture.addIssuanceSeries(item.id, channel.id, { year: 2025, month: 12 }, 12, 100);
    return item;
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
        const item = await seedRunnableItem();
        const progress: unknown[] = [];
        const result = await processForecastRunJob({
            data: {
                request: { item_id: item.id, start_month: 1, start_year: 2026, horizon: 2 },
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
                    request: { item_id: crypto.randomUUID(), start_month: 1, start_year: 2026 },
                    actorEmail: ACTOR,
                },
                updateProgress: async () => undefined,
            }),
        ).rejects.toThrow("tidak ditemukan");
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
