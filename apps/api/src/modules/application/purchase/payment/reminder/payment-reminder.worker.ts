import { randomUUID } from "node:crypto";
import { Worker, type Job } from "bullmq";
import { z } from "zod";
import { bullConnection, QUEUES } from "../../../../../config/queue.js";
import { acquirePurchasePaymentReminderLock, releasePurchasePaymentReminderLock } from "./payment-reminder.queue.js";
import { runPaymentReminders, type PaymentReminderRunResult } from "./payment-reminder.service.js";

// The repeatable job carries no data; reject anything else before work starts (J04, J06).
const PurchasePaymentReminderPayloadSchema = z.strictObject({});

export type PurchasePaymentReminderJobResult = PaymentReminderRunResult & { skipped: boolean };

type ReminderJob = Pick<Job, "id" | "data">;

/**
 * One daily run. A second run that does not get the Redis lock returns `skipped` and writes nothing. The unique keys of the
 * reminder and of the bell row still hold when the lock expires during a long run (BR13). `run` is a test seam.
 */
export async function processPurchasePaymentReminderJob(
    job: ReminderJob,
    now: Date = new Date(),
    run: (now: Date) => Promise<PaymentReminderRunResult> = runPaymentReminders,
): Promise<PurchasePaymentReminderJobResult> {
    PurchasePaymentReminderPayloadSchema.parse(job.data);
    const token = `${job.id ?? "purchase-payment-reminder"}:${randomUUID()}`;
    if (!(await acquirePurchasePaymentReminderLock(token))) return { candidates: 0, events: 0, notifications: 0, skipped: true };
    try {
        return { ...(await run(now)), skipped: false };
    } finally {
        await releasePurchasePaymentReminderLock(token);
    }
}

export const createPurchasePaymentReminderWorker = (): Worker =>
    new Worker(QUEUES.PURCHASE_PAYMENT_REMINDER, (job) => processPurchasePaymentReminderJob(job), {
        connection: bullConnection,
        concurrency: 1,
        lockDuration: 600_000,
    });
