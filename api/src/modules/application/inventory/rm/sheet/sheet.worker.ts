import { Worker } from "bullmq";
import type { Job } from "bullmq";
import { prisma } from "../../../../../config/prisma.js";
import { bullConnection, QUEUES } from "../../../../../config/queue.js";
import { logger } from "../../../../../lib/logger.js";
import { handle, processResyncAll } from "./sheet.service.js";
import { RMSheetSyncJobSchema } from "./sheet.schema.js";
import type { RMSheetSyncJobDTO } from "./sheet.schema.js";

export async function handleWorkerFailed(
    job: Job<RMSheetSyncJobDTO> | undefined,
    err: Error,
): Promise<void> {
    if (!job) return;
    if (job.data.action === "resync_all") return;
    const maxAttempts = job.opts.attempts ?? 3;
    if (job.attemptsMade < maxAttempts) return;
    await prisma.rawMaterialSheetSyncFailure.create({
        data: {
            raw_material_id:   job.data.rawMaterialId,
            action:            job.data.action,
            error_message:     (err.message ?? "Unknown error").slice(0, 4000),
            attempt_count:     job.attemptsMade,
            last_attempted_at: new Date(),
        },
    });
}

export async function handleWorkerCompleted(job: Job<RMSheetSyncJobDTO>): Promise<void> {
    if (job.data.action === "resync_all") return;
    await prisma.rawMaterialSheetSyncFailure.updateMany({
        where: { raw_material_id: job.data.rawMaterialId, resolved_at: null },
        data:  { resolved_at: new Date() },
    });
}

export function createRMSheetSyncWorker(): Worker {
    const worker = new Worker<RMSheetSyncJobDTO>(
        QUEUES.RM_SHEET_SYNC,
        async (job: Job<RMSheetSyncJobDTO>) => {
            const payload = RMSheetSyncJobSchema.parse(job.data);
            if (payload.action === "resync_all") {
                return processResyncAll(job);
            }
            await handle(payload);
        },
        { connection: bullConnection, concurrency: 1 },
    );

    worker.on("failed", (job, err) => {
        handleWorkerFailed(job, err).catch((e: unknown) =>
            logger.error("RM sheet worker: failed to record failure", { error: (e as Error).message }),
        );
    });
    worker.on("completed", (job) => {
        handleWorkerCompleted(job).catch((e: unknown) =>
            logger.error("RM sheet worker: failed to resolve failure", { error: (e as Error).message }),
        );
    });

    return worker;
}
