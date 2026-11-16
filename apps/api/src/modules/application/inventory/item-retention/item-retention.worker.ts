import { randomUUID } from "node:crypto";
import { Worker, type Job } from "bullmq";
import { z } from "zod";
import { bullConnection, QUEUES } from "../../../../config/queue.js";
import { logger } from "../../../../lib/logger.js";
import { logActivityFor } from "../../../../lib/activity-logger.js";
import { ITEM_RETENTION_BATCH, archiveTrashedItems, purgeItemArchive } from "./item-retention.service.js";
import { acquireItemRetentionLock, releaseItemRetentionLock, type ItemRetentionJobData } from "./item-retention.queue.js";

// The repeatable job carries no data; reject anything else before work starts (J06).
const ItemRetentionPayloadSchema = z.strictObject({});
const MAX_BATCHES_PER_RUN = 50;

type ItemRetentionJob = Pick<Job<ItemRetentionJobData>, "id" | "name" | "data">;
export type ItemRetentionJobResult = { archived: number; purged: number; skipped: number; locked: boolean };

/** Thin processor (J06): loops over bounded batches of the service functions, logs, and writes one activity entry. */
export async function processItemRetentionJob(
    job: ItemRetentionJob,
    options: { batch?: number } = {},
): Promise<ItemRetentionJobResult> {
    if (job.name !== "retention") throw new Error(`Unknown item retention job: ${job.name}`);
    ItemRetentionPayloadSchema.parse(job.data);
    const batch = options.batch ?? ITEM_RETENTION_BATCH;
    const token = `${job.id ?? "retention"}:${randomUUID()}`;
    if (!(await acquireItemRetentionLock(token))) return { archived: 0, purged: 0, skipped: 0, locked: true };

    const startedAt = Date.now();
    let archived = 0;
    let purged = 0;
    let skipped = 0;
    try {
        const now = new Date();
        for (let index = 0; index < MAX_BATCHES_PER_RUN; index += 1) {
            const run = await archiveTrashedItems(now, batch);
            archived += run.archived;
            skipped += run.skipped;
            // A short batch means no more candidates; a batch without progress would repeat the same skipped items.
            if (run.picked < batch || run.archived === 0) break;
        }
        for (let index = 0; index < MAX_BATCHES_PER_RUN; index += 1) {
            const deleted = await purgeItemArchive(now, batch);
            purged += deleted;
            if (deleted < batch) break;
        }
    } finally {
        await releaseItemRetentionLock(token);
    }
    logger.info("Item retention run", { archived, purged, skipped, duration_ms: Date.now() - startedAt });
    if (archived + purged > 0) {
        await logActivityFor("system@system.local", "CLEAN", `Retensi item: ${archived} diarsipkan, ${purged} arsip dihapus permanen`);
    }
    return { archived, purged, skipped, locked: false };
}

export function createItemRetentionWorker(): Worker<ItemRetentionJobData> {
    return new Worker<ItemRetentionJobData>(QUEUES.ITEM_RETENTION, (job) => processItemRetentionJob(job), {
        connection: bullConnection,
        concurrency: 1,
        lockDuration: 600_000,
    });
}
