import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { Job } from "bullmq";
import {
    enqueue,
    getStatus,
    GLOBAL_FORECAST_RUN_LOCK_KEY,
    resolveForecastRunStatus,
} from "../../modules/application/forecast/run/run.service.js";
import { itemForecastFixture } from "./fixtures/item-forecast.fixture.js";
import { redisClient } from "../../config/redis.js";
import {
    GLOBAL_FORECAST_RUN_JOB_ID,
    getForecastRunQueue,
} from "../../modules/application/forecast/run/queue/run.queue.js";

const ACTOR = "forecast-run@test.local";
const fixture = itemForecastFixture({ prefix: "FCQ-" });
let ITEM_ID = "";
beforeAll(async () => { await fixture.cleanup(); ITEM_ID = (await fixture.createFgItem({ suffix: "A" })).id; });
afterAll(fixture.cleanup);

async function cleanupJobs() {
    await redisClient.del(GLOBAL_FORECAST_RUN_LOCK_KEY);
    const queue = getForecastRunQueue();
    const jobs = await queue.getJobs(["waiting", "active", "completed", "failed", "delayed"]);
    await Promise.all(jobs.map((job) => job.remove().catch(() => undefined)));
}

describe("forecast run queue service", () => {
    beforeEach(cleanupJobs);
    afterEach(cleanupJobs);

    test.each(["getJob", "getState", "remove", "enqueue"] as const)("releases owned lock after %s failure and permits retry", async (operation) => {
        const queue = getForecastRunQueue();
        if (operation === "getState" || operation === "remove") {
            await queue.add("forecast-run", { request: { start_month: 1, start_year: 2026 }, actorEmail: ACTOR }, { jobId: GLOBAL_FORECAST_RUN_JOB_ID });
        }
        const state = operation === "remove" ? spyOn(Job.prototype, "getState").mockResolvedValue("completed") : undefined;
        const failure = operation === "getJob" ? spyOn(queue, "getJob")
            : operation === "getState" ? spyOn(Job.prototype, "getState")
            : operation === "remove" ? spyOn(Job.prototype, "remove") : spyOn(queue, "add");
        failure.mockRejectedValue(new Error(`forced ${operation} failure`));
        try {
            await expect(enqueue({ start_month: 1, start_year: 2026 }, ACTOR)).rejects.toThrow(`forced ${operation} failure`);
            expect(await redisClient.get(GLOBAL_FORECAST_RUN_LOCK_KEY)).toBeNull();
        } finally {
            failure.mockRestore();
            state?.mockRestore();
        }
        await cleanupJobs();
        expect((await enqueue({ start_month: 1, start_year: 2026 }, ACTOR)).state).toBe("queued");
    });

    test("failed preflight preserves a replacement owner's token", async () => {
        const failure = spyOn(getForecastRunQueue(), "getJob").mockImplementation(async () => {
            await redisClient.set(GLOBAL_FORECAST_RUN_LOCK_KEY, "foreign-owner", "EX", 60);
            throw new Error("lost ownership");
        });
        try {
            await expect(enqueue({ start_month: 1, start_year: 2026 }, ACTOR)).rejects.toThrow("lost ownership");
            expect(await redisClient.get(GLOBAL_FORECAST_RUN_LOCK_KEY)).toBe("foreign-owner");
        } finally { failure.mockRestore(); }
    });

    test("rejects an out-of-range generated horizon before acquiring a lock", async () => {
        await expect(enqueue({ start_month: 12, start_year: 2100, horizon: 2 }, ACTOR)).rejects.toThrow("Periode forecast");
        expect(await redisClient.get(GLOBAL_FORECAST_RUN_LOCK_KEY)).toBeNull();
        expect(await getForecastRunQueue().getJob(GLOBAL_FORECAST_RUN_JOB_ID)).toBeUndefined();
    });

    test("enqueues a targeted run with a unique job ID and queued status", async () => {
        const response = await enqueue(
            { item_id: ITEM_ID, start_month: 1, start_year: 2026, horizon: 2 },
            ACTOR,
        );

        expect(response.state).toBe("queued");
        expect(response.jobId).not.toBe(GLOBAL_FORECAST_RUN_JOB_ID);
        expect(await redisClient.get(GLOBAL_FORECAST_RUN_LOCK_KEY)).toBeNull();
        expect((await getStatus(response.jobId, ACTOR)).state).toBe("queued");
    });

    test("rejects a second global run while the first job is queued", async () => {
        const first = await enqueue(
            { start_month: 1, start_year: 2026, horizon: 2 },
            ACTOR,
        );
        expect(first.jobId).toBe(GLOBAL_FORECAST_RUN_JOB_ID);
        expect(await redisClient.get(GLOBAL_FORECAST_RUN_LOCK_KEY)).not.toBeNull();

        await expect(
            enqueue({ start_month: 1, start_year: 2026, horizon: 2 }, ACTOR),
        ).rejects.toThrow("Global forecast run sedang berjalan");
    });

    test("atomically allows only one of two concurrent global enqueue requests", async () => {
        const results = await Promise.allSettled([
            enqueue({ start_month: 1, start_year: 2026, horizon: 2 }, ACTOR),
            enqueue({ start_month: 1, start_year: 2026, horizon: 2 }, ACTOR),
        ]);

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    });

    test("deduplicates an active global job even after its previous lock expired", async () => {
        await enqueue({ start_month: 1, start_year: 2026, horizon: 2 }, ACTOR);
        await redisClient.del(GLOBAL_FORECAST_RUN_LOCK_KEY);
        const state = spyOn(Job.prototype, "getState").mockResolvedValue("active");
        try {
            await expect(enqueue({ start_month: 1, start_year: 2026 }, ACTOR)).rejects.toThrow("Global forecast run sedang berjalan");
            expect(await redisClient.get(GLOBAL_FORECAST_RUN_LOCK_KEY)).toBeNull();
            expect(await getForecastRunQueue().getJob(GLOBAL_FORECAST_RUN_JOB_ID)).toBeDefined();
        } finally { state.mockRestore(); }
    });

    test("answers 404 for an unknown or non-FG item_id before it takes the lock", async () => {
        await expect(enqueue({ item_id: crypto.randomUUID(), start_month: 1, start_year: 2026 }, ACTOR)).rejects.toMatchObject({ statusCode: 404 });
        expect(await getForecastRunQueue().getJob(GLOBAL_FORECAST_RUN_JOB_ID)).toBeUndefined();
    });

    test("does not expose a job owned by another actor", async () => {
        const response = await enqueue(
            { item_id: ITEM_ID, start_month: 1, start_year: 2026 },
            ACTOR,
        );

        await expect(getStatus(response.jobId, "other@test.local")).rejects.toThrow(
            "Job forecast tidak ditemukan",
        );
    });

    test("throws NotFoundError for an unknown job", async () => {
        await expect(getStatus(crypto.randomUUID(), ACTOR)).rejects.toThrow(
            "Job forecast tidak ditemukan",
        );
    });

    test("reports a completed job with a missing result as failed", () => {
        expect(resolveForecastRunStatus("job-1", "completed", EMPTY_PROGRESS, undefined)).toEqual({
            jobId: "job-1",
            state: "failed",
            progress: EMPTY_PROGRESS,
            error: "Forecast run gagal. Periksa log worker untuk detail.",
        });
    });

    test("returns explicit queued, active, failed, and valid completed branches", () => {
        expect(resolveForecastRunStatus("queued", "waiting", EMPTY_PROGRESS, undefined).state).toBe("queued");
        expect(resolveForecastRunStatus("active", "active", EMPTY_PROGRESS, undefined).state).toBe("active");
        expect(resolveForecastRunStatus("failed", "failed", EMPTY_PROGRESS, undefined).state).toBe("failed");
        expect(resolveForecastRunStatus("completed", "completed", EMPTY_PROGRESS, {
            message: "ok",
            processed_fg_count: 1,
            processed_record_count: 2,
            skipped_fg_count: 0,
            skipped_items: [],
        }).state).toBe("completed");
    });
});

const EMPTY_PROGRESS = { processed_fg_count: 0, processed_record_count: 0 };
