import type { Prisma } from "@prisma/client";
import { ConflictError } from "../../../../../lib/errors.js";
import { hashRequest } from "../../../../../lib/idempotency.js";
import {
    lockItemStockItems,
    lockItemStockWarehouse,
    postItemStockEntries,
    type ItemStockEntry,
} from "../../../../../lib/item-stock-ledger.js";
import { ITEM_STOCK_IMPORT_ROW_TEXT } from "./import-messages.shared.js";
import { findItemIdsWithStock } from "./import-preview.shared.js";

// One chunk of the item stock import (docs/modules/warehouse/item-stock/flow.md → Import (S7d) → Steps → Chunk, Retry
// order, Request hash). The worker opens the transaction and calls `runItemStockImportChunk` inside it. This file takes
// the transaction client as an argument and never imports `config/prisma`. It never edits the ledger: it only calls it.

// Backend constants (data.md → Import state). The namespace is a fixed literal: a test pins it, because a change would
// give every retry a new key and double-post the rows of an import in flight.
export const ITEM_STOCK_IMPORT_KEY_NAMESPACE = "cbef5ce6-39a0-4e1e-acac-c3f63db2167a";
export const ITEM_STOCK_IMPORT_CHUNK_SIZE = 500;
export const ITEM_STOCK_IMPORT_IDEMPOTENCY_SCOPE = "ITEM_STOCK_IMPORT";
export const ITEM_STOCK_IMPORT_REASON = "Impor saldo awal";

/** The valid rows of the preview in file order, 500 per chunk. The list is the same in every attempt. */
export const chunkItemStockImportRows = <T>(rows: readonly T[]): T[][] => {
    const chunks: T[][] = [];
    for (let start = 0; start < rows.length; start += ITEM_STOCK_IMPORT_CHUNK_SIZE) {
        chunks.push(rows.slice(start, start + ITEM_STOCK_IMPORT_CHUNK_SIZE));
    }
    return chunks;
};

/** The movement key of one row: the UUIDv5 of the import id and the item, in lower case (flow.md → Request hash). */
export const itemStockImportRowKey = (importId: string, itemId: string): string =>
    Bun.randomUUIDv5(`${importId}:${itemId}`, ITEM_STOCK_IMPORT_KEY_NAMESPACE).toLowerCase();

/** One hash for every chunk and every retry of an import. The fingerprint holds the content of the preview (S7d-2). */
export const buildItemStockImportRequestHash = (importId: string, type: "FG" | "RM", warehouseId: string, fingerprint: string): string =>
    hashRequest(["item-stock-import", importId, type, warehouseId, fingerprint]);

export type ItemStockImportChunkRow = { row_number: number; sku: string; item_id: string; qty: number };
export type ItemStockImportChunkReason = { row_number: number; sku: string; message: string };
export type ItemStockImportChunkContext = {
    importId: string;
    type: "FG" | "RM";
    warehouseId: string;
    actorEmail: string;
    requestHash: string;
};
export type ItemStockImportChunkResult = {
    posted: number;
    skipped: ItemStockImportChunkReason[];
    failed: ItemStockImportChunkReason[];
};

const reasonOf = (row: ItemStockImportChunkRow, message: string): ItemStockImportChunkReason => ({
    row_number: row.row_number,
    sku: row.sku,
    message,
});

/**
 * The key lookup (steps a and d): rows that already have a movement of this import. It reads the stored request hash with
 * each key and takes no lock. A stored hash equal to this import's hash is a posted row, whatever the Warehouse, the item,
 * or the stock is now. Another hash is IDEMPOTENCY_CONFLICT and the row never posts (the key alone is no proof of the content).
 */
const splitByStoredKey = async (
    tx: Prisma.TransactionClient,
    rows: ItemStockImportChunkRow[],
    context: ItemStockImportChunkContext,
): Promise<{ stored: ItemStockImportChunkRow[]; remaining: ItemStockImportChunkRow[] }> => {
    if (rows.length === 0) return { stored: [], remaining: [] };
    const keyOf = (row: ItemStockImportChunkRow) => itemStockImportRowKey(context.importId, row.item_id);
    const found = await tx.itemStockMovement.findMany({
        where: { idempotency_scope: ITEM_STOCK_IMPORT_IDEMPOTENCY_SCOPE, idempotency_key: { in: rows.map(keyOf) } },
        select: { idempotency_key: true, request_hash: true },
    });
    const hashByKey = new Map(found.map((movement) => [movement.idempotency_key, movement.request_hash]));
    const stored: ItemStockImportChunkRow[] = [];
    const remaining: ItemStockImportChunkRow[] = [];
    for (const row of rows) {
        const hash = hashByKey.get(keyOf(row));
        if (hash === undefined) remaining.push(row);
        else if (hash === context.requestHash) stored.push(row);
        else throw new ConflictError("Kunci idempotensi sudah dipakai untuk permintaan lain", "IDEMPOTENCY_CONFLICT");
    }
    return { stored, remaining };
};

/**
 * Runs one chunk inside the caller's transaction, in this order (N3):
 * (a) the key lookup, no lock, (b) the Warehouse `FOR SHARE` and its role, (c) the items `FOR UPDATE` in id order,
 * (d) the key lookup again under the locks, (e) the BR43 query, (f) one `postItemStockEntries` call.
 * The caller commits, then writes the status and renews the lock outside the transaction. A failed or skipped row
 * never rolls back its chunk neighbors (BR46).
 */
export const runItemStockImportChunk = async (
    tx: Prisma.TransactionClient,
    rows: ItemStockImportChunkRow[],
    context: ItemStockImportChunkContext,
): Promise<ItemStockImportChunkResult> => {
    const result: ItemStockImportChunkResult = { posted: 0, skipped: [], failed: [] };

    // (a) A row that an earlier attempt posted leaves the chunk before any other check, also after the Warehouse turned unusable.
    const first = await splitByStoredKey(tx, rows, context);
    result.posted += first.stored.length;
    if (first.remaining.length === 0) return result;

    // (b) The Warehouse state is read after the wait of the lock. Adjust has the same polarity (stock.service.ts).
    const warehouse = await lockItemStockWarehouse(tx, context.warehouseId);
    if (!warehouse || warehouse.deleted_at !== null || warehouse.stock_role !== "STANDARD") {
        result.failed.push(...first.remaining.map((row) => reasonOf(row, ITEM_STOCK_IMPORT_ROW_TEXT.WAREHOUSE_UNUSABLE)));
        return result;
    }

    // (c) One statement for the chunk, in id order, the same order as the item import batch. `deleted_at` is read after the wait.
    const items = await lockItemStockItems(tx, first.remaining.map((row) => row.item_id));
    const itemById = new Map(items.map((item) => [item.id, item]));
    const live: ItemStockImportChunkRow[] = [];
    for (const row of first.remaining) {
        const item = itemById.get(row.item_id);
        if (!item || item.type !== context.type) result.failed.push(reasonOf(row, ITEM_STOCK_IMPORT_ROW_TEXT.SKU_UNKNOWN));
        else if (item.deleted_at !== null) result.failed.push(reasonOf(row, ITEM_STOCK_IMPORT_ROW_TEXT.ITEM_IN_TRASH));
        else live.push(row);
    }

    // (d) The same lookup under the locks: a second worker of this import may have posted a row between (a) and the locks.
    const second = await splitByStoredKey(tx, live, context);
    result.posted += second.stored.length;

    // (e) BR43 again under the locks. A hit is a skip (AC69). Rows of this import left the input at (a) and (d).
    const withStock = await findItemIdsWithStock(tx, context.warehouseId, second.remaining.map((row) => row.item_id));
    const postable: ItemStockImportChunkRow[] = [];
    for (const row of second.remaining) {
        if (withStock.has(row.item_id)) result.skipped.push(reasonOf(row, ITEM_STOCK_IMPORT_ROW_TEXT.ITEM_HAS_STOCK));
        else postable.push(row);
    }
    if (postable.length === 0) return result;

    // (f) One posting call per chunk (D09). The ledger sets `created_at` with the database clock at the insert (BR44).
    const entries: ItemStockEntry[] = postable.map((row) => ({
        item_id: row.item_id,
        item_type: context.type,
        warehouse_id: context.warehouseId,
        stock_condition: "GOOD",
        delta: row.qty,
        idempotency_key: itemStockImportRowKey(context.importId, row.item_id),
    }));
    await postItemStockEntries(tx, entries, {
        posting_group_id: context.importId,
        actor: context.actorEmail,
        reason: ITEM_STOCK_IMPORT_REASON,
        idempotency: { scope: ITEM_STOCK_IMPORT_IDEMPOTENCY_SCOPE, request_hash: context.requestHash },
    });
    result.posted += postable.length;
    return result;
};
