import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../../config/queue.js";
import type { FGImportJobPayload } from "../import.schema.js";

export const fgImportQueue = new Queue<FGImportJobPayload>(QUEUES.FG_IMPORT, {
    connection: bullConnection,
});

export const enqueueFGImport = async (
    importId: string,
    mode: "skip" | "update",
    actorEmail: string,
): Promise<void> => {
    await fgImportQueue.add(
        "fg-import",
        { import_id: importId, mode, actorEmail },
        {
            jobId:           importId,
            attempts:        3,
            backoff:         { type: "exponential", delay: 5000 },
            removeOnComplete: { age: 3600, count: 100 },
            removeOnFail:    false,
        },
    );
};
