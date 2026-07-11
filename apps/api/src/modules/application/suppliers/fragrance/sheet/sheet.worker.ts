import { Worker } from "bullmq";
import type { Job } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../config/queue.js";
import { handle, processResyncAll, recordFailure, resolveFailures } from "./sheet.service.js";
import { SupplierFragranceSheetSyncJobSchema } from "./sheet.schema.js";
import type { SupplierFragranceSheetSyncJobDTO } from "./sheet.schema.js";

export async function handleWorkerFailed(
    job: Job<SupplierFragranceSheetSyncJobDTO> | undefined,
    err: Error,
): Promise<void> {
    if (!job) return;
    if (job.data.action === "resync_all") return;
    const maxAttempts = job.opts.attempts ?? 3;
    if (job.attemptsMade < maxAttempts) return;
    await recordFailure(job.data, err.message ?? "Unknown error", job.attemptsMade);
}

export async function handleWorkerCompleted(job: Job<SupplierFragranceSheetSyncJobDTO>): Promise<void> {
    if (job.data.action === "resync_all") return;
    await resolveFailures(job.data.supplierId);
}

export function createSupplierFragranceSheetSyncWorker(): Worker {
    const worker = new Worker<SupplierFragranceSheetSyncJobDTO>(
        QUEUES.SUPPLIER_FRAGRANCE_SHEET_SYNC,
        async (job: Job<SupplierFragranceSheetSyncJobDTO>) => {
            const payload = SupplierFragranceSheetSyncJobSchema.parse(job.data);
            if (payload.action === "resync_all") {
                return await processResyncAll(job);
            }
            await handle(payload);
        },
        { connection: bullConnection, concurrency: 1 },
    );

    worker.on("failed", (job, err) => { void handleWorkerFailed(job, err); });
    worker.on("completed", (job) => { void handleWorkerCompleted(job); });

    return worker;
}
