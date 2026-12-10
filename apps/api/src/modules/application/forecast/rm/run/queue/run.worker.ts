import { UnrecoverableError, Worker, type Job } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../../config/queue.js";
import { auditIdentityFromJob, logActivityFor } from "../../../../../../lib/activity-logger.js";
import { AppError } from "../../../../../../lib/errors.js";
import * as rmForecastService from "../../rm-forecast.service.js";
import { RM_RUN_FG_FORECAST_ACTIVE_CODE } from "../../internal/rm-forecast.run.shared.js";
import {
    ForecastRmRunJobPayloadSchema,
    type ForecastRmRunJobPayloadDTO,
    type ForecastRmRunJobResultDTO,
} from "../run.schema.js";
import { RequestForecastRmSchema } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { releaseRmGlobalLock } from "./run.queue.js";

type ForecastRmRunJob = Pick<
    Job<ForecastRmRunJobPayloadDTO>,
    "data" | "updateProgress"
> & Partial<Pick<Job<ForecastRmRunJobPayloadDTO>, "attemptsMade" | "opts">>;

export const FORECAST_RM_RUN_LOCK_DURATION_MS = 180_000;

const isFgForecastActiveRefusal = (error: unknown): error is AppError =>
    error instanceof AppError && error.code === RM_RUN_FG_FORECAST_ACTIVE_CODE;

export async function processForecastRmRunJob(
    job: ForecastRmRunJob,
): Promise<ForecastRmRunJobResultDTO> {
    const payload = ForecastRmRunJobPayloadSchema.parse(job.data);
    try {
        const request = RequestForecastRmSchema.pick({
            item_id: true,
            start_month: true,
            start_year: true,
            horizon: true,
            model_used: true,
        }).required({ start_month: true, start_year: true }).parse(payload.request);
        const result = await rmForecastService.run(request, payload.actorEmail);
        await job.updateProgress({
            processed_rm_count: result.processed_rm_count,
            processed_record_count: result.processed_record_count,
        });
        await logActivityFor(
            auditIdentityFromJob(payload),
            "CREATE",
            `Forecast RM Run: ${result.processed_record_count} record(s) untuk ${payload.request.start_month}/${payload.request.start_year}`,
        );
        if (!payload.request.item_id && payload.lockToken) {
            await releaseRmGlobalLock(payload.lockToken);
        }
        return result;
    } catch (error) {
        const attempts = job.opts?.attempts ?? 1;
        const isFinalAttempt = (job.attemptsMade ?? 0) + 1 >= attempts;
        // N4: FG Forecast turned active after the enqueue. A retry would meet the same mode, so the job ends here, and
        // the lock is freed now. The service refused before its first write.
        const refused = isFgForecastActiveRefusal(error);
        if (!payload.request.item_id && (isFinalAttempt || refused) && payload.lockToken) {
            await releaseRmGlobalLock(payload.lockToken);
        }
        if (refused) throw new UnrecoverableError(`${error.code}: ${error.message}`);
        throw error;
    }
}

export function createForecastRmRunWorker(): Worker<
    ForecastRmRunJobPayloadDTO,
    ForecastRmRunJobResultDTO
> {
    return new Worker<ForecastRmRunJobPayloadDTO, ForecastRmRunJobResultDTO>(
        QUEUES.RM_FORECAST_RUN,
        processForecastRmRunJob,
        {
            connection: bullConnection,
            concurrency: 1,
            lockDuration: FORECAST_RM_RUN_LOCK_DURATION_MS,
        },
    );
}
