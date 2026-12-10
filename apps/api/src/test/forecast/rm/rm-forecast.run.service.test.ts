import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { redisClient } from "../../../config/redis.js";
import { processForecastRmRunJob } from "../../../modules/application/forecast/rm/run/queue/run.worker.js";
import { GLOBAL_FORECAST_RM_RUN_LOCK_KEY } from "../../../modules/application/forecast/rm/run/queue/run.queue.js";
import { resolveForecastRmRunStatus } from "../../../modules/application/forecast/rm/run/run.service.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { restoreForecastSetting, snapshotForecastSetting, type ForecastSettingSnapshot } from "./forecast-setting.snapshot.js";
import { ITEM_PLANNING_ACTOR, itemPlanningFixture } from "./fixtures/item-planning.fixture.js";

const EMPTY_PROGRESS = { processed_rm_count: 0, processed_record_count: 0 };

// S3b-2 T10 (BR22, N4): the RM run worker on items. The mode check of the route is in `rm-forecast.run.route.test.ts`.
// Replaced in this file (L234): "a setting that turns inactive during the run keeps the start mode for usage, metric, and
// safety" (BR11, RM slug). The rule "one mode snapshot per run" no longer exists: the run uses RM Issuance usage only (BR22,
// BR23) and runs with FG Forecast inactive only. The new rule is the N4 held-lock race below.
const PREFIX = "RMWRK-";
const ACTOR = "rm-run-worker@test.local";
const LOCK_TOKEN = "rm-run-worker-token";
const fixture = itemPlanningFixture(PREFIX);

let settingBefore: ForecastSettingSnapshot | undefined;
let channelId = 0;

beforeAll(async () => { settingBefore = await snapshotForecastSetting(); });
afterAll(async () => {
    await fixture.restoreSetting();
    if (settingBefore !== undefined) await restoreForecastSetting(settingBefore);
});
beforeEach(async () => {
    await fixture.cleanup();
    await redisClient.del(GLOBAL_FORECAST_RM_RUN_LOCK_KEY);
    await fixture.pinSetting({ fgForecastActive: false });
    const code = `${PREFIX.replace(/[^A-Z0-9]/g, "_")}CH_1`;
    const channel = await prisma.issuanceChannel.upsert({
        where: { code }, create: { code, name: "RMWRK channel", created_by: ITEM_PLANNING_ACTOR }, update: {}, select: { id: true },
    });
    channelId = channel.id;
});
afterEach(async () => {
    await redisClient.del(GLOBAL_FORECAST_RM_RUN_LOCK_KEY);
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
    await fixture.cleanup();
});

/** An RM item with 14 months of issuance ending 2026-12: the run of 2027-01 plans it. */
async function seedPlannedRm(): Promise<{ id: string; sku: string }> {
    const rm = await fixture.createRm({ sku: `${PREFIX}RM` });
    await prisma.itemIssuance.createMany({
        data: Array.from({ length: 14 }, (_, i) => {
            const date = new Date(Date.UTC(2025, 10 + i, 1));
            return {
                item_id: rm.id, item_type: "RM" as const, channel_id: channelId,
                year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, qty: 10, created_by: ITEM_PLANNING_ACTOR,
            };
        }),
    });
    return rm;
}

const globalRequest = { start_month: 1, start_year: 2027, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" as const };
const forecastRowsOf = (itemId: string) => prisma.rMForecast.count({ where: { item_id: itemId } });
const lockHeld = async (): Promise<boolean> => (await redisClient.get(GLOBAL_FORECAST_RM_RUN_LOCK_KEY)) !== null;

describe("RM run worker (BR22)", () => {
    test("runs the engine on items, reports progress, logs the actor, and releases the global lock", async () => {
        const rm = await seedPlannedRm();
        await redisClient.set(GLOBAL_FORECAST_RM_RUN_LOCK_KEY, LOCK_TOKEN, "EX", 60);
        const progress: unknown[] = [];

        const result = await processForecastRmRunJob({
            data: { request: globalRequest, actorEmail: ACTOR, lockToken: LOCK_TOKEN },
            updateProgress: async (value: unknown) => { progress.push(value); },
        });

        expect(result).toMatchObject({ processed_rm_count: 1, processed_record_count: 1 });
        expect(progress).toEqual([{ processed_rm_count: 1, processed_record_count: 1 }]);
        expect(await forecastRowsOf(rm.id)).toBe(1);
        expect(await lockHeld()).toBe(false);
        const [entry] = await prisma.loggingActivity.findMany({ where: { email: ACTOR } });
        expect(entry?.description.startsWith("Forecast RM Run: 1 record(s) untuk 1/2027")).toBe(true);
    });

    test("a targeted run of one item takes and releases no global lock", async () => {
        const rm = await seedPlannedRm();
        await redisClient.set(GLOBAL_FORECAST_RM_RUN_LOCK_KEY, "other-run", "EX", 60);

        await processForecastRmRunJob({
            data: { request: { ...globalRequest, item_id: rm.id }, actorEmail: ACTOR, lockToken: "other-run" },
            updateProgress: async () => undefined,
        });

        expect(await forecastRowsOf(rm.id)).toBe(1);
        expect(await redisClient.get(GLOBAL_FORECAST_RM_RUN_LOCK_KEY)).toBe("other-run");
    });

    // No planned item exists in these two runs, so the engine fails with 404 after the payload parse.
    test("releases the global lock in finally on the final attempt of a failed run", async () => {
        await redisClient.set(GLOBAL_FORECAST_RM_RUN_LOCK_KEY, LOCK_TOKEN, "EX", 60);

        await expect(processForecastRmRunJob({
            data: { request: globalRequest, actorEmail: ACTOR, lockToken: LOCK_TOKEN },
            updateProgress: async () => undefined,
            attemptsMade: 2,
            opts: { attempts: 3 },
        })).rejects.toBeDefined();

        expect(await lockHeld()).toBe(false);
    });

    test("keeps the global lock when a failed run still has attempts left", async () => {
        await redisClient.set(GLOBAL_FORECAST_RM_RUN_LOCK_KEY, LOCK_TOKEN, "EX", 60);

        await expect(processForecastRmRunJob({
            data: { request: globalRequest, actorEmail: ACTOR, lockToken: LOCK_TOKEN },
            updateProgress: async () => undefined,
            attemptsMade: 0,
            opts: { attempts: 3 },
        })).rejects.toBeDefined();

        expect(await lockHeld()).toBe(true);
    });

    test("refuses a job without a write when FG Forecast is active, ends it for good, and releases the lock", async () => {
        const rm = await seedPlannedRm();
        await fixture.pinSetting({ fgForecastActive: true });
        await redisClient.set(GLOBAL_FORECAST_RM_RUN_LOCK_KEY, LOCK_TOKEN, "EX", 60);
        const progress: unknown[] = [];

        await expect(processForecastRmRunJob({
            data: { request: globalRequest, actorEmail: ACTOR, lockToken: LOCK_TOKEN },
            updateProgress: async (value: unknown) => { progress.push(value); },
            attemptsMade: 0,
            opts: { attempts: 3 },
        })).rejects.toMatchObject({ name: "UnrecoverableError", message: expect.stringContaining("RM_RUN_FG_FORECAST_ACTIVE") });

        expect(await forecastRowsOf(rm.id)).toBe(0);
        expect(progress).toEqual([]);
        expect(await lockHeld()).toBe(false);
        expect(await prisma.loggingActivity.count({ where: { email: ACTOR } })).toBe(0);
    });

    // N4, L381, L475: the check must run after the settings save that is open when the job starts. A test in sequence passes
    // when the worker reads the mode early. Here the save holds the settings row. The worker reads the mode `FOR SHARE`, so it
    // waits for the save, sees FG Forecast active, and writes nothing.
    test("N4: a settings save that turns FG Forecast active while the job waits stops the job before its first write", async () => {
        const rm = await seedPlannedRm();
        await redisClient.set(GLOBAL_FORECAST_RM_RUN_LOCK_KEY, LOCK_TOKEN, "EX", 60);
        const save = await holdLock(async (tx) => {
            await tx.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: true } });
        });
        let outcome: unknown = "pending";
        const job = processForecastRmRunJob({
            data: { request: globalRequest, actorEmail: ACTOR, lockToken: LOCK_TOKEN },
            updateProgress: async () => undefined,
            attemptsMade: 0,
            opts: { attempts: 3 },
        }).then((value) => { outcome = value; }, (error: unknown) => { outcome = error; });

        try {
            await waitForLockWaiters(1);
            expect(outcome).toBe("pending");
        } finally {
            await save.release();
        }
        await job;

        expect(outcome).toMatchObject({ name: "UnrecoverableError", message: expect.stringContaining("RM_RUN_FG_FORECAST_ACTIVE") });
        expect(await forecastRowsOf(rm.id)).toBe(0);
        expect(await lockHeld()).toBe(false);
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
            skipped_items: [],
        }).state).toBe("completed");
    });
});
