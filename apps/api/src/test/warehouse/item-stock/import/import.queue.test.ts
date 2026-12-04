import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { QUEUES } from "../../../../config/queue.js";
import { ItemStockImportJobPayloadSchema } from "../../../../modules/application/warehouse/item-stock/import/import.schema.js";
import {
    enqueueItemStockImport,
    getItemStockImportQueue,
} from "../../../../modules/application/warehouse/item-stock/import/queue/item-stock-import.queue.js";
import { newImportId } from "./import.fixture.js";

// Item stock import queue (J01, J03, J04, J05, J07; docs/modules/warehouse/item-stock/flow.md → Import → Queue).

const payload = (importId = newImportId()) => ({ import_id: importId, type: "FG" as const, actor_email: "item-stock-import@test.local" });

describe("item stock import queue", () => {
    beforeEach(() => getItemStockImportQueue().obliterate({ force: true }));
    afterAll(() => getItemStockImportQueue().obliterate({ force: true }));

    test("J07: the queue name is registered in QUEUES and the getter builds one queue", () => {
        expect(QUEUES.ITEM_STOCK_IMPORT).toEndWith("item-stock-import");
        expect(getItemStockImportQueue().name).toBe(QUEUES.ITEM_STOCK_IMPORT);
        expect(getItemStockImportQueue()).toBe(getItemStockImportQueue());
    });

    test("J03, J05: the job has the import id, 3 attempts, exponential 5 s backoff, and one hour of retention", async () => {
        const data = payload();

        await enqueueItemStockImport(data);
        const job = await getItemStockImportQueue().getJob(data.import_id);

        expect(job?.id).toBe(data.import_id);
        expect(job?.name).toBe("item-stock-import");
        expect(job?.data).toEqual(data);
        expect(job?.opts.attempts).toBe(3);
        expect(job?.opts.backoff).toEqual({ type: "exponential", delay: 5_000 });
        expect(job?.opts.removeOnComplete).toEqual({ age: 3_600 });
        expect(job?.opts.removeOnFail).toEqual({ age: 3_600 });
    });

    test("J03: a second add of one import id keeps one job", async () => {
        const data = payload();

        await enqueueItemStockImport(data);
        await enqueueItemStockImport(data);

        expect(await getItemStockImportQueue().getJobs()).toHaveLength(1);
    });

    test("J04: the payload holds the import id, the type, and the actor email only", () => {
        const data = payload();

        expect(ItemStockImportJobPayloadSchema.parse(data)).toEqual(data);
        expect(ItemStockImportJobPayloadSchema.safeParse({ ...data, rows: [] }).success).toBe(false);
        expect(ItemStockImportJobPayloadSchema.safeParse({ ...data, import_id: "not-a-uuid" }).success).toBe(false);
        expect(ItemStockImportJobPayloadSchema.safeParse({ ...data, type: "XX" }).success).toBe(false);
        expect(ItemStockImportJobPayloadSchema.safeParse({ ...data, actor_email: "" }).success).toBe(false);
        expect(ItemStockImportJobPayloadSchema.safeParse({ import_id: data.import_id, type: "FG" }).success).toBe(false);
    });
});
