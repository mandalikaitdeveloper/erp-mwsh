import { UnrecoverableError, Worker, type Job } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../../config/queue.js";
import {
    ForecastRmRunJobPayloadSchema,
    type ForecastRmRunJobPayloadDTO,
    type ForecastRmRunJobResultDTO,
} from "../run.schema.js";
import { releaseRmGlobalLock } from "./run.queue.js";
import { RM_ENGINE_NOT_ON_ITEMS_CODE, RM_ENGINE_NOT_ON_ITEMS_MESSAGE } from "../run.service.js";

type ForecastRmRunJob = Pick<
    Job<ForecastRmRunJobPayloadDTO>,
    "data" | "updateProgress"
> & Partial<Pick<Job<ForecastRmRunJobPayloadDTO>, "attemptsMade" | "opts">>;

export const FORECAST_RM_RUN_LOCK_DURATION_MS = 180_000;

export async function processForecastRmRunJob(
    job: ForecastRmRunJob,
): Promise<ForecastRmRunJobResultDTO> {
    const payload = ForecastRmRunJobPayloadSchema.parse(job.data);
    // S3b-1 (plan N6): the RM run does not plan items yet. Refuse the job, write nothing, and free the global lock.
    // S3b-2 (BR22) restores the run from git history (commit before this change) on items.
    if (payload.lockToken) await releaseRmGlobalLock(payload.lockToken);
    throw new UnrecoverableError(`${RM_ENGINE_NOT_ON_ITEMS_CODE}: ${RM_ENGINE_NOT_ON_ITEMS_MESSAGE}`);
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