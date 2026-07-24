import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../../../config/queue.js";
import type { FGIssuanceImportJobPayload } from "../import.schema.js";

export const fgIssuanceImportQueue = new Queue<FGIssuanceImportJobPayload>(
    QUEUES.FG_ISSUANCE_IMPORT,
    { connection: bullConnection },
);

export const enqueueFGIssuanceImport = async (payload: FGIssuanceImportJobPayload): Promise<void> => {
    await fgIssuanceImportQueue.add("fg-issuance-import", payload, {
        jobId: payload.import_id,
        attempts: 3,
        backoff: { type: "exponential", delay: 5000 },
        removeOnComplete: { age: 3600, count: 100 },
        removeOnFail: false,
    });
};
