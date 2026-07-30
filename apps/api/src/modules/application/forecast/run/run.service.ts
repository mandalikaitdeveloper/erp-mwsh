import { ConflictError, NotFoundError } from "../../../../lib/errors.js";
import { redisClient } from "../../../../config/redis.js";
import { ForecastRunJobPayloadSchema, ForecastRunJobResultSchema } from "./run.schema.js";
import { z } from "zod";
import { RequestForecastSchema } from "@erp/shared/forecast/forecast.schema";
import type { RequestForecastDTO } from "@erp/shared/forecast/forecast.schema";
import type {
    ResponseForecastRunEnqueueDTO,
    ResponseForecastRunStatusDTO,
} from "@erp/shared/forecast/forecast.schema";
import {
    enqueueForecastRun,
    getForecastRunQueue,
    GLOBAL_FORECAST_RUN_JOB_ID,
    GLOBAL_FORECAST_RUN_LOCK_KEY,
} from "./queue/run.queue.js";

export { GLOBAL_FORECAST_RUN_LOCK_KEY } from "./queue/run.queue.js";

const EMPTY_PROGRESS = {
    processed_fg_count: 0,
    processed_record_count: 0,
};

export async function enqueue(
    request: Pick<z.infer<typeof RequestForecastSchema>, "fg_slug" | "horizon" | "model_used"> &
        Required<Pick<z.infer<typeof RequestForecastSchema>, "start_month" | "start_year">>,
    actorEmail: string,
): Promise<ResponseForecastRunEnqueueDTO> {
    let globalLockAcquired = false;
    if (!request.fg_slug) {
        const locked = await redisClient.set(
            GLOBAL_FORECAST_RUN_LOCK_KEY,
            actorEmail,
            "EX",
            3600,
            "NX",
        );
        if (!locked) {
            throw new ConflictError("Global forecast run sedang berjalan");
        }
        globalLockAcquired = true;
        const existing = await getForecastRunQueue().getJob(
            GLOBAL_FORECAST_RUN_JOB_ID,
        );
        if (existing) {
            const state = await existing.getState();
            if (["waiting", "active", "delayed", "prioritized"].includes(state)) {
                await redisClient.del(GLOBAL_FORECAST_RUN_LOCK_KEY);
                throw new ConflictError("Global forecast run sedang berjalan");
            }
            await existing.remove();
        }
    }

    try {
        const jobId = await enqueueForecastRun({ request, actorEmail });
        return { jobId, state: "queued" };
    } catch (error) {
        if (globalLockAcquired) {
            await redisClient.del(GLOBAL_FORECAST_RUN_LOCK_KEY);
        }
        throw error;
    }
}

export async function getStatus(
    jobId: string,
    actorEmail: string,
): Promise<ResponseForecastRunStatusDTO> {
    const job = await getForecastRunQueue().getJob(jobId);
    if (!job) throw new NotFoundError("Job forecast tidak ditemukan");
    const payload = ForecastRunJobPayloadSchema.safeParse(job.data);
    if (!payload.success || payload.data.actorEmail !== actorEmail) {
        throw new NotFoundError("Job forecast tidak ditemukan");
    }

    const rawState = await job.getState();
    const state = rawState === "completed"
        ? "completed"
        : rawState === "failed"
          ? "failed"
          : rawState === "active"
            ? "active"
            : "queued";
    const rawProgress = job.progress;
    const progressRecord =
        typeof rawProgress === "object" && rawProgress !== null
            ? rawProgress as Record<string, unknown>
            : null;
    const progress =
        progressRecord
            ? {
                  processed_fg_count:
                      typeof progressRecord.processed_fg_count === "number"
                          ? progressRecord.processed_fg_count
                          : 0,
                  processed_record_count:
                      typeof progressRecord.processed_record_count === "number"
                          ? progressRecord.processed_record_count
                          : 0,
              }
            : EMPTY_PROGRESS;
    const result = ForecastRunJobResultSchema.safeParse(job.returnvalue);

    return {
        jobId,
        state,
        progress,
        ...(state === "completed" && result.success && { result: result.data }),
        ...(state === "failed" && {
            error: "Forecast run gagal. Periksa log worker untuk detail.",
        }),
    };
}
