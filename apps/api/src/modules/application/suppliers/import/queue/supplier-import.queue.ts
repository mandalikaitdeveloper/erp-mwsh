import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../config/queue.js";
import type { SupplierImportJobPayload, ImportMode } from "../import.schema.js";

export const supplierImportQueue = new Queue<SupplierImportJobPayload>(QUEUES.SUPPLIER_IMPORT, {
    connection: bullConnection,
});

export const enqueueSupplierImport = async (
    importId: string,
    mode: ImportMode,
    actorEmail: string,
): Promise<void> => {
    await supplierImportQueue.add(
        "supplier-import",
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
