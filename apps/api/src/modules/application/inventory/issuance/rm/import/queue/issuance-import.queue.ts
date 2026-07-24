import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../../../config/queue.js";
import type { RMIssuanceImportJobPayload } from "../import.schema.js";

export const rmIssuanceImportQueue = new Queue<RMIssuanceImportJobPayload>(
    QUEUES.RM_ISSUANCE_IMPORT,
    { connection: bullConnection },
);

export const enqueueRMIssuanceImport = async (payload: RMIssuanceImportJobPayload): Promise<void> => {
    await rmIssuanceImportQueue.add("rm-issuance-import", payload, {
        jobId: payload.import_id,
        attempts: 3,
        backoff: { type: "exponential", delay: 5000 },
        removeOnComplete: { age: 3600, count: 100 },
        removeOnFail: false,
    });
};
