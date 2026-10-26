import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { redisClient } from "../../../../../config/redis.js";
import * as purgeService from "../../../../../modules/application/inventory/fg/stock/reject/purge/purge.service.js";
import { STOCK_ATTACHMENT_PURGE_LOCK_KEY } from "../../../../../modules/application/inventory/fg/stock/reject/purge/purge.queue.js";
import { processStockAttachmentPurgeJob } from "../../../../../modules/application/inventory/fg/stock/reject/purge/purge.worker.js";

// #136: the processor parses the payload, calls the service once, and fails the job on a partial failure (J05, J06).
import type { StockAttachmentPurgeJobData } from "../../../../../modules/application/inventory/fg/stock/reject/purge/purge.queue.js";

const job = (data: StockAttachmentPurgeJobData = {}) => ({ id: "purge-job-1", data });

afterEach(async () => {
    await redisClient.del(STOCK_ATTACHMENT_PURGE_LOCK_KEY);
});

describe("processStockAttachmentPurgeJob (#136)", () => {
    test("runs the purge once with the configured retention and releases the lock", async () => {
        const spy = spyOn(purgeService, "purgeTombstonedAttachments").mockResolvedValue({ purged: 3, failed: 0 });
        try {
            const result = await processStockAttachmentPurgeJob(job());

            expect(result).toEqual({ purged: 3, failed: 0, skipped: false });
            expect(spy.mock.calls).toEqual([[{ olderThanDays: 30, limit: 200 }]]);
            expect(await redisClient.get(STOCK_ATTACHMENT_PURGE_LOCK_KEY)).toBeNull();
        } finally {
            spy.mockRestore();
        }
    });

    test("throws after the lock release when an object failed, so BullMQ retries the job", async () => {
        const spy = spyOn(purgeService, "purgeTombstonedAttachments").mockResolvedValue({ purged: 1, failed: 2 });
        try {
            await expect(processStockAttachmentPurgeJob(job())).rejects.toThrow(/2/);
            expect(await redisClient.get(STOCK_ATTACHMENT_PURGE_LOCK_KEY)).toBeNull();
        } finally {
            spy.mockRestore();
        }
    });

    test("skips the run while another run holds the lock", async () => {
        await redisClient.set(STOCK_ATTACHMENT_PURGE_LOCK_KEY, "other-run", "EX", 60, "NX");
        const spy = spyOn(purgeService, "purgeTombstonedAttachments").mockResolvedValue({ purged: 0, failed: 0 });
        try {
            const result = await processStockAttachmentPurgeJob(job());

            expect(result).toEqual({ purged: 0, failed: 0, skipped: true });
            expect(spy).not.toHaveBeenCalled();
            expect(await redisClient.get(STOCK_ATTACHMENT_PURGE_LOCK_KEY)).toBe("other-run");
        } finally {
            spy.mockRestore();
        }
    });

    test("rejects a malformed payload before any purge", async () => {
        const spy = spyOn(purgeService, "purgeTombstonedAttachments").mockResolvedValue({ purged: 0, failed: 0 });
        try {
            // reason: a malformed payload cannot be typed as the job data it must be rejected as.
            const malformed = { olderThanDays: 1 } as unknown as StockAttachmentPurgeJobData;
            await expect(processStockAttachmentPurgeJob(job(malformed))).rejects.toThrow();
            expect(spy).not.toHaveBeenCalled();
        } finally {
            spy.mockRestore();
        }
    });
});
