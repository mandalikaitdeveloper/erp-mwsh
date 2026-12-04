import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../../../config/queue.js";
import { redisClient } from "../../../../config/redis.js";

export const ITEM_RETENTION_JOB_ID = "item-retention-cron";
export const ITEM_RETENTION_LOCK_KEY = "item-retention";
export const ITEM_RETENTION_LOCK_TTL_SECONDS = 1_800;

const RELEASE_LOCK = "if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('del',KEYS[1]) else return 0 end";

let queue: Queue | undefined;

// Lazy: importing app.ts must not open a BullMQ socket (J01).
export const getItemRetentionQueue = (): Queue => {
    if (!queue) queue = new Queue(QUEUES.ITEM_RETENTION, { connection: bullConnection });
    return queue;
};

/** Daily at 02:45 WIB. A fixed job id keeps one schedule across worker restarts (J03, J09). */
export async function bootstrapItemRetention(): Promise<void> {
    await getItemRetentionQueue().add("item-retention", {}, {
        repeat: { pattern: "45 2 * * *", tz: "Asia/Jakarta" },
        jobId: ITEM_RETENTION_JOB_ID,
        attempts: 3,
        backoff: { type: "exponential", delay: 60_000 },
        removeOnComplete: { age: 7 * 24 * 3600, count: 30 },
        removeOnFail: { age: 30 * 24 * 3600, count: 100 },
    });
}

export const acquireItemRetentionLock = async (token: string): Promise<boolean> =>
    (await redisClient.set(ITEM_RETENTION_LOCK_KEY, token, "EX", ITEM_RETENTION_LOCK_TTL_SECONDS, "NX")) === "OK";

export const releaseItemRetentionLock = async (token: string): Promise<void> => {
    await redisClient.eval(RELEASE_LOCK, 1, ITEM_RETENTION_LOCK_KEY, token);
};
