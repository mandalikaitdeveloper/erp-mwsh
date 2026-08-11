import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
    enqueue,
    getStatus,
    GLOBAL_FORECAST_RUN_LOCK_KEY,
    resolveForecastRunStatus,
} from "../../modules/application/forecast/run/run.service.js";
import { redisClient } from "../../config/redis.js";
import {
    GLOBAL_FORECAST_RUN_JOB_ID,
    getForecastRunQueue,
} from "../../modules/application/forecast/run/queue/run.queue.js";

const ACTOR = "forecast-run@test.local";

async function cleanupJobs() {
    await redisClient.del(GLOBAL_FORECAST_RUN_LOCK_KEY);
    const queue = getForecastRunQueue();
    const jobs = await queue.getJobs(["waiting", "active", "completed", "failed", "delayed"]);
    await Promise.all(jobs.map((job) => job.remove().catch(() => undefined)));
}

describe("forecast run queue service", () => {
    beforeEach(cleanupJobs);
    afterEach(cleanupJobs);

    test("enqueues a targeted run with a unique job ID and queued status", async () => {
        const response = await enqueue(
            { fg_slug: "parfum-a", start_month: 1, start_year: 2026, horizon: 2 },
            ACTOR,
        );

        expect(response.state).toBe("queued");
        expect(response.jobId).not.toBe(GLOBAL_FORECAST_RUN_JOB_ID);
        expect((await getStatus(response.jobId, ACTOR)).state).toBe("queued");
    });

    test("rejects a second global run while the first job is queued", async () => {
        const first = await enqueue(
            { start_month: 1, start_year: 2026, horizon: 2 },
            ACTOR,
        );
        expect(first.jobId).toBe(GLOBAL_FORECAST_RUN_JOB_ID);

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

    test("does not expose a job owned by another actor", async () => {
        const response = await enqueue(
            { fg_slug: "parfum-a", start_month: 1, start_year: 2026 },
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
            skipped_fgs: [],
        }).state).toBe("completed");
    });
});

const EMPTY_PROGRESS = { processed_fg_count: 0, processed_record_count: 0 };
