import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../../config/queue.js";
import type { ItemStockSalesImportJobPayloadDTO } from "../outlet-sales.schema.js";

// The queue of the S7g sales import (docs/modules/warehouse/item-stock/flow.md → S7g → Execute). The API only adds jobs. The worker file
// reads them in the worker process (J01).

export const ITEM_STOCK_SALES_IMPORT_JOB_NAME = "item-stock-sales-import";
// The job and the status end together: a failed job kept longer than the status would block the same import id after the status
// expired, when the preview is gone (as the S7d queue).
const KEEP_SECONDS = 3_600;

let _queue: Queue<ItemStockSalesImportJobPayloadDTO> | undefined;

// Lazy: building a Queue opens a Redis connection, so `import app` in a test opens no BullMQ socket (J01).
export function getItemStockSalesImportQueue(): Queue<ItemStockSalesImportJobPayloadDTO> {
    if (!_queue) _queue = new Queue<ItemStockSalesImportJobPayloadDTO>(QUEUES.ITEM_STOCK_SALES_IMPORT, { connection: bullConnection });
    return _queue;
}

/** Adds the job of one import. `jobId` is the import id, so BullMQ keeps one job however often the execute repeats (J03). */
export const enqueueItemStockSalesImport = async (payload: ItemStockSalesImportJobPayloadDTO): Promise<void> => {
    await getItemStockSalesImportQueue().add(ITEM_STOCK_SALES_IMPORT_JOB_NAME, payload, {
        jobId: payload.import_id,
        attempts: 3,
        backoff: { type: "exponential", delay: 5_000 },
        removeOnComplete: { age: KEEP_SECONDS },
        removeOnFail: { age: KEEP_SECONDS },
    });
};
