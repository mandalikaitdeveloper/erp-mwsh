import { Worker, type Job } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../../../config/queue.js";
import prisma from "../../../../../../../config/prisma.js";
import { redisClient } from "../../../../../../../config/redis.js";
import { logger } from "../../../../../../../lib/logger.js";
import { ImportCacheService } from "../../../../../../../lib/utils/import.cache.js";
import { assertIssuancePeriodClosed } from "../../../internal/issuance-period.shared.js";
import { applyFGIssuanceImport, type BulkFGIssuanceRow } from "../bulk/bulk.upsert.js";
import {
    FGIssuanceImportJobPayloadSchema,
    type FGIssuanceImportJobPayload,
    ResponseFGIssuanceImportPreviewSchema,
    ResponseFGIssuanceImportResultSchema,
    type ResponseFGIssuanceImportResultDTO,
} from "../import.schema.js";

const PREFIX = "fg:issuance:import";

type ImportJob = {
    data: unknown;
    updateProgress: Job<FGIssuanceImportJobPayload>["updateProgress"];
};

export const processFGIssuanceImportJob = async (
    job: ImportJob,
): Promise<ResponseFGIssuanceImportResultDTO> => {
    const payload = FGIssuanceImportJobPayloadSchema.parse(job.data);
    // A job queued under an older rule must not write a period that is not closed now.
    assertIssuancePeriodClosed(payload.year, payload.month);
    await job.updateProgress(10);
    await ImportCacheService.extendTTL(PREFIX, payload.import_id, 1800);
    const rawCache = await ImportCacheService.get<unknown>(PREFIX, payload.import_id, payload.actorEmail);
    const cache = ResponseFGIssuanceImportPreviewSchema.parse(rawCache);
    if (cache.import_id !== payload.import_id || cache.valid <= 0) throw new Error("Cache tidak ditemukan atau tidak ada entry valid");
    const multi = cache.mode === "multi";
    if (multi !== (payload.mode === "multi")) throw new Error("Mode cache tidak sesuai job import");
    const validRows = cache.rows.filter((row) => row.errors.length === 0);
    const skus = [...new Set(validRows.map((row) => row.sku))];
    const channelCodes = multi ? cache.channels!.map((channel) => channel.code) : [payload.channel_code!];
    // The roles and Trash state are decided under the item lock in the bulk writer (IM4).
    const [items, channels] = await Promise.all([
        prisma.item.findMany({ where: { sku: { in: skus } }, select: { id: true, sku: true } }),
        prisma.issuanceChannel.findMany({ where: { code: { in: channelCodes } }, select: { id: true, code: true, is_active: true } }),
    ]);
    const channelMap = new Map(channels.map((channel) => [channel.code, channel]));
    for (const code of channelCodes) {
        const channel = channelMap.get(code);
        if (!channel || !channel.is_active) throw new Error("Channel import tidak ditemukan atau tidak aktif");
    }
    const itemMap = new Map(items.map((item) => [item.sku, item.id]));
    const rows: BulkFGIssuanceRow[] = [];
    const warnings: string[] = [];
    let skipped = 0;
    for (const row of validRows) {
        const itemId = itemMap.get(row.sku);
        if (!itemId) {
            skipped++;
            warnings.push(`SKU ${row.sku} dilewati karena barang hilang setelah preview`);
            continue;
        }
        rows.push({
            item_id: itemId,
            sku: row.sku,
            channel_id: channelMap.get(multi ? row.channel_code! : payload.channel_code!)!.id,
            year: payload.year,
            month: payload.month,
            qty: row.qty,
        });
    }
    await job.updateProgress(50);
    const result = await applyFGIssuanceImport(rows, payload.actorEmail);
    warnings.push(...result.warnings);
    await job.updateProgress(100);
    return ResponseFGIssuanceImportResultSchema.parse({
        import_id: payload.import_id,
        year: payload.year,
        month: payload.month,
        mode: multi ? "multi" : "single",
        ...(cache.source_rows !== undefined && { source_rows: cache.source_rows }),
        ...(cache.empty_cells !== undefined && { empty_cells: cache.empty_cells }),
        ...(multi ? { channel_codes: channelCodes }
            : { channel_code: payload.channel_code }),
        total: cache.total,
        applied: result.applied,
        skipped: skipped + result.skipped + cache.invalid,
        warnings,
    });
};

export const createFGIssuanceImportWorker = (): Worker<FGIssuanceImportJobPayload, ResponseFGIssuanceImportResultDTO> => {
    const worker = new Worker<FGIssuanceImportJobPayload, ResponseFGIssuanceImportResultDTO>(
        QUEUES.FG_ISSUANCE_IMPORT,
        processFGIssuanceImportJob,
        { connection: bullConnection, concurrency: 1, lockDuration: 60_000 },
    );
    worker.on("error", (error) => logger.error(`Worker error on queue '${QUEUES.FG_ISSUANCE_IMPORT}'`, { error: error.message }));
    worker.on("completed", async (job) => {
        const parsed = FGIssuanceImportJobPayloadSchema.safeParse(job.data);
        if (!parsed.success) return;
        await Promise.allSettled([
            ImportCacheService.remove(PREFIX, parsed.data.import_id),
            redisClient.del(`${PREFIX}:lock:${parsed.data.import_id}`),
        ]);
    });
    worker.on("failed", async (job) => {
        if (!job) return;
        logger.error("FG issuance import job failed", {
            importId: job.id,
            attemptsMade: job.attemptsMade,
            failedReason: job.failedReason,
        });
        if (job.attemptsMade < (job.opts.attempts ?? 1)) return;
        const parsed = FGIssuanceImportJobPayloadSchema.safeParse(job.data);
        if (!parsed.success) return;
        await redisClient.del(`${PREFIX}:lock:${parsed.data.import_id}`).catch((error: unknown) => {
            logger.error("FG issuance import: gagal release lock", {
                importId: parsed.data.import_id,
                error: error instanceof Error ? error.message : String(error),
            });
        });
    });
    return worker;
};
