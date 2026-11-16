import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../../config/queue.js";
import type { RMImportWorkerPayload, ImportMode } from "../import.schema.js";
import type { ImportActorKey } from "../../../shared/item-import.shared.js";

export const rmImportQueue = new Queue<RMImportWorkerPayload>(QUEUES.RM_IMPORT, {
    connection: bullConnection,
});

export const enqueueRMImport = async (
    importId: string,
    mode: ImportMode,
    actorEmail: string,
    canReadFragrance = true,
    actorKeys: readonly ImportActorKey[] = [],
): Promise<void> => {
    await rmImportQueue.add(
        "rm-import",
        // The worker parses actor_keys against ITEM_IMPORT_ACTOR_KEYS again (J06).
        { import_id: importId, mode, actorEmail, can_read_fragrance: canReadFragrance, actor_keys: [...actorKeys] },
        {
            jobId:            importId,
            attempts:         3,
            backoff:          { type: "exponential", delay: 5000 },
            removeOnComplete: { age: 3600, count: 100 },
            removeOnFail:     false,
        },
    );
};
