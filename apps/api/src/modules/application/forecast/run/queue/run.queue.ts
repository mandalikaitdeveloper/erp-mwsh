import { Queue } from "bullmq";
import { randomUUID } from "node:crypto";
import { bullConnection, QUEUES } from "../../../../../config/queue.js";
import { redisClient } from "../../../../../config/redis.js";
import type { ForecastRunJobPayloadDTO } from "../run.schema.js";

export const GLOBAL_FORECAST_RUN_JOB_ID = "forecast-run-global";
export const GLOBAL_FORECAST_RUN_LOCK_KEY = "forecast:run:global:lock";

let queue: Queue<ForecastRunJobPayloadDTO> | undefined;

export function getForecastRunQueue(): Queue<ForecastRunJobPayloadDTO> {
    if (!queue) {
        queue = new Queue<ForecastRunJobPayloadDTO>(QUEUES.FORECAST_RUN, {
            connection: bullConnection,
        });
    }
    return queue;
}

export async function releaseGlobalLock(token: string): Promise<boolean> {
    const result = (await redisClient.eval(
        `
        if redis.call("get", KEYS[1]) == ARGV[1] then
            return redis.call("del", KEYS[1])
        end
        return 0
        `,
        1,
        GLOBAL_FORECAST_RUN_LOCK_KEY,
        token,
    )) as number;
    return result === 1;
}

export async function enqueueForecastRun(
    payload: ForecastRunJobPayloadDTO,
): Promise<string> {
    const jobId = payload.request.fg_slug
        ? randomUUID()
        : GLOBAL_FORECAST_RUN_JOB_ID;
    await getForecastRunQueue().add("forecast-run", payload, {
        jobId,
        attempts: 3,
        backoff: { type: "exponential", delay: 5000 },
        removeOnComplete: { age: 3600, count: 100 },
        removeOnFail: { age: 3600, count: 100 },
    });
    return jobId;
}
