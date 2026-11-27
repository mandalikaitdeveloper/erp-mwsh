import { Worker, type Job } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../../config/queue.js";
import prisma from "../../../../../../config/prisma.js";
import { redisClient } from "../../../../../../config/redis.js";
import { logger } from "../../../../../../lib/logger.js";
import { ImportCacheService } from "../../../../../../lib/utils/import.cache.js";
import { assertIssuancePeriodClosed } from "../../issuance-period.shared.js";
import {
    applyIssuanceImportBatch,
    ISSUANCE_IMPORT_BATCH_SIZE,
    type IssuanceImportEntry,
    type IssuanceImportWarning,
} from "../bulk/bulk.upsert.js";
import {
    ISSUANCE_IMPORT_PREVIEW_PREFIX,
    ISSUANCE_IMPORT_TTL_SECONDS,
    issuanceImportLockKey,
    readIssuanceImportPreview,
    readIssuanceImportStatus,
    writeIssuanceImportStatus,
} from "../import-status.shared.js";
import {
    ITEM_ISSUANCE_IMPORT_MAX_WARNINGS,
    ItemIssuanceImportJobPayloadSchema,
    type ItemIssuanceImportCachedEntry,
    type ItemIssuanceImportJobPayload,
    type ResponseItemIssuanceImportStatusDTO,
} from "../import.schema.js";

// The worker runs the entries in batches of 500, one transaction per batch (D14), and keeps the counts in
// the status after each batch. A Redis `SET NX` lock keeps a retried job from running twice at once (J03).

const LOCK_SECONDS = 1_800;
const FAILED_REASON = "Import gagal diproses. Hubungi admin jika masalah berlanjut.";
const BATCH_FAILED_MESSAGE = "Batch gagal diproses; entry di batch ini tidak ditulis";

const RELEASE_LOCK = "if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('del',KEYS[1]) else return 0 end";

const addWarnings = (status: ResponseItemIssuanceImportStatusDTO, warnings: IssuanceImportWarning[]): void => {
    for (const warning of warnings) {
        if (status.warnings.length < ITEM_ISSUANCE_IMPORT_MAX_WARNINGS) status.warnings.push(warning);
    }
};

const previewErrorWarning = (entry: ItemIssuanceImportCachedEntry): IssuanceImportWarning =>
    ({ row: entry.source_row, sku: entry.sku, channel_code: entry.channel_code, message: entry.errors.join("; ") });

export async function processItemIssuanceImportJob(job: Job<ItemIssuanceImportJobPayload>): Promise<ResponseItemIssuanceImportStatusDTO> {
    const { import_id, type, actorEmail } = ItemIssuanceImportJobPayloadSchema.parse(job.data);

    const token = crypto.randomUUID();
    const lock = issuanceImportLockKey(import_id);
    if ((await redisClient.set(lock, token, "EX", LOCK_SECONDS, "NX")) !== "OK") {
        throw new Error("Import sedang diproses oleh worker lain");
    }
    try {
        const cache = await readIssuanceImportPreview(import_id, actorEmail);
        if (!cache || cache.type !== type) throw new Error("Sesi import tidak ditemukan atau sudah kedaluwarsa");
        await ImportCacheService.extendTTL(ISSUANCE_IMPORT_PREVIEW_PREFIX, import_id, ISSUANCE_IMPORT_TTL_SECONDS);
        // L142: the period was closed at execute time; recheck it before the first write.
        assertIssuancePeriodClosed(cache.year, cache.month);

        // Every run starts from zero counters: a batch that already committed classifies again as
        // unchanged, so the data stays the same and the counts describe this run only.
        const status: ResponseItemIssuanceImportStatusDTO = {
            import_id, state: "running", total: cache.entries.length, processed: 0, written: 0, unchanged: 0,
            skipped_locked: 0, failed: 0, warnings: [], failed_reason: null,
        };
        await writeIssuanceImportStatus(import_id, actorEmail, { type, status });

        for (let start = 0; start < cache.entries.length; start += ISSUANCE_IMPORT_BATCH_SIZE) {
            const slice = cache.entries.slice(start, start + ISSUANCE_IMPORT_BATCH_SIZE);
            // An entry that failed the preview is a failed entry of the run; the others go to the batch.
            const rejected = slice.filter((entry) => entry.result === "error" || entry.item_id === null || entry.qty === null);
            const batch = slice.flatMap((entry): IssuanceImportEntry[] =>
                entry.result === "error" || entry.item_id === null || entry.qty === null
                    ? []
                    : [{ source_row: entry.source_row, sku: entry.sku, item_id: entry.item_id, channel_code: entry.channel_code, qty: entry.qty }]);
            status.failed += rejected.length;
            addWarnings(status, rejected.map(previewErrorWarning));
            try {
                const outcome = await prisma.$transaction(
                    (tx) => applyIssuanceImportBatch(tx, type, { year: cache.year, month: cache.month }, batch, actorEmail),
                    { maxWait: 10_000, timeout: 60_000 },
                );
                status.written += outcome.written;
                status.unchanged += outcome.unchanged;
                status.skipped_locked += outcome.skipped_locked;
                status.failed += outcome.failed;
                addWarnings(status, outcome.warnings);
            } catch (error) {
                // The batch rolled back as a whole: its entries are failed and the next batch continues.
                logger.error("Item issuance import batch failed", { import_id, start, error: error instanceof Error ? error.message : String(error) });
                status.failed += batch.length;
                addWarnings(status, batch.map((entry) => ({ row: entry.source_row, sku: entry.sku, channel_code: entry.channel_code, message: BATCH_FAILED_MESSAGE })));
            }
            status.processed = Math.min(start + slice.length, cache.entries.length);
            await writeIssuanceImportStatus(import_id, actorEmail, { type, status });
        }

        status.state = "completed";
        await writeIssuanceImportStatus(import_id, actorEmail, { type, status });
        return status;
    } finally {
        await redisClient.eval(RELEASE_LOCK, 1, lock, token);
    }
}

export const createItemIssuanceImportWorker = () => {
    const worker = new Worker<ItemIssuanceImportJobPayload, ResponseItemIssuanceImportStatusDTO>(
        QUEUES.ITEM_ISSUANCE_IMPORT,
        async (job) => processItemIssuanceImportJob(job),
        { connection: bullConnection, concurrency: 1, lockDuration: 60_000 },
    );

    worker.on("error", (error) => {
        logger.error(`Worker error on queue '${QUEUES.ITEM_ISSUANCE_IMPORT}'`, { error: error.message });
    });

    // The last failed attempt ends the import. E04: the status holds a fixed reason, never the raw error.
    worker.on("failed", async (job, error) => {
        if (!job || job.attemptsMade < (job.opts.attempts ?? 1)) return;
        try {
            const payload = ItemIssuanceImportJobPayloadSchema.parse(job.data);
            const stored = await readIssuanceImportStatus(payload.import_id, payload.actorEmail);
            if (!stored) return;
            await writeIssuanceImportStatus(payload.import_id, payload.actorEmail, {
                ...stored,
                status: { ...stored.status, state: "failed", failed_reason: FAILED_REASON },
            });
        } catch (writeError) {
            logger.error("Item issuance import: failed to record the final failure", {
                error: writeError instanceof Error ? writeError.message : String(writeError),
                cause: error.message,
            });
        }
    });

    return worker;
};
