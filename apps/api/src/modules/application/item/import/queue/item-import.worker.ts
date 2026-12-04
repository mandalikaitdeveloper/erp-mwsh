import { Worker, type Job } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../config/queue.js";
import prisma from "../../../../../config/prisma.js";
import { redisClient } from "../../../../../config/redis.js";
import { logger } from "../../../../../lib/logger.js";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";
import { noSupplierAccess } from "../../shared/item-supplier.shared.js";
import { bulkUpsertItemBatch, IMPORT_BATCH_SIZE, type ItemImportRowError } from "../bulk/bulk.upsert.js";
import {
    ITEM_IMPORT_PREVIEW_PREFIX,
    ITEM_IMPORT_TTL_SECONDS,
    itemImportLockKey,
    readItemImportPreview,
    readItemImportStatus,
    writeItemImportStatus,
} from "../import-status.shared.js";
import {
    ITEM_IMPORT_MAX_STATUS_ERRORS,
    ItemImportJobPayloadSchema,
    type ItemImportCache,
    type ItemImportJobPayload,
    type ItemImportStatusDTO,
} from "../import.schema.js";

// The worker runs the rows in batches of 500, one transaction per batch (D14), and keeps the counts in
// the status after each batch. A Redis `SET NX` lock keeps a retried job from running twice at once (J03).

const LOCK_SECONDS = 1_800;
const FAILED_REASON = "Import gagal diproses. Hubungi admin jika masalah berlanjut.";
const BATCH_FAILED_MESSAGE = "Batch gagal diproses; baris di batch ini tidak ditulis";

const RELEASE_LOCK = "if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('del',KEYS[1]) else return 0 end";

const emptyStatus = (cache: ItemImportCache): ItemImportStatusDTO => ({
    import_id: cache.import_id,
    state: "queued",
    total: cache.total,
    processed: 0,
    created: 0,
    updated: 0,
    restored: 0,
    failed: 0,
    errors: [],
    failed_reason: null,
});

const addErrors = (status: ItemImportStatusDTO, errors: ItemImportRowError[]): void => {
    status.failed += errors.length;
    for (const error of errors) {
        if (status.errors.length < ITEM_IMPORT_MAX_STATUS_ERRORS) status.errors.push(error);
    }
};

export async function processItemImportJob(job: Job<ItemImportJobPayload>): Promise<ItemImportStatusDTO> {
    const { import_id, type, mode, actorEmail } = ItemImportJobPayloadSchema.parse(job.data);

    const token = crypto.randomUUID();
    const lock = itemImportLockKey(import_id);
    if ((await redisClient.set(lock, token, "EX", LOCK_SECONDS, "NX")) !== "OK") {
        throw new Error("Import sedang diproses oleh worker lain");
    }
    try {
        const cache = await readItemImportPreview(import_id, actorEmail);
        if (!cache || cache.type !== type) throw new Error("Sesi import tidak ditemukan atau sudah kedaluwarsa");
        await ImportCacheService.extendTTL(ITEM_IMPORT_PREVIEW_PREFIX, import_id, ITEM_IMPORT_TTL_SECONDS);
        // S2B (N8, BR8): the supplier read access of the first execute is the authority. The payload stays ids only (J04).
        const stored = await readItemImportStatus(import_id, actorEmail);
        const access = stored?.supplier_access ?? noSupplierAccess;

        // I1: every run starts from zero counters. A retry no longer resumes from the stored counts: the
        // status write comes after the batch commit, so a stored count can lag behind the database. The
        // rows of a batch that already committed classify again as update (or skip) and the data stays
        // the same (BR23). The counts then describe this run only, never the sum of two runs.
        const status = emptyStatus(cache);
        status.state = "running";
        await writeItemImportStatus(import_id, actorEmail, { type, mode, status });

        // A row that failed the preview is a row error of the run; the other rows go to the batches.
        for (let start = status.processed; start < cache.rows.length; start += IMPORT_BATCH_SIZE) {
            const slice = cache.rows.slice(start, start + IMPORT_BATCH_SIZE);
            const previewErrors = slice.flatMap((row) => (row.record ? [] : [{ row: row.row, sku: row.sku, message: row.errors.join("; ") }]));
            const batch = slice.flatMap((row) => (row.record ? [{ row: row.row, record: row.record }] : []));
            try {
                const outcome = batch.length === 0
                    ? { created: 0, updated: 0, restored: 0, skipped: 0, errors: [] }
                    : await prisma.$transaction((tx) => bulkUpsertItemBatch(tx, type, batch, actorEmail, mode, access), { maxWait: 10_000, timeout: 60_000 });
                status.created += outcome.created;
                status.updated += outcome.updated;
                status.restored += outcome.restored;
                addErrors(status, [...previewErrors, ...outcome.errors].sort((a, b) => a.row - b.row));
            } catch (error) {
                // The batch rolled back as a whole: its rows are row errors and the next batch continues.
                logger.error("Item import batch failed", { import_id, start, error: error instanceof Error ? error.message : String(error) });
                addErrors(status, slice.map((row) => ({ row: row.row, sku: row.sku, message: row.record ? BATCH_FAILED_MESSAGE : row.errors.join("; ") })));
            }
            status.processed = Math.min(start + slice.length, cache.rows.length);
            await writeItemImportStatus(import_id, actorEmail, { type, mode, status });
        }

        status.state = "completed";
        await writeItemImportStatus(import_id, actorEmail, { type, mode, status });
        return status;
    } finally {
        await redisClient.eval(RELEASE_LOCK, 1, lock, token);
    }
}

export const createItemImportWorker = () => {
    const worker = new Worker<ItemImportJobPayload, ItemImportStatusDTO>(
        QUEUES.ITEM_IMPORT,
        async (job) => processItemImportJob(job),
        { connection: bullConnection, concurrency: 1, lockDuration: 60_000 },
    );

    worker.on("error", (error) => {
        logger.error(`Worker error on queue '${QUEUES.ITEM_IMPORT}'`, { error: error.message });
    });

    // The last failed attempt ends the import. E04: the status holds a fixed reason, never the raw error.
    worker.on("failed", async (job, error) => {
        if (!job || job.attemptsMade < (job.opts.attempts ?? 1)) return;
        try {
            const payload = ItemImportJobPayloadSchema.parse(job.data);
            const stored = await readItemImportStatus(payload.import_id, payload.actorEmail);
            if (!stored) return;
            await writeItemImportStatus(payload.import_id, payload.actorEmail, {
                ...stored,
                status: { ...stored.status, state: "failed", failed_reason: FAILED_REASON },
            });
        } catch (writeError) {
            logger.error("Item import: failed to record the final failure", {
                error: writeError instanceof Error ? writeError.message : String(writeError),
                cause: error.message,
            });
        }
    });

    return worker;
};
