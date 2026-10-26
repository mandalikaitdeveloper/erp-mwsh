import { randomUUID } from "node:crypto";
import { Worker, type Job } from "bullmq";
import { z } from "zod";
import { bullConnection, QUEUES } from "../../../../../../../config/queue.js";
import { env } from "../../../../../../../config/env.js";
import { purgeTombstonedAttachments } from "./purge.service.js";
import { acquirePurgeLock, releasePurgeLock, type StockAttachmentPurgeJobData } from "./purge.queue.js";

// The repeatable job carries no data; reject anything else before work starts (J06).
const PurgeJobPayloadSchema = z.strictObject({});
const PURGE_BATCH_LIMIT = 200;

type PurgeJob = Pick<Job<StockAttachmentPurgeJobData>, "id" | "data">;
export type StockAttachmentPurgeJobResult = { purged: number; failed: number; skipped: boolean };

export async function processStockAttachmentPurgeJob(job: PurgeJob): Promise<StockAttachmentPurgeJobResult> {
    PurgeJobPayloadSchema.parse(job.data);
    const token = `${job.id ?? "purge"}:${randomUUID()}`;
    if (!(await acquirePurgeLock(token))) return { purged: 0, failed: 0, skipped: true };
    let result: { purged: number; failed: number };
    try {
        result = await purgeTombstonedAttachments({ olderThanDays: env.STOCK_ATTACHMENT_RETENTION_DAYS, limit: PURGE_BATCH_LIMIT });
    } finally {
        await releasePurgeLock(token);
    }
    // A partial failure fails the job, so BullMQ applies attempts and backoff (J05).
    if (result.failed > 0) throw new Error(`Stock attachment purge: ${result.failed} S3 object(s) failed to delete`);
    return { ...result, skipped: false };
}

export function createStockAttachmentPurgeWorker(): Worker<StockAttachmentPurgeJobData> {
    return new Worker<StockAttachmentPurgeJobData>(QUEUES.STOCK_ATTACHMENT_PURGE, processStockAttachmentPurgeJob, {
        connection: bullConnection,
        concurrency: 1,
        lockDuration: 600_000,
    });
}
