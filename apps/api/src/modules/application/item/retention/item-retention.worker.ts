import { randomUUID } from "node:crypto";
import { Worker, type Job } from "bullmq";
import { z } from "zod";
import { bullConnection, QUEUES } from "../../../../config/queue.js";
import { logger } from "../../../../lib/logger.js";
import { logActivityFor } from "../../../../lib/activity-logger.js";
import { ITEM_RETENTION_BATCH, archiveTrashedItems, purgeItemArchive } from "./item-retention.service.js";
import { acquireItemRetentionLock, releaseItemRetentionLock } from "./item-retention.queue.js";
// The daily run also purges the temporary markers of recipe imports (F-c). The job is the one daily cleanup run of the BE.
import { purgeImportMarkers } from "../../production/recipe/import/import-marker.service.js";

// The repeatable job carries no data; reject anything else before work starts (J06).
const ItemRetentionPayloadSchema = z.strictObject({});
const MAX_BATCHES_PER_RUN = 200;

export type ItemRetentionResult = { archived: number; purged: number; markers_purged: number; skipped: boolean };

type RetentionJob = Pick<Job, "id" | "data">;

async function drain(step: (now: Date) => Promise<number>, now: Date): Promise<number> {
    let total = 0;
    for (let batch = 0; batch < MAX_BATCHES_PER_RUN; batch += 1) {
        const count = await step(now);
        total += count;
        if (count < ITEM_RETENTION_BATCH) break;
    }
    return total;
}

export async function processItemRetentionJob(job: RetentionJob, now: Date = new Date()): Promise<ItemRetentionResult> {
    ItemRetentionPayloadSchema.parse(job.data);
    const token = `${job.id ?? "item-retention"}:${randomUUID()}`;
    if (!(await acquireItemRetentionLock(token))) return { archived: 0, purged: 0, markers_purged: 0, skipped: true };
    try {
        const startedAt = Date.now();
        // The batches are awaited one after the other: one transaction per batch, never in parallel (D09).
        const archived = await drain((at) => archiveTrashedItems(at), now);
        const purged = await drain((at) => purgeItemArchive(at), now);
        const markersPurged = await purgeImportMarkers(now);
        logger.info("Item retention run", { archived, purged, markersPurged, durationMs: Date.now() - startedAt });
        if (archived + purged > 0) {
            await logActivityFor("system@system.local", "CLEAN", `Retensi item: ${archived} diarsipkan, ${purged} dihapus permanen`);
        }
        return { archived, purged, markers_purged: markersPurged, skipped: false };
    } finally {
        await releaseItemRetentionLock(token);
    }
}

export const createItemRetentionWorker = (): Worker =>
    new Worker(QUEUES.ITEM_RETENTION, (job) => processItemRetentionJob(job), {
        connection: bullConnection,
        concurrency: 1,
        lockDuration: 600_000,
    });
