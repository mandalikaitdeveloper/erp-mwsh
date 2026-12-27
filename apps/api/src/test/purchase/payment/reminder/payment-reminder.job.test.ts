import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { QUEUES } from "../../../../config/queue.js";
import { redisClient } from "../../../../config/redis.js";
import {
    bootstrapPurchasePaymentReminder,
    getPurchasePaymentReminderQueue,
    PURCHASE_PAYMENT_REMINDER_JOB_ID,
    PURCHASE_PAYMENT_REMINDER_LOCK_KEY,
} from "../../../../modules/application/purchase/payment/reminder/payment-reminder.queue.js";
import {
    createPurchasePaymentReminderWorker,
    processPurchasePaymentReminderJob,
} from "../../../../modules/application/purchase/payment/reminder/payment-reminder.worker.js";

// purchase-payment T21 (BR12; J01, J03, J04, J06, J07, J09): the queue, the schedule, the payload, the Redis lock, and the
// worker settings of the daily reminder job. The service itself is tested in payment-reminder.service.test.ts.
const fakeJob = { id: "repeat:purchase-payment-reminder-cron:1", data: {} };
const NOW = new Date("2027-01-12T01:00:00.000Z");
const result = { candidates: 0, events: 0, notifications: 0 };

beforeEach(async () => {
    await redisClient.del(PURCHASE_PAYMENT_REMINDER_LOCK_KEY);
});
afterEach(async () => {
    await redisClient.del(PURCHASE_PAYMENT_REMINDER_LOCK_KEY);
});

describe("payment reminder queue (J07, J09)", () => {
    test("names the queue with the module prefix and a fixed lock key", () => {
        expect(QUEUES.PURCHASE_PAYMENT_REMINDER).toEndWith("purchase-payment-reminder");
        expect(PURCHASE_PAYMENT_REMINDER_LOCK_KEY).toBe("purchase-payment-reminder");
        expect(PURCHASE_PAYMENT_REMINDER_JOB_ID).toBe("purchase-payment-reminder-cron");
    });

    test("schedules one repeatable job at 08:00 Asia/Jakarta with the fixed job id, 3 attempts, and a 60 s exponential backoff", async () => {
        const add = spyOn(getPurchasePaymentReminderQueue(), "add").mockResolvedValue({} as never);
        add.mockClear();

        await bootstrapPurchasePaymentReminder();

        expect(add).toHaveBeenCalledTimes(1);
        const [name, data, options] = add.mock.calls[0]!;
        expect(name).toBe("purchase-payment-reminder");
        expect(data).toEqual({});
        expect(options).toMatchObject({
            repeat: { pattern: "0 8 * * *", tz: "Asia/Jakarta" },
            jobId: "purchase-payment-reminder-cron",
            attempts: 3,
            backoff: { type: "exponential", delay: 60_000 },
        });
        add.mockRestore();
    });
});

describe("payment reminder worker (J04, J06)", () => {
    test("runs one concurrent job with a lock duration longer than a run", async () => {
        const worker = createPurchasePaymentReminderWorker();
        try {
            expect(worker.opts.concurrency).toBe(1);
            expect(worker.opts.lockDuration).toBeGreaterThanOrEqual(600_000);
            expect(worker.name).toBe(QUEUES.PURCHASE_PAYMENT_REMINDER);
        } finally {
            await worker.close();
        }
    });

    test("rejects a payload that is not an empty object before any work or lock", async () => {
        let ran = false;
        const run = async () => { ran = true; return result; };

        await expect(processPurchasePaymentReminderJob({ id: "x", data: { po_id: "p1" } }, NOW, run)).rejects.toThrow();
        await expect(processPurchasePaymentReminderJob({ id: "x", data: null }, NOW, run)).rejects.toThrow();

        expect(ran).toBe(false);
        expect(await redisClient.get(PURCHASE_PAYMENT_REMINDER_LOCK_KEY)).toBeNull();
    });

    test("runs the service for the given moment, reports the counts, and frees the lock", async () => {
        const seen: Date[] = [];
        const run = async (now: Date) => { seen.push(now); return { candidates: 4, events: 3, notifications: 6 }; };

        const outcome = await processPurchasePaymentReminderJob(fakeJob, NOW, run);

        expect(outcome).toEqual({ candidates: 4, events: 3, notifications: 6, skipped: false });
        expect(seen).toEqual([NOW]);
        expect(await redisClient.get(PURCHASE_PAYMENT_REMINDER_LOCK_KEY)).toBeNull();
    });

    test("holds the lock during the run, with an expiry", async () => {
        let during: { value: string | null; ttl: number } | undefined;
        const run = async () => {
            during = { value: await redisClient.get(PURCHASE_PAYMENT_REMINDER_LOCK_KEY), ttl: await redisClient.ttl(PURCHASE_PAYMENT_REMINDER_LOCK_KEY) };
            return result;
        };

        await processPurchasePaymentReminderJob(fakeJob, NOW, run);

        expect(during?.value).toStartWith(fakeJob.id);
        expect(during?.ttl).toBeGreaterThan(0);
        expect(during?.ttl).toBeLessThanOrEqual(1_800);
    });

    test("a second run while the lock is held does nothing and leaves that lock alone", async () => {
        await redisClient.set(PURCHASE_PAYMENT_REMINDER_LOCK_KEY, "other-run", "EX", 60, "NX");
        let ran = false;
        const run = async () => { ran = true; return result; };

        const outcome = await processPurchasePaymentReminderJob(fakeJob, NOW, run);

        expect(outcome).toEqual({ candidates: 0, events: 0, notifications: 0, skipped: true });
        expect(ran).toBe(false);
        expect(await redisClient.get(PURCHASE_PAYMENT_REMINDER_LOCK_KEY)).toBe("other-run");
    });

    test("frees the lock when the run fails, so the retry can start", async () => {
        const run = async () => { throw new Error("boom"); };

        await expect(processPurchasePaymentReminderJob(fakeJob, NOW, run)).rejects.toThrow("boom");

        expect(await redisClient.get(PURCHASE_PAYMENT_REMINDER_LOCK_KEY)).toBeNull();
    });

    test("compare-and-delete: a run whose lock expired and was taken by another run does not delete the other lock", async () => {
        const run = async () => {
            await redisClient.set(PURCHASE_PAYMENT_REMINDER_LOCK_KEY, "taken-over", "EX", 60);
            return result;
        };

        await processPurchasePaymentReminderJob(fakeJob, NOW, run);

        expect(await redisClient.get(PURCHASE_PAYMENT_REMINDER_LOCK_KEY)).toBe("taken-over");
    });

    test("runs the real service when no run is injected", async () => {
        const outcome = await processPurchasePaymentReminderJob(fakeJob, new Date("2020-01-01T01:00:00.000Z"));

        expect(outcome.skipped).toBe(false);
        expect(outcome).toMatchObject({ candidates: expect.any(Number), events: expect.any(Number), notifications: expect.any(Number) });
    });
});
