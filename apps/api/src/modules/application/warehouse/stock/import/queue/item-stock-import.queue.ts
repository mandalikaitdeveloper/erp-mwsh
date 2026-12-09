import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../../config/queue.js";
import type { ItemStockImportJobPayloadDTO } from "../import.schema.js";

// The queue of the item stock import "Saldo Awal" (docs/modules/warehouse/item-stock/flow.md → Import (S7d) → Queue).
// The API only adds jobs. The worker file of T10 and T11 reads them in the worker process (J01).

export const ITEM_STOCK_IMPORT_JOB_NAME = "item-stock-import";
// The job and the status end together: a failed job kept longer than the status would block the same import id
// after the status expired, when the preview is gone (flow.md → Queue; the one deviation from J05).
const KEEP_SECONDS = 3_600;

let _queue: Queue<ItemStockImportJobPayloadDTO> | undefined;

// Lazy: building a Queue opens a Redis connection, so `import app` in a test opens no BullMQ socket (J01).
export function getItemStockImportQueue(): Queue<ItemStockImportJobPayloadDTO> {
    if (!_queue) _queue = new Queue<ItemStockImportJobPayloadDTO>(QUEUES.ITEM_STOCK_IMPORT, { connection: bullConnection });
    return _queue;
}

/** Adds the job of one import. `jobId` is the import id, so BullMQ keeps one job however often the execute repeats (J03). */
export const enqueueItemStockImport = async (payload: ItemStockImportJobPayloadDTO): Promise<void> => {
    await getItemStockImportQueue().add(ITEM_STOCK_IMPORT_JOB_NAME, payload, {
        jobId: payload.import_id,
        attempts: 3,
        backoff: { type: "exponential", delay: 5_000 },
        removeOnComplete: { age: KEEP_SECONDS },
        removeOnFail: { age: KEEP_SECONDS },
    });
};
