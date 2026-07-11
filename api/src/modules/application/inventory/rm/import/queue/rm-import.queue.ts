import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../../config/queue.js";
import type { RMImportJobPayload, ImportMode } from "../import.schema.js";

export const rmImportQueue = new Queue<RMImportJobPayload>(QUEUES.RM_IMPORT, {
    connection: bullConnection,
});

export const enqueueRMImport = async (
    importId: string,
    mode: ImportMode,
    actorEmail: string,
): Promise<void> => {
    await rmImportQueue.add(
        "rm-import",
        { import_id: importId, mode, actorEmail },
        {
            jobId:            importId,
            attempts:         3,
            backoff:          { type: "exponential", delay: 5000 },
            removeOnComplete: { age: 3600, count: 100 },
            removeOnFail:     false,
        },
    );
};
