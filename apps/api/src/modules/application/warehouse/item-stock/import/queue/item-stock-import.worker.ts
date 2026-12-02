import prisma from "../../../../../../config/prisma.js";
import { ImportCacheService } from "../../../../../../lib/utils/import.cache.js";
import {
    buildItemStockImportRequestHash,
    chunkItemStockImportRows,
    runItemStockImportChunk,
    type ItemStockImportChunkContext,
    type ItemStockImportChunkRow,
} from "../import-chunk.shared.js";
import { ITEM_STOCK_IMPORT_PREVIEW_PREFIX, ITEM_STOCK_IMPORT_TTL_SECONDS, readItemStockImportPreview } from "../import-preview.shared.js";
import {
    deleteItemStockImportKeyIfValue,
    itemStockImportLockKey,
    renewItemStockImportLock,
    takeItemStockImportLock,
    writeItemStockImportStatus,
} from "../import-state.shared.js";
import {
    ItemStockImportJobPayloadSchema,
    type ItemStockImportCachedEntryDTO,
    type ItemStockImportPreviewCacheDTO,
    type ItemStockImportStatusCacheDTO,
} from "../import.schema.js";

// The worker of the item stock import "Saldo Awal" (docs/modules/warehouse/item-stock/flow.md → Import (S7d) → Steps →
// Worker attempt, Chunk). T10 holds the processor and the chunk loop. The retry and failure mapping, the `failed`
// handler, and the Worker object follow in T11. The processor repeats every check of the preview under its locks (AB17).

type ImportJob = { data: unknown };
type StatusRow = ItemStockImportStatusCacheDTO["rows"][number];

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

/**
 * One attempt of an import job. It parses the payload first (J06), reads the stored preview with the owner email, takes
 * or confirms the Redis lock, resets the counts to the baseline, and runs the chunks of 500 valid rows (BR44, BR45).
 * Each chunk is one transaction. After its commit the status is written and the lock renewed, outside the transaction.
 */
export const processItemStockImportJob = async (job: ImportJob): Promise<{ posted: number; skipped: number; failed: number }> => {
    const payload = ItemStockImportJobPayloadSchema.parse(job.data);
    const cache = await readItemStockImportPreview(payload.import_id, payload.actor_email);
    if (!cache || cache.type !== payload.type) throw new Error("Preview of the item stock import not found");

    // A lock of another import is a retryable error: the backoff gives that import time to end (BR45).
    const lockKey = itemStockImportLockKey(payload.type, cache.warehouse.id);
    if ((await takeItemStockImportLock(lockKey, payload.import_id)) === "HELD") {
        throw new Error("Another item stock import holds the lock of this Warehouse");
    }
    await ImportCacheService.extendTTL(ITEM_STOCK_IMPORT_PREVIEW_PREFIX, payload.import_id, ITEM_STOCK_IMPORT_TTL_SECONDS);

    const { counts, rows: reasons } = baselineOf(cache.entries);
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
    await deleteItemStockImportKeyIfValue(lockKey, payload.import_id);
    return { posted: counts.posted, skipped: counts.skipped, failed: counts.failed };
};
