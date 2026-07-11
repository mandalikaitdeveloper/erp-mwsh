import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../../config/queue.js";
import type { SupplierImportJobPayload, ImportMode } from "../import.schema.js";

export const supplierFragranceImportQueue = new Queue<SupplierImportJobPayload>(
    QUEUES.SUPPLIER_FRAGRANCE_IMPORT,
    { connection: bullConnection },
);

export const enqueueSupplierFragranceImport = async (
    importId: string,
    mode: ImportMode,
    actorEmail: string,
): Promise<void> => {
    await supplierFragranceImportQueue.add(
        "supplier-fragrance-import",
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
