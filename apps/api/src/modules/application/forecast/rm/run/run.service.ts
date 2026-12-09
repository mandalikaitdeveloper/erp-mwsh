import { randomUUID } from "node:crypto";
import { ConflictError, NotFoundError } from "../../../../../lib/errors.js";
import { redisClient } from "../../../../../config/redis.js";
import {
    ForecastRmRunJobPayloadSchema,
    ForecastRmRunJobResultSchema,
} from "./run.schema.js";
import { z } from "zod";
import {
    RequestForecastRmSchema,
    type ResponseForecastRmRunEnqueueDTO,
    type ResponseForecastRmRunStatusDTO,
} from "@erp/shared/forecast/rm/rm-forecast.schema";
import {
    enqueueForecastRmRun,
    getForecastRmRunQueue,
    releaseRmGlobalLock,
    GLOBAL_FORECAST_RM_RUN_JOB_ID,
    GLOBAL_FORECAST_RM_RUN_LOCK_KEY,
} from "./queue/run.queue.js";

export { GLOBAL_FORECAST_RM_RUN_LOCK_KEY } from "./queue/run.queue.js";

const EMPTY_PROGRESS = {
    processed_rm_count: 0,
    processed_record_count: 0,
};

// S3b-1 (plan N6): the RM run does not plan items yet. S3b-2 (BR22) removes this refusal and ports the engine.
export const RM_ENGINE_NOT_ON_ITEMS_CODE = "RM_ENGINE_NOT_ON_ITEMS";
export const RM_ENGINE_NOT_ON_ITEMS_MESSAGE = "Mode RM Issuance untuk item belum tersedia.";
export const refuseRmEngineRun = (): never => {
    throw new ConflictError(RM_ENGINE_NOT_ON_ITEMS_MESSAGE, RM_ENGINE_NOT_ON_ITEMS_CODE);
};

const RUN_FAILED_ERROR = "Forecast RM run gagal. Periksa log worker untuk detail.";

export function resolveForecastRmRunStatus(
    jobId: string,
    rawState: string,
    progress: typeof EMPTY_PROGRESS,
    returnvalue: unknown,
): ResponseForecastRmRunStatusDTO {
    if (rawState === "active") return { jobId, state: "active", progress };
    if (rawState === "failed") {
        return { jobId, state: "failed", progress, error: RUN_FAILED_ERROR };
    }
    if (rawState === "completed") {
        const result = ForecastRmRunJobResultSchema.safeParse(returnvalue);
        return result.success
            ? { jobId, state: "completed", progress, result: result.data }
            : { jobId, state: "failed", progress, error: RUN_FAILED_ERROR };
    }
    return { jobId, state: "queued", progress };
}

export async function enqueue(
    request: Pick<z.infer<typeof RequestForecastRmSchema>, "item_id" | "horizon" | "model_used"> &
        Required<Pick<z.infer<typeof RequestForecastRmSchema>, "start_month" | "start_year">>,
    actorEmail: string,
    actAsActorEmail?: string,
): Promise<ResponseForecastRmRunEnqueueDTO> {
    // Before the lock and the queue: nothing is enqueued while the engine is not on items.
    refuseRmEngineRun();
    const parsedRequest = RequestForecastRmSchema
        .pick({
            item_id: true,
            horizon: true,
            model_used: true,
            start_month: true,
            start_year: true,
        })
        .required({ start_month: true, start_year: true })
        .parse(request);

    let lockToken: string | undefined;
    if (!parsedRequest.item_id) {
        lockToken = randomUUID();
        const locked = await redisClient.set(
            GLOBAL_FORECAST_RM_RUN_LOCK_KEY,
            lockToken,
            "EX",
            3600,
            "NX",
        );
        if (!locked) {
            throw new ConflictError("Global forecast RM run sedang berjalan");
        }
        const existing = await getForecastRmRunQueue().getJob(
            GLOBAL_FORECAST_RM_RUN_JOB_ID,
        );
        if (existing) {
            const state = await existing.getState();
            if (["waiting", "active", "delayed", "prioritized"].includes(state)) {
                await releaseRmGlobalLock(lockToken);
                throw new ConflictError("Global forecast RM run sedang berjalan");
            }
            await existing.remove();
        }
    }

    try {
        const jobId = await enqueueForecastRmRun({ request: parsedRequest, actorEmail, ...(actAsActorEmail ? { actAsActorEmail } : {}), lockToken });
        return { jobId, state: "queued" };
    } catch (error) {
        if (lockToken) {
            await releaseRmGlobalLock(lockToken);
        }
        throw error;
    }
}

export async function getStatus(
    jobId: string,
    actorEmail: string,
): Promise<ResponseForecastRmRunStatusDTO> {
    const job = await getForecastRmRunQueue().getJob(jobId);
    if (!job) throw new NotFoundError("Job forecast RM tidak ditemukan");
    const payload = ForecastRmRunJobPayloadSchema.safeParse(job.data);
    if (!payload.success || payload.data.actorEmail !== actorEmail) {
        throw new NotFoundError("Job forecast RM tidak ditemukan");
    }

    const rawState = await job.getState();
    const rawProgress = job.progress;
    const progressRecord =
        typeof rawProgress === "object" && rawProgress !== null
            ? rawProgress as Record<string, unknown>
            : null;
    const progress =
        progressRecord
            ? {
                  processed_rm_count:
                      typeof progressRecord.processed_rm_count === "number"
                          ? progressRecord.processed_rm_count
                          : 0,
                  processed_record_count:
                      typeof progressRecord.processed_record_count === "number"
                          ? progressRecord.processed_record_count
                          : 0,
              }
            : EMPTY_PROGRESS;
    return resolveForecastRmRunStatus(jobId, rawState, progress, job.returnvalue);
}
