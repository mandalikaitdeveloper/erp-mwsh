import { UnrecoverableError, Worker, type Job } from "bullmq";
import prisma from "../../../../../../config/prisma.js";
import { bullConnection, QUEUES } from "../../../../../../config/queue.js";
import { AppError } from "../../../../../../lib/errors.js";
import { logger } from "../../../../../../lib/logger.js";
import { ImportCacheService } from "../../../../../../lib/utils/import.cache.js";
import { ITEM_STOCK_IMPORT_FAILED_TEXT, ITEM_STOCK_IMPORT_FROZEN_FAILED_TEXT } from "../import-messages.shared.js";
import {
    buildItemStockImportRequestHash,
    chunkItemStockImportRows,
    runItemStockImportChunk,
    type ItemStockImportChunkContext,
    type ItemStockImportChunkRow,
} from "../import-chunk.shared.js";
import {
    buildItemStockImportFingerprint,
    ITEM_STOCK_IMPORT_PREVIEW_PREFIX,
    ITEM_STOCK_IMPORT_TTL_SECONDS,
    readItemStockImportPreview,
} from "../import-preview.shared.js";
import {
    deleteItemStockImportKeyIfValue,
    itemStockImportLockKey,
    readItemStockImportStatus,
    renewItemStockImportLock,
    takeItemStockImportLock,
    writeItemStockImportStatus,
} from "../import-state.shared.js";
import {
    ItemStockImportJobPayloadSchema,
    type ItemStockImportCachedEntryDTO,
    type ItemStockImportJobPayloadDTO,
    type ItemStockImportPreviewCacheDTO,
    type ItemStockImportStatusCacheDTO,
} from "../import.schema.js";

// The worker of the item stock import "Saldo Awal" (docs/modules/warehouse/item-stock/flow.md → Import (S7d) → Steps →
// Worker attempt, Chunk, Failure). The processor repeats every check of the preview under its locks (AB17). A defect
// ends the job with `UnrecoverableError`; a transient state throws a plain error, so BullMQ retries it (J05). The
// processor frees the Redis lock in a `finally` when the attempt is terminal. The `failed` handler writes the final
// `FAILED` status and frees the lock again as a backstop (the release is idempotent).

// A real `Job` fits this shape. `attemptsMade` counts the attempts that finished before this one.
type ImportJob = { data: unknown } & Partial<Pick<Job, "attemptsMade" | "opts">>;
type StatusRow = ItemStockImportStatusCacheDTO["rows"][number];

// Messages of the `UnrecoverableError` of this worker. The `failed` handler reads the preview one to choose its text.
const PAYLOAD_INVALID = "ITEM_STOCK_IMPORT_PAYLOAD_INVALID";
const PREVIEW_MISSING = "ITEM_STOCK_IMPORT_PREVIEW_MISSING";
const PREVIEW_CHANGED = "ITEM_STOCK_IMPORT_PREVIEW_CHANGED";
const WAREHOUSE_FROZEN = "STOCK_WAREHOUSE_FROZEN";
// Defects, not transient states: another request hash under one key, and a quantity the ledger refuses (flow.md → Failure).
// S7c2 (flow.md → Import worker 4): a freeze that began after the execute ends the job at once. A retry would meet it again.
const UNRECOVERABLE_CODES: ReadonlySet<string> = new Set(["IDEMPOTENCY_CONFLICT", "STOCK_QTY_INVALID", "STOCK_QTY_OUT_OF_RANGE", WAREHOUSE_FROZEN]);

/**
 * Maps the error of an attempt. A defect becomes `UnrecoverableError` with its code. A database timeout,
 * `STOCK_POSTING_CONFLICT`, a lock of another import, and any other error stay as they are, so BullMQ retries them.
 */
export const toItemStockImportFailure = (error: unknown): unknown => {
    if (error instanceof UnrecoverableError) return error;
    if (error instanceof AppError && UNRECOVERABLE_CODES.has(error.code)) return new UnrecoverableError(error.code);
    return error;
};

// One transaction per chunk of 500 rows, with explicit waits (D03).
const CHUNK_TRANSACTION = { maxWait: 10_000, timeout: 60_000 } as const;

type Counts = { posted: number; skipped: number; failed: number; processed: number };

// The baseline of each attempt: `skipped` and `failed` are the preview rows that are not VALID, `posted` is 0. A retry
// starts from it again, so the counts describe one run of the whole file and never add a row twice (flow.md → Retry order).
const baselineOf = (entries: ItemStockImportCachedEntryDTO[]): { counts: Counts; rows: StatusRow[] } => {
    const rows: StatusRow[] = [];
    let skipped = 0;
    let failed = 0;
    for (const entry of entries) {
        if (entry.result === "SKIPPED") {
            skipped += 1;
            // The empty-QTY skip has no reason and no row in `rows[]` (api.md → Import counts).
            if (entry.message !== null) rows.push({ row_number: entry.row_number, sku: entry.sku, result: "SKIPPED", message: entry.message });
        } else if (entry.result === "ERROR") {
            failed += 1;
            rows.push({ row_number: entry.row_number, sku: entry.sku, result: "FAILED", message: entry.message ?? "" });
        }
    }
    return { counts: { posted: 0, skipped, failed, processed: skipped + failed }, rows };
};

const validRowsOf = (cache: ItemStockImportPreviewCacheDTO): ItemStockImportChunkRow[] =>
    cache.entries.flatMap((entry) =>
        entry.result === "VALID" && entry.item_id !== null && entry.qty !== null
            ? [{ row_number: entry.row_number, sku: entry.sku, item_id: entry.item_id, qty: entry.qty }]
            : []);

// The counts and the rows of the attempt that threw, so the `failed` handler can keep them in the final status. The
// processor sets them on the error it throws; BullMQ hands the same error object to the `failed` event.
type AttemptRecord = { counts: Counts; rows: StatusRow[] };
const ATTEMPT_OF_ERROR = new WeakMap<object, AttemptRecord>();

// What one attempt shares with its `finally`: the counts, and the lock it may own. The key is set before the lock is
// taken. The release is a compare-and-delete, so a lock of another import is never deleted.
type AttemptState = { record: AttemptRecord | null; lock: { key: string; importId: string } | null };

// The last allowed attempt: BullMQ counts the attempts that finished before this one. A job without attempt data is one attempt.
const isLastAttempt = (job: ImportJob): boolean => (job.attemptsMade ?? 0) + 1 >= (job.opts?.attempts ?? 1);

const releaseAttemptLock = async (lock: AttemptState["lock"]): Promise<void> => {
    if (!lock) return;
    try {
        await deleteItemStockImportKeyIfValue(lock.key, lock.importId);
    } catch (releaseError) {
        // A failed release must not hide the result or the error of the attempt. The lock TTL frees it.
        logger.error("Item stock import: failed to free the lock", {
            error: releaseError instanceof Error ? releaseError.message : String(releaseError),
        });
    }
};

/**
 * One attempt of an import job. It parses the payload first (J06), reads the stored preview with the owner email, checks
 * its fingerprint, takes or confirms the Redis lock, resets the counts to the baseline, and runs the chunks of 500 valid
 * rows (BR44, BR45). Each chunk is one transaction. After its commit the status is written and the lock renewed,
 * outside the transaction. A terminal attempt frees the lock in a `finally`: a success, an `UnrecoverableError`, or the
 * last allowed attempt. A retryable error before the last attempt keeps the lock, so no other import starts during the
 * backoff (BR45).
 */
export const processItemStockImportJob = async (job: ImportJob): Promise<{ posted: number; skipped: number; failed: number }> => {
    const attempt: AttemptState = { record: null, lock: null };
    let terminal = true;
    try {
        return await runItemStockImportAttempt(job, attempt);
    } catch (error) {
        const failure = toItemStockImportFailure(error);
        if (attempt.record && typeof failure === "object" && failure !== null) ATTEMPT_OF_ERROR.set(failure, attempt.record);
        terminal = failure instanceof UnrecoverableError || isLastAttempt(job);
        throw failure;
    } finally {
        if (terminal) await releaseAttemptLock(attempt.lock);
    }
};

const runItemStockImportAttempt = async (
    job: ImportJob,
    attempt: AttemptState,
): Promise<{ posted: number; skipped: number; failed: number }> => {
    const parsed = ItemStockImportJobPayloadSchema.safeParse(job.data);
    if (!parsed.success) throw new UnrecoverableError(PAYLOAD_INVALID);
    const payload = parsed.data;
    const cache = await readItemStockImportPreview(payload.import_id, payload.actor_email);
    if (!cache || cache.type !== payload.type) throw new UnrecoverableError(PREVIEW_MISSING);
    // The fingerprint binds the content of the preview to the request hash of every row (S7d-2). A preview that changed
    // after the fingerprint is a defect: nothing posts.
    if (buildItemStockImportFingerprint(cache.entries) !== cache.fingerprint) throw new UnrecoverableError(PREVIEW_CHANGED);

    // A lock of another import is a retryable error: the backoff gives that import time to end (BR45).
    const lockKey = itemStockImportLockKey(payload.type, cache.warehouse.id);
    // Set before the take: a terminal attempt frees the lock in the `finally` of the processor, by compare-and-delete.
    attempt.lock = { key: lockKey, importId: payload.import_id };
    if ((await takeItemStockImportLock(lockKey, payload.import_id)) === "HELD") {
        throw new Error("Another item stock import holds the lock of this Warehouse");
    }
    await ImportCacheService.extendTTL(ITEM_STOCK_IMPORT_PREVIEW_PREFIX, payload.import_id, ITEM_STOCK_IMPORT_TTL_SECONDS);

    const { counts, rows: reasons } = baselineOf(cache.entries);
    attempt.record = { counts, rows: reasons };
    const total = cache.entries.length;
    const running = (): ItemStockImportStatusCacheDTO => ({
        type: payload.type, state: "RUNNING", total, ...counts, failed_reason: null, rows: [],
    });
    await writeItemStockImportStatus(payload.import_id, payload.actor_email, running());

    const context: ItemStockImportChunkContext = {
        importId: payload.import_id,
        type: payload.type,
        warehouseId: cache.warehouse.id,
        actorEmail: payload.actor_email,
        requestHash: buildItemStockImportRequestHash(payload.import_id, payload.type, cache.warehouse.id, cache.fingerprint),
    };
    // The loop never ends early: every chunk starts with the key lookup, also after the Warehouse turned unusable.
    for (const chunk of chunkItemStockImportRows(validRowsOf(cache))) {
        const result = await prisma.$transaction((tx) => runItemStockImportChunk(tx, chunk, context), CHUNK_TRANSACTION);
        counts.posted += result.posted;
        counts.skipped += result.skipped.length;
        counts.failed += result.failed.length;
        counts.processed += chunk.length;
        reasons.push(
            ...result.skipped.map((row): StatusRow => ({ ...row, result: "SKIPPED" })),
            ...result.failed.map((row): StatusRow => ({ ...row, result: "FAILED" })),
        );
        await writeItemStockImportStatus(payload.import_id, payload.actor_email, running());
        await renewItemStockImportLock(lockKey, payload.import_id);
    }

    reasons.sort((left, right) => left.row_number - right.row_number);
    await writeItemStockImportStatus(payload.import_id, payload.actor_email, {
        type: payload.type, state: "DONE", total, ...counts, failed_reason: null, rows: reasons,
    });
    return { posted: counts.posted, skipped: counts.skipped, failed: counts.failed };
};

// The handler parses `data` again (J06), so it takes it as unknown. A real `Job` fits this shape.
type FailedJob = { data: unknown } & Pick<Job, "attemptsMade" | "opts">;

// An unrecoverable error is final at the attempt it happens in. Any other error is final after the last attempt.
const isFinalFailure = (job: FailedJob, error: Error): boolean =>
    error instanceof UnrecoverableError || error.name === "UnrecoverableError" || job.attemptsMade >= (job.opts.attempts ?? 1);

const failedReasonOf = (error: Error): string =>
    error.message === PREVIEW_MISSING ? ITEM_STOCK_IMPORT_FAILED_TEXT.PREVIEW_EXPIRED
    : error.message === WAREHOUSE_FROZEN ? ITEM_STOCK_IMPORT_FROZEN_FAILED_TEXT
    : ITEM_STOCK_IMPORT_FAILED_TEXT.GENERIC;

/**
 * The `failed` handler (flow.md → Failure). After the final attempt it writes `FAILED` with the fixed `failed_reason`
 * (E04, never the raw error), keeps the skipped and failed counts and the rows of the last attempt, sets `posted` to the
 * count of the movements of the import, and frees the lock by compare-and-delete (L364). The processor already freed
 * it in its `finally`; this release is the idempotent backstop. The chunks that committed stay posted. An attempt that
 * will retry writes nothing and keeps its lock: the lock TTL of 15 minutes frees it if no worker comes back.
 */
export const recordItemStockImportFailure = async (job: FailedJob, error: Error): Promise<void> => {
    if (!isFinalFailure(job, error)) return;
    const parsed = ItemStockImportJobPayloadSchema.safeParse(job.data);
    if (!parsed.success) {
        logger.error("Item stock import: failed job has an invalid payload", { cause: error.message });
        return;
    }
    const payload = parsed.data;
    try {
        const stored = await readItemStockImportStatus(payload.import_id, payload.actor_email);
        if (stored) {
            const attempt = ATTEMPT_OF_ERROR.get(error);
            const counts = attempt?.counts ?? stored;
            // The movements of the import are the truth of `posted`: a chunk that an earlier attempt committed stays posted,
            // also when the last attempt failed before it counted that chunk (CODE review be r1, S5-F1). One indexed count.
            const posted = await prisma.itemStockMovement.count({ where: { posting_group_id: payload.import_id } });
            await writeItemStockImportStatus(payload.import_id, payload.actor_email, {
                type: stored.type,
                state: "FAILED",
                total: stored.total,
                processed: counts.processed - counts.posted + posted,
                posted,
                skipped: counts.skipped,
                failed: counts.failed,
                failed_reason: failedReasonOf(error),
                rows: [...(attempt?.rows ?? [])].sort((left, right) => left.row_number - right.row_number),
            });
        }
    } catch (writeError) {
        logger.error("Item stock import: failed to record the final failure", {
            error: writeError instanceof Error ? writeError.message : String(writeError),
            cause: error.message,
        });
    }
    try {
        // The lock key needs the Warehouse, and only the stored preview names it. A preview that is gone leaves the lock to its TTL.
        const cache = await readItemStockImportPreview(payload.import_id, payload.actor_email);
        if (cache) await deleteItemStockImportKeyIfValue(itemStockImportLockKey(payload.type, cache.warehouse.id), payload.import_id);
    } catch (lockError) {
        logger.error("Item stock import: failed to free the lock", {
            error: lockError instanceof Error ? lockError.message : String(lockError),
            cause: error.message,
        });
    }
};

/** The worker of the queue. One job at a time (`concurrency` 1); the lock duration of 60 s covers one chunk (D03, flow.md → Queue). */
export const createItemStockImportWorker = (): Worker<ItemStockImportJobPayloadDTO, { posted: number; skipped: number; failed: number }> => {
    const worker = new Worker<ItemStockImportJobPayloadDTO, { posted: number; skipped: number; failed: number }>(
        QUEUES.ITEM_STOCK_IMPORT,
        (job) => processItemStockImportJob(job),
        { connection: bullConnection, concurrency: 1, lockDuration: 60_000 },
    );
    // `attachWorkerLogging` in src/worker.ts logs the `error` and `failed` events; this listener writes the final status.
    worker.on("failed", async (job, error) => {
        if (job) await recordItemStockImportFailure(job, error);
    });
    return worker;
};
