import { UnrecoverableError, Worker, type Job } from "bullmq";
import prisma from "../../../../../../config/prisma.js";
import { bullConnection, QUEUES } from "../../../../../../config/queue.js";
import { logActivityFor } from "../../../../../../lib/activity-logger.js";
import { AppError } from "../../../../../../lib/errors.js";
import type { ItemStockInsufficientDetail } from "../../../../../../lib/item-stock-ledger.js";
import { logger } from "../../../../../../lib/logger.js";
import { isPrismaUniqueError } from "../../../../../../lib/prisma-errors.js";
import { ITEM_STOCK_SALES_IMPORT_ROW_TEXT, readItemStockSalesImportPreview } from "../outlet-sales-preview.shared.js";
import { failedRowOf, postSalesImport, SALES_IMPORT_TRANSACTION, SalesImportRefusal } from "../outlet-sales-post.shared.js";
import { readItemStockSalesImportStatus, writeItemStockSalesImportStatus, writeItemStockSalesImportStatusUnlessDone } from "../outlet-sales-state.shared.js";
import {
    ITEM_STOCK_SALES_IMPORT_FAILED_REASON,
    ItemStockSalesImportJobPayloadSchema,
    type ItemStockSalesImportFailedReason,
    type ItemStockSalesImportJobPayloadDTO,
    type ItemStockSalesImportPreviewCacheDTO,
    type ResponseItemStockSalesImportFailedRowDTO,
} from "../outlet-sales.schema.js";

// The worker of the S7g sales import (docs/modules/warehouse/item-stock/flow.md → S7g → Execute). One attempt posts the whole file in one
// transaction or nothing (A42). A known business outcome (stock, an outlet, an item, or an outlet and date taken) ends the job with
// FAILED and no retry: a retry would meet it again. A transient error throws, so BullMQ retries it (J05); an attempt that runs again
// after the commit finds the header of its import id and answers DONE (J03). The processor parses the payload first (J06).

// A real `Job` fits this shape. `attemptsMade` counts the attempts that finished before this one.
type SalesImportJob = { data: unknown } & Partial<Pick<Job, "attemptsMade" | "opts">>;
export type ItemStockSalesImportJobResult = { state: "DONE" | "FAILED"; slug?: string };

const PAYLOAD_INVALID = "ITEM_STOCK_SALES_IMPORT_PAYLOAD_INVALID";
// Defects, not transient states: a quantity that the ledger refuses ends the job at once.
const UNRECOVERABLE_CODES: ReadonlySet<string> = new Set(["STOCK_QTY_INVALID", "STOCK_QTY_OUT_OF_RANGE"]);

const done = (slug: string) => ({ state: "DONE" as const, failed_reason: null, failed_rows: [], slug });
const failed = (reason: ItemStockSalesImportFailedReason, rows: ResponseItemStockSalesImportFailedRowDTO[] = []) =>
    ({ state: "FAILED" as const, failed_reason: reason, failed_rows: rows, slug: null });

// The rows that the ledger refused: each detail names its row by `path[0]`, the index of the VALID entry (outlet-sales-post.shared.ts).
const insufficientRows = (cache: ItemStockSalesImportPreviewCacheDTO, details: ItemStockInsufficientDetail[]): ResponseItemStockSalesImportFailedRowDTO[] => {
    const valid = cache.entries.filter((entry) => entry.result === "VALID");
    return details.flatMap((detail) => {
        const entry = typeof detail.path?.[0] === "number" ? valid[detail.path[0]] : undefined;
        return entry ? [failedRowOf(entry, ITEM_STOCK_SALES_IMPORT_ROW_TEXT.SHORTAGE(detail.on_hand_qty))] : [];
    }).sort((left, right) => left.row_number - right.row_number);
};

const detailsOf = (error: unknown): ItemStockInsufficientDetail[] | null => {
    if (!(error instanceof AppError) || error.code !== "STOCK_INSUFFICIENT") return null;
    const details = (error as { details?: unknown }).details;
    return Array.isArray(details) ? (details as ItemStockInsufficientDetail[]) : [];
};

// A P2002 of the header is the partial unique index of an outlet and a sales date (BR92). The transaction is rolled back; one read names
// the outlets that another import holds. No outlet found means another cause: the caller rethrows the error, so BullMQ retries.
const duplicateRefusal = async (cache: ItemStockSalesImportPreviewCacheDTO): Promise<SalesImportRefusal | null> => {
    const valid = cache.entries.filter((entry) => entry.result === "VALID" && entry.outlet_id !== null);
    const taken = await prisma.itemStockSalesImportOutlet.findMany({
        where: {
            sales_date: new Date(`${cache.sales_date}T00:00:00.000Z`),
            is_active: true,
            outlet_id: { in: [...new Set(valid.map((entry) => entry.outlet_id!))] },
        },
        select: { outlet_id: true, sales_import: { select: { document_number: true } } },
    });
    if (taken.length === 0) return null;
    const documentOf = new Map(taken.map((row) => [row.outlet_id, row.sales_import.document_number]));
    return new SalesImportRefusal(ITEM_STOCK_SALES_IMPORT_FAILED_REASON.SALES_IMPORT_DUPLICATE, valid.flatMap((entry) => {
        const documentNumber = documentOf.get(entry.outlet_id!);
        return documentNumber === undefined ? [] : [failedRowOf(entry, ITEM_STOCK_SALES_IMPORT_ROW_TEXT.ALREADY_IMPORTED(cache.sales_date, documentNumber))];
    }));
};

/**
 * One attempt of an import job. It parses the payload first (J06); a header of the import id (an attempt after the commit) answers DONE
 * again; a missing preview ends FAILED. Then one transaction posts the file (outlet-sales-post.shared.ts). The status and the activity
 * log are written after the commit, outside the transaction.
 */
export const processItemStockSalesImportJob = async (job: SalesImportJob): Promise<ItemStockSalesImportJobResult> => {
    const parsed = ItemStockSalesImportJobPayloadSchema.safeParse(job.data);
    if (!parsed.success) throw new UnrecoverableError(PAYLOAD_INVALID);
    const { import_id: importId, actor_email: actor } = parsed.data;

    const existing = await prisma.itemStockSalesImport.findUnique({ where: { id: importId }, select: { slug: true } });
    if (existing) {
        await writeItemStockSalesImportStatus(importId, actor, done(existing.slug));
        return { state: "DONE", slug: existing.slug };
    }
    const cache = await readItemStockSalesImportPreview(importId, actor);
    if (!cache) {
        await writeItemStockSalesImportStatusUnlessDone(importId, actor, failed(ITEM_STOCK_SALES_IMPORT_FAILED_REASON.IMPORT_PREVIEW_EXPIRED));
        return { state: "FAILED" };
    }
    // A second processor of one job (a stalled-job restart) can pass the header check above while the first one commits: RUNNING never replaces DONE.
    await writeItemStockSalesImportStatusUnlessDone(importId, actor, { state: "RUNNING", failed_reason: null, failed_rows: [], slug: null });

    let refusal: SalesImportRefusal | null = null;
    try {
        const posted = await prisma.$transaction((tx) => postSalesImport(tx, cache, actor), SALES_IMPORT_TRANSACTION);
        await writeItemStockSalesImportStatus(importId, actor, done(posted.slug));
        await logActivityFor(actor, "CREATE",
            `Posted item stock sales import ${posted.documentNumber} (${posted.slug}) ${cache.sales_date}: ${posted.lineCount} rows, ${posted.outletCount} outlets`);
        return { state: "DONE", slug: posted.slug };
    } catch (error) {
        const details = detailsOf(error);
        if (error instanceof SalesImportRefusal) refusal = error;
        else if (details !== null) refusal = new SalesImportRefusal(ITEM_STOCK_SALES_IMPORT_FAILED_REASON.STOCK_INSUFFICIENT, insufficientRows(cache, details));
        else if (isPrismaUniqueError(error)) {
            // A header of this import id means another processor of the same job posted it first (a stalled-job restart): the import is
            // posted, so this run replays DONE (flow.md → S7g Execute step 2). Only another import that holds the outlet is a duplicate.
            const posted = await prisma.itemStockSalesImport.findUnique({ where: { id: importId }, select: { slug: true } });
            if (posted) {
                await writeItemStockSalesImportStatus(importId, actor, done(posted.slug));
                return { state: "DONE", slug: posted.slug };
            }
            refusal = await duplicateRefusal(cache);
        }
        if (refusal === null) throw error instanceof AppError && UNRECOVERABLE_CODES.has(error.code) ? new UnrecoverableError(error.code) : error;
    }
    await writeItemStockSalesImportStatusUnlessDone(importId, actor, failed(refusal.reason, refusal.rows));
    return { state: "FAILED" };
};

// The handler parses `data` again (J06), so it takes it as unknown. A real `Job` fits this shape.
type FailedJob = { data: unknown } & Pick<Job, "attemptsMade" | "opts">;

// An unrecoverable error is final at the attempt it happens in. Any other error is final after the last attempt.
const isFinalFailure = (job: FailedJob, error: Error): boolean =>
    error instanceof UnrecoverableError || error.name === "UnrecoverableError" || job.attemptsMade >= (job.opts.attempts ?? 1);

/**
 * The `failed` handler. After the final attempt it writes `FAILED` with the fixed reason `IMPORT_FAILED` (E04, never the raw error) when
 * the import has a status that is not DONE. The transaction is atomic, so a failed import has posted nothing. An attempt that will retry writes nothing.
 */
export const recordItemStockSalesImportFailure = async (job: FailedJob, error: Error): Promise<void> => {
    if (!isFinalFailure(job, error)) return;
    const parsed = ItemStockSalesImportJobPayloadSchema.safeParse(job.data);
    if (!parsed.success) {
        logger.error("Item stock sales import: failed job has an invalid payload", { cause: error.message });
        return;
    }
    const { import_id: importId, actor_email: actor } = parsed.data;
    try {
        const stored = await readItemStockSalesImportStatus(importId, actor);
        if (stored && stored.state !== "DONE") {
            await writeItemStockSalesImportStatusUnlessDone(importId, actor, failed(ITEM_STOCK_SALES_IMPORT_FAILED_REASON.IMPORT_FAILED));
        }
    } catch (writeError) {
        logger.error("Item stock sales import: failed to record the final failure", {
            error: writeError instanceof Error ? writeError.message : String(writeError),
            cause: error.message,
        });
    }
};

/** The worker of the queue. One job at a time (`concurrency` 1); BullMQ renews the lock of a job that runs one long transaction. */
export const createItemStockSalesImportWorker = (): Worker<ItemStockSalesImportJobPayloadDTO, ItemStockSalesImportJobResult> => {
    const worker = new Worker<ItemStockSalesImportJobPayloadDTO, ItemStockSalesImportJobResult>(
        QUEUES.ITEM_STOCK_SALES_IMPORT,
        (job) => processItemStockSalesImportJob(job),
        { connection: bullConnection, concurrency: 1, lockDuration: 60_000 },
    );
    // `attachWorkerLogging` in src/worker.ts logs the `error` and `failed` events; this listener writes the final status.
    worker.on("failed", async (job, error) => {
        if (job) await recordItemStockSalesImportFailure(job, error);
    });
    return worker;
};
