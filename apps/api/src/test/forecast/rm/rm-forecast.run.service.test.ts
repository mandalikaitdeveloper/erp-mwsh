import { describe, expect, test } from "bun:test";
import { resolveForecastRmRunStatus } from "../../../modules/application/forecast/rm/run/run.service.js";

const EMPTY_PROGRESS = { processed_rm_count: 0, processed_record_count: 0 };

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
