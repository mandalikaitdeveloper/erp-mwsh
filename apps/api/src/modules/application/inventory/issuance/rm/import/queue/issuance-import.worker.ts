import { UnrecoverableError, Worker, type Job } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../../../config/queue.js";
import prisma from "../../../../../../../config/prisma.js";
import { redisClient } from "../../../../../../../config/redis.js";
import { ConflictError } from "../../../../../../../lib/errors.js";
import { logger } from "../../../../../../../lib/logger.js";
import { ImportCacheService } from "../../../../../../../lib/utils/import.cache.js";
import { assertIssuancePeriodClosed } from "../../../internal/issuance-period.shared.js";
import { assertRmIssuanceEnabledPlain, RM_ISSUANCE_DISABLED } from "../../../internal/rm-issuance-mode.shared.js";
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

const runRMIssuanceImport = async (job: ImportJob): Promise<ResponseRMIssuanceImportResultDTO> => {
    const payload = RMIssuanceImportJobPayloadSchema.parse(job.data);
    // The mode gate comes first: a job queued while inactive fails once FG Forecast is active (BR3).
    await assertRmIssuanceEnabledPlain(prisma);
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

    const barcodes = [...new Set(cache.rows.filter((r) => r.errors.length === 0).map((r) => r.barcode))];
    const [rawMaterials, channel] = await Promise.all([
        prisma.rawMaterial.findMany({
            where: { barcode: { in: barcodes }, deleted_at: null },
            select: { id: true, barcode: true },
        }),
        prisma.issuanceChannel.findUnique({ where: { code: payload.channel_code } }),
    ]);
    if (!channel || !channel.is_active) throw new Error("Channel import tidak ditemukan atau tidak aktif");
    const rmMap = new Map(rawMaterials.map((rm) => [rm.barcode, rm.id]));
    const rows: BulkRMIssuanceRow[] = [];
    const warnings: string[] = [];
    let skipped = 0;
    for (const row of cache.rows) {
        if (row.errors.length > 0) continue;
        const rmId = row.rm_slug ? undefined : rmMap.get(row.barcode);
        if (!rmId) {
            skipped++;
            warnings.push(`BARCODE ${row.barcode} dilewati karena RM hilang atau tidak eligible setelah preview`);
            continue;
        }
        rows.push({
            rm_id: rmId,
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

// A mode rejection is final: BullMQ must not retry it, and the status shows RM_ISSUANCE_DISABLED (BR3, J05).
const toFinalFailure = (error: unknown): unknown =>
    error instanceof ConflictError && error.code === RM_ISSUANCE_DISABLED
        ? new UnrecoverableError(RM_ISSUANCE_DISABLED)
        : error;

export const processRMIssuanceImportJob = async (job: ImportJob): Promise<ResponseRMIssuanceImportResultDTO> => {
    try {
        return await runRMIssuanceImport(job);
    } catch (error) {
        throw toFinalFailure(error);
    }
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
        // A mode rejection is final at once; any other failure keeps the lock until the last attempt.
        const isFinal = job.failedReason === RM_ISSUANCE_DISABLED || job.attemptsMade >= (job.opts.attempts ?? 1);
        if (!isFinal) return;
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
