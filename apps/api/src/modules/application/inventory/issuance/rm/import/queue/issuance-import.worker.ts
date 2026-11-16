import { Worker, type Job } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../../../config/queue.js";
import prisma from "../../../../../../../config/prisma.js";
import { redisClient } from "../../../../../../../config/redis.js";
import { logger } from "../../../../../../../lib/logger.js";
import { ImportCacheService } from "../../../../../../../lib/utils/import.cache.js";
import { assertIssuancePeriodClosed } from "../../../internal/issuance-period.shared.js";
import { applyRMIssuanceImport, type BulkRMIssuanceRow } from "../bulk/bulk.upsert.js";
import {
    RMIssuanceImportJobPayloadSchema,
    type RMIssuanceImportJobPayload,
    type ResponseRMIssuanceImportPreviewDTO,
    type ResponseRMIssuanceImportResultDTO,
} from "../import.schema.js";

const PREFIX = "rm:issuance:import";

type ImportJob = {
    data: unknown;
    updateProgress: Job<RMIssuanceImportJobPayload>["updateProgress"];
};

export const processRMIssuanceImportJob = async (
    job: ImportJob,
): Promise<ResponseRMIssuanceImportResultDTO> => {
    const payload = RMIssuanceImportJobPayloadSchema.parse(job.data);
    // A job queued under an older rule must not write a period that is not closed now.
    assertIssuancePeriodClosed(payload.year, payload.month);
    await job.updateProgress(10);
    await ImportCacheService.extendTTL(PREFIX, payload.import_id, 1800);
    const cache = await ImportCacheService.get<ResponseRMIssuanceImportPreviewDTO>(
        PREFIX,
        payload.import_id,
        payload.actorEmail,
    );
    if (!cache || cache.valid <= 0) throw new Error("Cache tidak ditemukan atau tidak ada baris valid");

    const skus = [...new Set(cache.rows.filter((r) => r.errors.length === 0).map((r) => r.sku))];
    // The roles, Trash state, and `is_others` are decided under the item lock in the bulk writer (IM4).
    const [items, channel] = await Promise.all([
        prisma.item.findMany({ where: { sku: { in: skus } }, select: { id: true, sku: true } }),
        prisma.issuanceChannel.findUnique({ where: { code: payload.channel_code } }),
    ]);
    if (!channel || !channel.is_active) throw new Error("Channel import tidak ditemukan atau tidak aktif");
    const itemMap = new Map(items.map((item) => [item.sku, item.id]));
    const rows: BulkRMIssuanceRow[] = [];
    const warnings: string[] = [];
    let skipped = 0;
    for (const row of cache.rows) {
        if (row.errors.length > 0) continue;
        const itemId = itemMap.get(row.sku);
        if (!itemId) {
            skipped++;
            warnings.push(`SKU ${row.sku} dilewati karena barang hilang atau tidak eligible setelah preview`);
            continue;
        }
        rows.push({
            item_id: itemId,
            sku: row.sku,
            channel_id: channel.id,
            year: payload.year,
            month: payload.month,
            qty: row.qty,
        });
    }
    await job.updateProgress(50);
    const result = await applyRMIssuanceImport(rows, payload.actorEmail);
    warnings.push(...result.warnings);
    await job.updateProgress(100);
    return {
        import_id: payload.import_id,
        year: payload.year,
        month: payload.month,
        channel_code: payload.channel_code,
        total: cache.total,
        applied: result.applied,
        skipped: skipped + result.skipped + cache.invalid,
        warnings,
    };
};

export const createRMIssuanceImportWorker = (): Worker<RMIssuanceImportJobPayload, ResponseRMIssuanceImportResultDTO> => {
    const worker = new Worker<RMIssuanceImportJobPayload, ResponseRMIssuanceImportResultDTO>(
        QUEUES.RM_ISSUANCE_IMPORT,
        processRMIssuanceImportJob,
        { connection: bullConnection, concurrency: 1, lockDuration: 60_000 },
    );
    worker.on("error", (error) => logger.error(`Worker error on queue '${QUEUES.RM_ISSUANCE_IMPORT}'`, { error: error.message }));
    worker.on("completed", async (job) => {
        const parsed = RMIssuanceImportJobPayloadSchema.safeParse(job.data);
        if (!parsed.success) return;
        await Promise.allSettled([
            ImportCacheService.remove(PREFIX, parsed.data.import_id),
            redisClient.del(`${PREFIX}:lock:${parsed.data.import_id}`),
        ]);
    });
    worker.on("failed", async (job) => {
        if (!job) return;
        logger.error("RM issuance import job failed", {
            importId: job.id,
            attemptsMade: job.attemptsMade,
            failedReason: job.failedReason,
        });
        if (job.attemptsMade < (job.opts.attempts ?? 1)) return;
        const parsed = RMIssuanceImportJobPayloadSchema.safeParse(job.data);
        if (!parsed.success) return;
        await redisClient.del(`${PREFIX}:lock:${parsed.data.import_id}`).catch((error: unknown) => {
            logger.error("RM issuance import: gagal release lock", {
                importId: parsed.data.import_id,
                error: error instanceof Error ? error.message : String(error),
            });
        });
    });
    return worker;
};
