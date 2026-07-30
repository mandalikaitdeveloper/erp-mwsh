import { Worker, type Job } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../config/queue.js";
import { logActivityFor } from "../../../../../lib/activity-logger.js";
import { redisClient } from "../../../../../config/redis.js";
import * as forecastService from "../../forecast.service.js";
import {
    ForecastRunJobPayloadSchema,
    type ForecastRunJobPayloadDTO,
    type ForecastRunJobResultDTO,
} from "../run.schema.js";
import { RequestForecastSchema } from "@erp/shared/forecast/forecast.schema";
import { GLOBAL_FORECAST_RUN_LOCK_KEY } from "./run.queue.js";

type ForecastRunJob = Pick<
    Job<ForecastRunJobPayloadDTO>,
    "data" | "updateProgress"
> & Partial<Pick<Job<ForecastRunJobPayloadDTO>, "attemptsMade" | "opts">>;

export const FORECAST_RUN_LOCK_DURATION_MS = 180_000;

export async function processForecastRunJob(
    job: ForecastRunJob,
): Promise<ForecastRunJobResultDTO> {
    const payload = ForecastRunJobPayloadSchema.parse(job.data);
    try {
        const request = RequestForecastSchema.pick({
            fg_slug: true,
            start_month: true,
            start_year: true,
            horizon: true,
            model_used: true,
        }).required({ start_month: true, start_year: true }).parse(payload.request);
        const result = await forecastService.run(
            request,
            payload.actorEmail,
        );
        await job.updateProgress({
            processed_fg_count: result.processed_fg_count,
            processed_record_count: result.processed_record_count,
        });
        await logActivityFor(
            payload.actorEmail,
            "CREATE",
            `Forecast Run: ${result.processed_record_count} record(s) untuk ${payload.request.start_month}/${payload.request.start_year}`,
        );
        if (!payload.request.fg_slug) {
            await redisClient.del(GLOBAL_FORECAST_RUN_LOCK_KEY);
        }
        return result;
    } catch (error) {
        const attempts = job.opts?.attempts ?? 1;
        const isFinalAttempt = (job.attemptsMade ?? 0) + 1 >= attempts;
        if (!payload.request.fg_slug && isFinalAttempt) {
            await redisClient.del(GLOBAL_FORECAST_RUN_LOCK_KEY);
        }
        throw error;
    }
}

export function createForecastRunWorker(): Worker<
    ForecastRunJobPayloadDTO,
    ForecastRunJobResultDTO
> {
    return new Worker<ForecastRunJobPayloadDTO, ForecastRunJobResultDTO>(
        QUEUES.FORECAST_RUN,
        processForecastRunJob,
        {
            connection: bullConnection,
            concurrency: 1,
            lockDuration: FORECAST_RUN_LOCK_DURATION_MS,
        },
    );
}
