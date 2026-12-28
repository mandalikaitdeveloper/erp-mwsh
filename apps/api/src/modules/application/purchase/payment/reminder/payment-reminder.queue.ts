import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../config/queue.js";
import { redisClient } from "../../../../../config/redis.js";

export const PURCHASE_PAYMENT_REMINDER_JOB_ID = "purchase-payment-reminder-cron";
export const PURCHASE_PAYMENT_REMINDER_LOCK_KEY = "purchase-payment-reminder";
export const PURCHASE_PAYMENT_REMINDER_LOCK_TTL_SECONDS = 1_800;

const RELEASE_LOCK = "if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('del',KEYS[1]) else return 0 end";

let queue: Queue | undefined;

// Lazy: importing app.ts must not open a BullMQ socket (J01).
export const getPurchasePaymentReminderQueue = (): Queue => {
    if (!queue) queue = new Queue(QUEUES.PURCHASE_PAYMENT_REMINDER, { connection: bullConnection });
    return queue;
};

/** Daily at 08:00 WIB, weekends included (A2). A fixed job id keeps one schedule across worker restarts (J03, J09). */
export async function bootstrapPurchasePaymentReminder(): Promise<void> {
    await getPurchasePaymentReminderQueue().add("purchase-payment-reminder", {}, {
        repeat: { pattern: "0 8 * * *", tz: "Asia/Jakarta" },
        jobId: PURCHASE_PAYMENT_REMINDER_JOB_ID,
        attempts: 3,
        backoff: { type: "exponential", delay: 60_000 },
        removeOnComplete: { age: 7 * 24 * 3600, count: 30 },
        removeOnFail: { age: 30 * 24 * 3600, count: 100 },
    });
}

export const acquirePurchasePaymentReminderLock = async (token: string): Promise<boolean> =>
    (await redisClient.set(PURCHASE_PAYMENT_REMINDER_LOCK_KEY, token, "EX", PURCHASE_PAYMENT_REMINDER_LOCK_TTL_SECONDS, "NX")) === "OK";

/** Compare-and-delete: a run whose lock expired never deletes the lock of the next run. */
export const releasePurchasePaymentReminderLock = async (token: string): Promise<void> => {
    await redisClient.eval(RELEASE_LOCK, 1, PURCHASE_PAYMENT_REMINDER_LOCK_KEY, token);
};
