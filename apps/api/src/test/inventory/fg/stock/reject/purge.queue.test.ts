import { afterAll, describe, expect, test } from "bun:test";
import {
    bootstrapStockAttachmentPurge,
    getStockAttachmentPurgeQueue,
    STOCK_ATTACHMENT_PURGE_JOB_ID,
} from "../../../../../modules/application/inventory/fg/stock/reject/purge/purge.queue.js";

afterAll(async () => {
    const queue = getStockAttachmentPurgeQueue();
    await queue.obliterate({ force: true });
    await queue.close();
});

describe("stock attachment purge schedule (#136)", () => {
    test("registers one daily repeatable job with retry options (J05, J09)", async () => {
        await bootstrapStockAttachmentPurge();
        await bootstrapStockAttachmentPurge();
        const queue = getStockAttachmentPurgeQueue();

        const repeatables = await queue.getRepeatableJobs();
        const [next] = await queue.getDelayed();

        expect(repeatables).toHaveLength(1);
        expect(repeatables[0]).toMatchObject({ pattern: "30 2 * * *", tz: "Asia/Jakarta" });
        expect(next?.opts.repeat?.jobId ?? next?.repeatJobKey ?? "").toContain(STOCK_ATTACHMENT_PURGE_JOB_ID);
        expect(next?.opts.attempts).toBe(3);
        expect(next?.opts.backoff).toEqual({ type: "exponential", delay: 60_000 });
    });
});
