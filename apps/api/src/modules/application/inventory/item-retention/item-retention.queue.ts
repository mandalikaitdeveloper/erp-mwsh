import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../../../config/queue.js";
import { redisClient } from "../../../../config/redis.js";

export const ITEM_RETENTION_JOB_ID = "item-retention-cron";
export const ITEM_RETENTION_LOCK_KEY = "item-retention:lock";
export const ITEM_RETENTION_LOCK_TTL_SECONDS = 1800;

export type ItemRetentionJobData = Record<string, never>;

let queue: Queue<ItemRetentionJobData> | undefined;

// Lazy: importing app.ts must not open a BullMQ socket (J01).
export function getItemRetentionQueue(): Queue<ItemRetentionJobData> {
    if (!queue) queue = new Queue<ItemRetentionJobData>(QUEUES.ITEM_RETENTION, { connection: bullConnection });
    return queue;
}

/** Daily at 02:45 WIB (outside working hours). A fixed job id keeps one schedule across worker restarts (J09). */
export async function bootstrapItemRetention(): Promise<void> {
    await getItemRetentionQueue().add("retention", {}, {
        repeat: { pattern: "45 2 * * *", tz: "Asia/Jakarta" },
        jobId: ITEM_RETENTION_JOB_ID,
        attempts: 3,
        backoff: { type: "exponential", delay: 60_000 },
        removeOnComplete: { age: 7 * 24 * 3600, count: 30 },
        removeOnFail: { age: 30 * 24 * 3600, count: 100 },
    });
}

/** One run at a time across worker processes: SET NX with a TTL (flow.md "Jobs": Redis `SET NX` per run). */
export async function acquireItemRetentionLock(token: string): Promise<boolean> {
    const result = await redisClient.set(ITEM_RETENTION_LOCK_KEY, token, "EX", ITEM_RETENTION_LOCK_TTL_SECONDS, "NX");
    return result === "OK";
}

/** Compare-and-delete: only the owner token releases the lock. */
export async function releaseItemRetentionLock(token: string): Promise<void> {
    await redisClient.eval(
        `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) end return 0`,
        1,
        ITEM_RETENTION_LOCK_KEY,
        token,
    );
}
