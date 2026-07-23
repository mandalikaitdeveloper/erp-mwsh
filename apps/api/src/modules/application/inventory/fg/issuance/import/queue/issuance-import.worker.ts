import { Worker, type Job } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../../../config/queue.js";
import prisma from "../../../../../../../config/prisma.js";
import { redisClient } from "../../../../../../../config/redis.js";
import { logger } from "../../../../../../../lib/logger.js";
import { ImportCacheService } from "../../../../../../../lib/utils/import.cache.js";
import { applyFGIssuanceImport, type BulkFGIssuanceRow } from "../bulk/bulk.upsert.js";
import {
    FGIssuanceImportJobPayloadSchema,
    type FGIssuanceImportJobPayload,
    type ResponseFGIssuanceImportPreviewDTO,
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
    await job.updateProgress(10);
    await ImportCacheService.extendTTL(PREFIX, payload.import_id, 1800);
    const cache = await ImportCacheService.get<ResponseFGIssuanceImportPreviewDTO>(
        PREFIX,
        payload.import_id,
        payload.actorEmail,
    );
    if (!cache || cache.valid <= 0) throw new Error("Cache tidak ditemukan atau tidak ada baris valid");

    const rowMap = new Map<string, (typeof cache.rows)[number]>();
    for (const row of cache.rows) {
        if (row.errors.length === 0) rowMap.set(row.code, row);
    }
    const validRows = [...rowMap.values()];
    const codes = [...new Set(validRows.map((row) => row.code))];
    const [finishGoods, channel] = await Promise.all([
        prisma.finishGood.findMany({
            where: { code: { in: codes }, deleted_at: null, status: { not: "PENDING" } },
            select: { id: true, code: true },
        }),
        prisma.fGIssuanceChannel.findUnique({ where: { code: payload.channel_code } }),
    ]);
    if (!channel || !channel.is_active) throw new Error("Channel import tidak ditemukan atau tidak aktif");
    const fgMap = new Map(finishGoods.map((fg) => [fg.code, fg.id]));
    const rows: BulkFGIssuanceRow[] = [];
    const warnings: string[] = [];
    let skipped = 0;
    for (const row of validRows) {
        const fgId = fgMap.get(row.code);
        if (!fgId) {
            skipped++;
            warnings.push(`CODE ${row.code} dilewati karena FG hilang setelah preview`);
            continue;
        }
        rows.push({
            fg_id: fgId,
            channel_id: channel.id,
            year: payload.year,
            month: payload.month,
            qty: row.qty,
        });
    }
    await job.updateProgress(50);
    const result = await applyFGIssuanceImport(rows, payload.actorEmail);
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
