import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../config/queue.js";
import type { ItemImportJobPayload } from "../import.schema.js";

export const itemImportQueue = new Queue<ItemImportJobPayload>(QUEUES.ITEM_IMPORT, {
    connection: bullConnection,
});

// J03: `jobId` = `import_id`, so BullMQ keeps one job per import. The job and the status stay one hour.
export const enqueueItemImport = async (payload: ItemImportJobPayload): Promise<void> => {
    await itemImportQueue.add("item-import", payload, {
        jobId: payload.import_id,
        attempts: 3,
        backoff: { type: "exponential", delay: 5_000 },
        removeOnComplete: { age: 3_600 },
        removeOnFail: { age: 3_600 },
    });
};
