import { Queue } from "bullmq";
import { randomUUID } from "node:crypto";
import { bullConnection, QUEUES } from "../../../../../../config/queue.js";
import { redisClient } from "../../../../../../config/redis.js";
import type { ForecastRmRunJobPayloadDTO } from "../run.schema.js";

export const GLOBAL_FORECAST_RM_RUN_JOB_ID = "forecast-rm-run-global";
export const GLOBAL_FORECAST_RM_RUN_LOCK_KEY = "forecast:rm:run:global:lock";

let queue: Queue<ForecastRmRunJobPayloadDTO> | undefined;

export function getForecastRmRunQueue(): Queue<ForecastRmRunJobPayloadDTO> {
    if (!queue) {
        queue = new Queue<ForecastRmRunJobPayloadDTO>(
            QUEUES.RM_FORECAST_RUN,
            { connection: bullConnection },
        );
    }
    return queue;
}

export async function releaseRmGlobalLock(token: string): Promise<boolean> {
    const result = (await redisClient.eval(
        `
        if redis.call("get", KEYS[1]) == ARGV[1] then
            return redis.call("del", KEYS[1])
        end
        return 0
        `,
        1,
        GLOBAL_FORECAST_RM_RUN_LOCK_KEY,
        token,
    )) as number;
    return result === 1;
}

export async function enqueueForecastRmRun(
    payload: ForecastRmRunJobPayloadDTO,
): Promise<string> {
    const jobId = payload.request.rm_slug
        ? randomUUID()
        : GLOBAL_FORECAST_RM_RUN_JOB_ID;
    await getForecastRmRunQueue().add("forecast-rm-run", payload, {
        jobId,
        attempts: 3,
        backoff: { type: "exponential", delay: 5000 },
        removeOnComplete: { age: 3600, count: 100 },
        removeOnFail: { age: 3600, count: 100 },
    });
    return jobId;
}
