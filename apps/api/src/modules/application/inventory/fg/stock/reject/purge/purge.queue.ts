import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../../../config/queue.js";
import { redisClient } from "../../../../../../../config/redis.js";

export const STOCK_ATTACHMENT_PURGE_JOB_ID = "stock-attachment-purge-cron";
export const STOCK_ATTACHMENT_PURGE_LOCK_KEY = "stock-attachment:purge:lock";
export const STOCK_ATTACHMENT_PURGE_LOCK_TTL_SECONDS = 900;

export type StockAttachmentPurgeJobData = Record<string, never>;

let queue: Queue<StockAttachmentPurgeJobData> | undefined;

// Lazy: importing app.ts must not open a BullMQ socket.
export function getStockAttachmentPurgeQueue(): Queue<StockAttachmentPurgeJobData> {
    if (!queue) queue = new Queue<StockAttachmentPurgeJobData>(QUEUES.STOCK_ATTACHMENT_PURGE, { connection: bullConnection });
    return queue;
}

/** Daily at 02:30 WIB. A fixed job id keeps one schedule across worker restarts (J09). */
export async function bootstrapStockAttachmentPurge(): Promise<void> {
    await getStockAttachmentPurgeQueue().add("purge", {}, {
        repeat: { pattern: "30 2 * * *", tz: "Asia/Jakarta" },
        jobId: STOCK_ATTACHMENT_PURGE_JOB_ID,
        attempts: 3,
        backoff: { type: "exponential", delay: 60_000 },
        removeOnComplete: { age: 7 * 24 * 3600, count: 30 },
        removeOnFail: { age: 30 * 24 * 3600, count: 100 },
    });
}

export async function acquirePurgeLock(token: string): Promise<boolean> {
    const result = await redisClient.set(STOCK_ATTACHMENT_PURGE_LOCK_KEY, token, "EX", STOCK_ATTACHMENT_PURGE_LOCK_TTL_SECONDS, "NX");
    return result === "OK";
}

export async function releasePurgeLock(token: string): Promise<void> {
    await redisClient.eval(
        `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) end return 0`,
        1,
        STOCK_ATTACHMENT_PURGE_LOCK_KEY,
        token,
    );
}
