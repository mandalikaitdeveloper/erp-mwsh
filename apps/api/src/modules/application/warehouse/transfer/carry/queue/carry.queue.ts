import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../../config/queue.js";
import { redisClient } from "../../../../../../config/redis.js";

export const TRANSFER_CARRY_JOB_ID = "warehouse-transfer-month-carry-cron";
export const TRANSFER_CARRY_LOCK_KEY = "warehouse-transfer:month-carry:lock";
export const TRANSFER_CARRY_LOCK_TTL_SECONDS = 900;

export type TransferCarryJobData = Record<string, never>;

let queue: Queue<TransferCarryJobData> | undefined;

// Lazy: importing app.ts must not open a BullMQ socket.
export function getTransferCarryQueue(): Queue<TransferCarryJobData> {
    if (!queue) queue = new Queue<TransferCarryJobData>(QUEUES.WAREHOUSE_TRANSFER_CARRY, { connection: bullConnection });
    return queue;
}

/** Daily at 00:05 WIB. A fixed job id keeps one schedule across worker restarts; the daily run repeats a missed one (J09). */
export async function bootstrapTransferCarry(): Promise<void> {
    await getTransferCarryQueue().add("carry", {}, {
        repeat: { pattern: "5 0 * * *", tz: "Asia/Jakarta" },
        jobId: TRANSFER_CARRY_JOB_ID,
        attempts: 3,
        backoff: { type: "exponential", delay: 60_000 },
        removeOnComplete: { age: 7 * 24 * 3600, count: 30 },
        removeOnFail: { age: 30 * 24 * 3600, count: 100 },
    });
}

export async function acquireTransferCarryLock(token: string): Promise<boolean> {
    const result = await redisClient.set(TRANSFER_CARRY_LOCK_KEY, token, "EX", TRANSFER_CARRY_LOCK_TTL_SECONDS, "NX");
    return result === "OK";
}

export async function releaseTransferCarryLock(token: string): Promise<void> {
    await redisClient.eval(
        `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) end return 0`,
        1,
        TRANSFER_CARRY_LOCK_KEY,
        token,
    );
}

/**
 * Extends the TTL of the lock while this run still owns it (compare the token, then extend; the same Lua pattern as the
 * release). Returns false when another token holds the lock or the lock is gone, so the run must stop (be security F7).
 */
export async function renewTransferCarryLock(token: string): Promise<boolean> {
    const renewed = await redisClient.eval(
        `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("expire", KEYS[1], ARGV[2]) end return 0`,
        1,
        TRANSFER_CARRY_LOCK_KEY,
        token,
        String(TRANSFER_CARRY_LOCK_TTL_SECONDS),
    );
    return Number(renewed) === 1;
}
