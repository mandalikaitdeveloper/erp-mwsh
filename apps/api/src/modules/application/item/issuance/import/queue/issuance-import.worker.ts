import { UnrecoverableError, Worker, type Job } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../../config/queue.js";
import prisma from "../../../../../../config/prisma.js";
import { redisClient } from "../../../../../../config/redis.js";
import { ConflictError } from "../../../../../../lib/errors.js";
import { logger } from "../../../../../../lib/logger.js";
import { ImportCacheService } from "../../../../../../lib/utils/import.cache.js";
import { assertRmIssuanceEnabled, assertRmIssuanceEnabledPlain, RM_ISSUANCE_DISABLED } from "../../internal/rm-issuance-mode.shared.js";
import { assertIssuancePeriodClosed } from "../../issuance-period.shared.js";
import {
    applyIssuanceImportBatch,
    ISSUANCE_IMPORT_BATCH_SIZE,
    type IssuanceImportBatchResult,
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
    type ItemIssuanceImportCache,
    type ItemIssuanceImportCachedEntry,
    type ItemIssuanceImportJobPayload,
    type ResponseItemIssuanceImportStatusDTO,
} from "../import.schema.js";

// The worker runs the entries in batches of 500 and keeps the counts in the status (D14). A Redis `SET NX`
// lock keeps a retried job from running twice at once (J03).
// FG job: one transaction per batch; a failed batch is counted and the next batch continues.
// RM job (BR3, flow.md → RM import worker): ONE transaction for every batch, behind the mode gate. A batch
// error rolls back the whole job. The counts go to the status after the commit; `processed` shows during the run.

const LOCK_SECONDS = 1_800;
const FAILED_REASON = "Import gagal diproses. Hubungi admin jika masalah berlanjut.";
// api.md → Import status: the user text of a mode rejection.
const MODE_FAILED_REASON = "Import dibatalkan: RM Issuance nonaktif karena FG Forecast aktif.";
const BATCH_FAILED_MESSAGE = "Batch gagal diproses; entry di batch ini tidak ditulis";
const FG_BATCH_TRANSACTION = { maxWait: 10_000, timeout: 60_000 };
// At most 50,000 entries = 100 batches (ITEM_ISSUANCE_IMPORT_MAX_ENTRIES); T9 measured the time (plan, flow.md).
const RM_JOB_TRANSACTION = { maxWait: 10_000, timeout: 600_000 };
// L1: the RM job writes its progress status after the first batch and then every 10th batch (at most 10 writes for 100 batches).
const RM_PROGRESS_EVERY = 10;

const RELEASE_LOCK = "if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('del',KEYS[1]) else return 0 end";

const addWarnings = (status: ResponseItemIssuanceImportStatusDTO, warnings: IssuanceImportWarning[]): void => {
    for (const warning of warnings) {
        if (status.warnings.length < ITEM_ISSUANCE_IMPORT_MAX_WARNINGS) status.warnings.push(warning);
    }
};

const previewErrorWarning = (entry: ItemIssuanceImportCachedEntry): IssuanceImportWarning =>
    ({ row: entry.source_row, sku: entry.sku, channel_code: entry.channel_code, message: entry.errors.join("; ") });

const emptyStatus = (importId: string, total: number): ResponseItemIssuanceImportStatusDTO => ({
    import_id: importId, state: "running", total, processed: 0, written: 0, unchanged: 0,
    skipped_locked: 0, failed: 0, warnings: [], failed_reason: null, failed_code: null,
});

// An entry that failed the preview is a failed entry of the run; the others go to the batch.
const splitSlice = (slice: ItemIssuanceImportCachedEntry[]): { rejected: ItemIssuanceImportCachedEntry[]; batch: IssuanceImportEntry[] } => {
    const rejected: ItemIssuanceImportCachedEntry[] = [];
    const batch: IssuanceImportEntry[] = [];
    for (const entry of slice) {
        if (entry.result === "error" || entry.item_id === null || entry.qty === null) rejected.push(entry);
        else batch.push({ source_row: entry.source_row, sku: entry.sku, item_id: entry.item_id, channel_code: entry.channel_code, qty: entry.qty });
    }
    return { rejected, batch };
};

const absorb = (status: ResponseItemIssuanceImportStatusDTO, outcome: IssuanceImportBatchResult): void => {
    status.written += outcome.written;
    status.unchanged += outcome.unchanged;
    status.skipped_locked += outcome.skipped_locked;
    status.failed += outcome.failed;
    addWarnings(status, outcome.warnings);
};

const batchesOf = function* (entries: ItemIssuanceImportCachedEntry[]) {
    for (let start = 0; start < entries.length; start += ISSUANCE_IMPORT_BATCH_SIZE) {
        yield { start, slice: entries.slice(start, start + ISSUANCE_IMPORT_BATCH_SIZE) };
    }
};

type Run = { importId: string; type: ItemIssuanceImportJobPayload["type"]; actorEmail: string; cache: ItemIssuanceImportCache };

// FG: every batch is its own transaction; a failed batch rolled back as a whole, its entries are failed, the next batch continues.
const runPerBatch = async (run: Run, status: ResponseItemIssuanceImportStatusDTO): Promise<void> => {
    const { importId, type, actorEmail, cache } = run;
    for (const { start, slice } of batchesOf(cache.entries)) {
        const { rejected, batch } = splitSlice(slice);
        status.failed += rejected.length;
        addWarnings(status, rejected.map(previewErrorWarning));
        try {
            absorb(status, await prisma.$transaction(
                (tx) => applyIssuanceImportBatch(tx, type, { year: cache.year, month: cache.month }, batch, actorEmail),
                FG_BATCH_TRANSACTION,
            ));
        } catch (error) {
            logger.error("Item issuance import batch failed", { import_id: importId, start, error: error instanceof Error ? error.message : String(error) });
            status.failed += batch.length;
            addWarnings(status, batch.map((entry) => ({ row: entry.source_row, sku: entry.sku, channel_code: entry.channel_code, message: BATCH_FAILED_MESSAGE })));
        }
        status.processed = Math.min(start + slice.length, cache.entries.length);
        await writeIssuanceImportStatus(importId, actorEmail, { type, status });
    }
};

// RM: one transaction. Its first statement is the mode gate (shared lock on the settings row until the commit, D12).
// A batch error is not caught: the transaction rolls back and the job fails (all or nothing).
// The status shows `processed` only until the commit; the result counts follow after it.
const runInOneTransaction = async (run: Run, status: ResponseItemIssuanceImportStatusDTO): Promise<void> => {
    const { importId, type, actorEmail, cache } = run;
    await prisma.$transaction(async (tx) => {
        await assertRmIssuanceEnabled(tx);
        for (const { start, slice } of batchesOf(cache.entries)) {
            const { rejected, batch } = splitSlice(slice);
            status.failed += rejected.length;
            addWarnings(status, rejected.map(previewErrorWarning));
            absorb(status, await applyIssuanceImportBatch(tx, type, { year: cache.year, month: cache.month }, batch, actorEmail));
            status.processed = Math.min(start + slice.length, cache.entries.length);
            // L1: a Redis write inside the open transaction holds it longer. Write the progress after the first
            // batch and then once per RM_PROGRESS_EVERY batches; the last batch writes nothing (the final status follows the commit).
            const batchNumber = start / ISSUANCE_IMPORT_BATCH_SIZE;
            const isLast = status.processed === cache.entries.length;
            if (batchNumber % RM_PROGRESS_EVERY === 0 && !isLast) {
                await writeIssuanceImportStatus(importId, actorEmail, {
                    type,
                    status: { ...emptyStatus(importId, cache.entries.length), processed: status.processed },
                });
            }
        }
    }, RM_JOB_TRANSACTION);
};

const runItemIssuanceImportJob = async (job: Pick<Job<ItemIssuanceImportJobPayload>, "data">): Promise<ResponseItemIssuanceImportStatusDTO> => {
    const { import_id, type, actorEmail } = ItemIssuanceImportJobPayloadSchema.parse(job.data);
    // BR3: the plain pre-check comes first, so the mode reason wins over any other failure. The gate inside the transaction decides.
    if (type === "RM") await assertRmIssuanceEnabledPlain(prisma);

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
        const status = emptyStatus(import_id, cache.entries.length);
        await writeIssuanceImportStatus(import_id, actorEmail, { type, status });

        const run: Run = { importId: import_id, type, actorEmail, cache };
        if (type === "RM") await runInOneTransaction(run, status);
        else await runPerBatch(run, status);

        status.state = "completed";
        await writeIssuanceImportStatus(import_id, actorEmail, { type, status });
        return status;
    } finally {
        await redisClient.eval(RELEASE_LOCK, 1, lock, token);
    }
};

// J05: a mode rejection is final. BullMQ must not retry it, and the final-failure handler writes `failed_code`.
const toFinalFailure = (error: unknown): unknown =>
    error instanceof ConflictError && error.code === RM_ISSUANCE_DISABLED ? new UnrecoverableError(RM_ISSUANCE_DISABLED) : error;

export const processItemIssuanceImportJob = async (job: Pick<Job<ItemIssuanceImportJobPayload>, "data">): Promise<ResponseItemIssuanceImportStatusDTO> => {
    try {
        return await runItemIssuanceImportJob(job);
    } catch (error) {
        throw toFinalFailure(error);
    }
};

type FailedJob = Pick<Job<ItemIssuanceImportJobPayload>, "data" | "attemptsMade" | "opts" | "failedReason">;

const isModeRejection = (job: FailedJob, error: Error): boolean =>
    error.message === RM_ISSUANCE_DISABLED || job.failedReason === RM_ISSUANCE_DISABLED;

// A mode rejection is final at the first attempt; any other failure is final after the last attempt.
// E04: the status holds a fixed reason, never the raw error. `failed_code` is the code of a mode rejection, else null.
// A failed RM job rolled back as a whole, so its status shows no partial progress.
export const recordItemIssuanceImportFailure = async (job: FailedJob, error: Error): Promise<void> => {
    const mode = isModeRejection(job, error);
    if (!mode && job.attemptsMade < (job.opts.attempts ?? 1)) return;
    try {
        const payload = ItemIssuanceImportJobPayloadSchema.parse(job.data);
        const stored = await readIssuanceImportStatus(payload.import_id, payload.actorEmail);
        if (!stored) return;
        const rolledBack = stored.type === "RM" ? { processed: 0, written: 0, unchanged: 0, skipped_locked: 0, failed: 0, warnings: [] } : {};
        await writeIssuanceImportStatus(payload.import_id, payload.actorEmail, {
            ...stored,
            status: {
                ...stored.status,
                ...rolledBack,
                state: "failed",
                failed_reason: mode ? MODE_FAILED_REASON : FAILED_REASON,
                failed_code: mode ? RM_ISSUANCE_DISABLED : null,
            },
        });
    } catch (writeError) {
        logger.error("Item issuance import: failed to record the final failure", {
            error: writeError instanceof Error ? writeError.message : String(writeError),
            cause: error.message,
        });
    }
};

export const createItemIssuanceImportWorker = () => {
    const worker = new Worker<ItemIssuanceImportJobPayload, ResponseItemIssuanceImportStatusDTO>(
        QUEUES.ITEM_ISSUANCE_IMPORT,
        async (job) => processItemIssuanceImportJob(job),
        { connection: bullConnection, concurrency: 1, lockDuration: 60_000 },
    );

    worker.on("error", (error) => {
        logger.error(`Worker error on queue '${QUEUES.ITEM_ISSUANCE_IMPORT}'`, { error: error.message });
    });

    worker.on("failed", async (job, error) => {
        if (job) await recordItemIssuanceImportFailure(job, error);
    });

    return worker;
};
