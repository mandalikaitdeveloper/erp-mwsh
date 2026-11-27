import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../../config/queue.js";
import type { ItemIssuanceImportJobPayload } from "../import.schema.js";

export const itemIssuanceImportQueue = new Queue<ItemIssuanceImportJobPayload>(QUEUES.ITEM_ISSUANCE_IMPORT, {
    connection: bullConnection,
});

// J03: `jobId` = `import_id`, so BullMQ keeps one job per import. The job and the status stay one hour.
export const enqueueItemIssuanceImport = async (payload: ItemIssuanceImportJobPayload): Promise<void> => {
    await itemIssuanceImportQueue.add("item-issuance-import", payload, {
        jobId: payload.import_id,
        attempts: 3,
        backoff: { type: "exponential", delay: 5_000 },
        removeOnComplete: { age: 3_600 },
        removeOnFail: { age: 3_600 },
    });
};
