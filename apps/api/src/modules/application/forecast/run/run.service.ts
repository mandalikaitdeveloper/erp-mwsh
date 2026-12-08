import { randomUUID } from "node:crypto";
import { ConflictError, NotFoundError } from "../../../../lib/errors.js";
import prisma from "../../../../config/prisma.js";
import { redisClient } from "../../../../config/redis.js";
import {
    ForecastRunJobPayloadSchema,
    ForecastRunJobResultSchema,
} from "./run.schema.js";
import { z } from "zod";
import { isForecastPeriodRangeValid, FORECAST_PERIOD_RANGE_ERROR } from "@erp/shared/forecast/forecast-period";
import {
    RequestForecastSchema,
    type ResponseForecastRunEnqueueDTO,
    type ResponseForecastRunStatusDTO,
} from "@erp/shared/forecast/forecast.schema";
import {
    enqueueForecastRun,
    getForecastRunQueue,
    releaseGlobalLock,
    GLOBAL_FORECAST_RUN_JOB_ID,
    GLOBAL_FORECAST_RUN_LOCK_KEY,
} from "./queue/run.queue.js";

export { GLOBAL_FORECAST_RUN_LOCK_KEY } from "./queue/run.queue.js";

const EMPTY_PROGRESS = {
    processed_fg_count: 0,
    processed_record_count: 0,
};

const RUN_FAILED_ERROR = "Forecast run gagal. Periksa log worker untuk detail.";

export function resolveForecastRunStatus(
    jobId: string,
    rawState: string,
    progress: typeof EMPTY_PROGRESS,
    returnvalue: unknown,
): ResponseForecastRunStatusDTO {
    if (rawState === "active") return { jobId, state: "active", progress };
    if (rawState === "failed") {
        return { jobId, state: "failed", progress, error: RUN_FAILED_ERROR };
    }
    if (rawState === "completed") {
        const result = ForecastRunJobResultSchema.safeParse(returnvalue);
        return result.success
            ? { jobId, state: "completed", progress, result: result.data }
            : { jobId, state: "failed", progress, error: RUN_FAILED_ERROR };
    }
    return { jobId, state: "queued", progress };
}

export async function enqueue(
    request: Pick<z.infer<typeof RequestForecastSchema>, "item_id" | "horizon" | "model_used"> &
        Required<Pick<z.infer<typeof RequestForecastSchema>, "start_month" | "start_year">>,
    actorEmail: string,
    actAsActorEmail?: string,
): Promise<ResponseForecastRunEnqueueDTO> {
    const parsedRequest = RequestForecastSchema
        .pick({
            item_id: true,
            horizon: true,
            model_used: true,
            start_month: true,
            start_year: true,
        })
        .required({ start_month: true, start_year: true })
        .refine((body) => isForecastPeriodRangeValid(body.start_year, body.start_month, body.horizon ?? 4), { message: FORECAST_PERIOD_RANGE_ERROR })
        .parse(request);

    // An unknown, non-FG, or trashed item answers 404 now, not later inside the job. The run still checks the status (BR1).
    if (parsedRequest.item_id) {
        const target = await prisma.item.findFirst({
            where: { id: parsedRequest.item_id, type: "FG", deleted_at: null },
            select: { id: true },
        });
        if (!target) throw new NotFoundError("Item FG tidak ditemukan");
    }

    let lockToken: string | undefined;
    if (!parsedRequest.item_id) {
        lockToken = randomUUID();
        const locked = await redisClient.set(
            GLOBAL_FORECAST_RUN_LOCK_KEY,
            lockToken,
            "EX",
            3600,
            "NX",
        );
        if (!locked) {
            throw new ConflictError("Global forecast run sedang berjalan");
        }
    }

    try {
        const existing = lockToken ? await getForecastRunQueue().getJob(
            GLOBAL_FORECAST_RUN_JOB_ID,
        ) : undefined;
        if (existing) {
            const state = await existing.getState();
            if (["waiting", "active", "delayed", "prioritized"].includes(state)) {
                throw new ConflictError("Global forecast run sedang berjalan");
            }
            await existing.remove();
        }
        const jobId = await enqueueForecastRun({ request: parsedRequest, actorEmail, ...(actAsActorEmail ? { actAsActorEmail } : {}), lockToken });
        return { jobId, state: "queued" };
    } catch (error) {
        if (lockToken) {
            await releaseGlobalLock(lockToken);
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
    return resolveForecastRunStatus(jobId, rawState, progress, job.returnvalue);
}
