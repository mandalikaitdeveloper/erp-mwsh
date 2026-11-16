import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../../config/queue.js";
import type { FGImportWorkerPayload } from "../import.schema.js";
import type { ImportActorKey } from "../../../shared/item-import.shared.js";

export const fgImportQueue = new Queue<FGImportWorkerPayload>(QUEUES.FG_IMPORT, {
    connection: bullConnection,
});

export const enqueueFGImport = async (
    importId: string,
    mode: "skip" | "update",
    actorEmail: string,
    actorKeys: readonly ImportActorKey[] = [],
): Promise<void> => {
    await fgImportQueue.add(
        "fg-import",
        // The worker parses actor_keys against ITEM_IMPORT_ACTOR_KEYS again (J06).
        { import_id: importId, mode, actorEmail, actor_keys: [...actorKeys] },
        {
            jobId:           importId,
            attempts:        3,
            backoff:         { type: "exponential", delay: 5000 },
            removeOnComplete: { age: 3600, count: 100 },
            removeOnFail:    false,
        },
    );
};
