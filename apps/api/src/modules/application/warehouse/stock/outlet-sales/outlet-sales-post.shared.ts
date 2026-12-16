import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { lockItemStockItems, lockItemStockOutlets, postItemStockEntries, type ItemStockEntry } from "../../../../../lib/item-stock-ledger.js";
import { jakartaMonthKey } from "../stock-document-date.utils.js";
import { ITEM_STOCK_SALES_IMPORT_ROW_TEXT, sumByOutlet } from "./outlet-sales-preview.shared.js";
import {
    ITEM_STOCK_SALES_IMPORT_FAILED_REASON,
    type ItemStockSalesImportCachedEntryDTO,
    type ItemStockSalesImportFailedReason,
    type ItemStockSalesImportPreviewCacheDTO,
    type ResponseItemStockSalesImportFailedRowDTO,
} from "./outlet-sales.schema.js";

// The posting transaction of the S7g sales import (docs/modules/warehouse/item-stock/flow.md → S7g → Execute, steps 3 to 6). The caller
// opens the interactive transaction and writes the status and the activity log after the commit. A refusal is a known business outcome:
// the caller rolls back and writes FAILED, so nothing posts (A42).

/** A business refusal inside the transaction. It rolls the transaction back; the worker writes FAILED with the reason and the rows. */
export class SalesImportRefusal extends Error {
    constructor(
        public readonly reason: ItemStockSalesImportFailedReason,
        public readonly rows: ResponseItemStockSalesImportFailedRowDTO[],
    ) {
        super(reason);
        this.name = "SalesImportRefusal";
    }
}

export type PostedSalesImport = { slug: string; documentNumber: string; lineCount: number; outletCount: number };

// One interactive transaction for up to 10,000 lines (L380): S7d chunks of 500 run under a 60 s timeout, this one posts all at once.
export const SALES_IMPORT_TRANSACTION = { maxWait: 10_000, timeout: 120_000 } as const;
// A createMany of 10,000 lines has 60,000 bind values; a chunk stays far below the 32,767 limit of one statement.
const LINE_CHUNK = 2_000;
const NUMBER_LOCK = "item_stock_sales_import_number";

type ValidEntry = ItemStockSalesImportCachedEntryDTO & { outlet_id: string; item_id: string; qty: number; kind: "SALE" | "CUSTOMER_RETURN" };

const isValid = (entry: ItemStockSalesImportCachedEntryDTO): entry is ValidEntry =>
    entry.result === "VALID" && entry.outlet_id !== null && entry.item_id !== null && entry.qty !== null && entry.kind !== null;

export const failedRowOf = (entry: ItemStockSalesImportCachedEntryDTO, message: string): ResponseItemStockSalesImportFailedRowDTO =>
    ({ row_number: entry.row_number, outlet_code: entry.outlet_code, sku: entry.sku, message });

const byRow = (rows: ResponseItemStockSalesImportFailedRowDTO[]): ResponseItemStockSalesImportFailedRowDTO[] =>
    [...rows].sort((left, right) => left.row_number - right.row_number);

// The next `IPO-YYYYMM-NNNNN` of the Asia/Jakarta month. An advisory lock of the transaction serializes the allocation, so two imports
// never take one number and a rollback leaves no gap. `StockDocumentSequenceType` has no IPO value (the contract lock did not add one).
const nextDocumentNumber = async (tx: Prisma.TransactionClient, now: Date): Promise<string> => {
    const prefix = `IPO-${jakartaMonthKey(now)}-`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${NUMBER_LOCK}))`;
    const [last] = await tx.$queryRaw<Array<{ document_number: string }>>`
        SELECT document_number FROM item_stock_sales_imports
        WHERE document_number LIKE ${`${prefix}%`}
        ORDER BY document_number DESC LIMIT 1
    `;
    const next = last ? Number(last.document_number.slice(prefix.length)) + 1 : 1;
    if (next > 99_999) throw new RangeError("Monthly sales import number is exhausted");
    return `${prefix}${String(next).padStart(5, "0")}`;
};

// Steps 4: a missing or trashed outlet, an outlet of an integration client (S11), then a missing, trashed, or non-FG item, each with the rows that name it.
const assertLiveTargets = async (tx: Prisma.TransactionClient, valid: ValidEntry[]): Promise<void> => {
    const outlets = new Map((await lockItemStockOutlets(tx, valid.map((entry) => entry.outlet_id))).map((row) => [row.id, row]));
    const badOutlets = valid.filter((entry) => outlets.get(entry.outlet_id)?.deleted_at !== null);
    if (badOutlets.length > 0) {
        throw new SalesImportRefusal(ITEM_STOCK_SALES_IMPORT_FAILED_REASON.STOCK_LOCATION_INVALID, byRow(badOutlets.map((entry) =>
            failedRowOf(entry, outlets.has(entry.outlet_id)
                ? ITEM_STOCK_SALES_IMPORT_ROW_TEXT.OUTLET_IN_TRASH(entry.outlet_code)
                : ITEM_STOCK_SALES_IMPORT_ROW_TEXT.OUTLET_UNKNOWN(entry.outlet_code)))));
    }
    // BR16: read after the share lock, so an assignment that a client save committed first is seen (L381). The job ends FAILED, nothing posts.
    const managed = valid.filter((entry) => outlets.get(entry.outlet_id)?.integration_client_id != null);
    if (managed.length > 0) {
        throw new SalesImportRefusal(ITEM_STOCK_SALES_IMPORT_FAILED_REASON.STOCK_LOCATION_INTEGRATION_MANAGED, byRow(managed.map((entry) =>
            failedRowOf(entry, ITEM_STOCK_SALES_IMPORT_ROW_TEXT.OUTLET_MANAGED))));
    }
    const items = new Map((await lockItemStockItems(tx, valid.map((entry) => entry.item_id))).map((row) => [row.id, row]));
    const badItems = valid.filter((entry) => {
        const item = items.get(entry.item_id);
        return item === undefined || item.deleted_at !== null || item.type !== "FG";
    });
    if (badItems.length > 0) {
        throw new SalesImportRefusal(ITEM_STOCK_SALES_IMPORT_FAILED_REASON.ITEM_INVALID, byRow(badItems.map((entry) => {
            const item = items.get(entry.item_id);
            return failedRowOf(entry, item === undefined ? ITEM_STOCK_SALES_IMPORT_ROW_TEXT.SKU_UNKNOWN(entry.sku)
                : item.deleted_at !== null ? ITEM_STOCK_SALES_IMPORT_ROW_TEXT.ITEM_IN_TRASH(entry.sku)
                : ITEM_STOCK_SALES_IMPORT_ROW_TEXT.SKU_NOT_FG(entry.sku));
        })));
    }
};

const SALE_REASON = "Penjualan outlet";
const RETURN_REASON = "Retur pelanggan outlet";

// Step 5. The ledger context carries one reason, so the sales and the returns are two calls of one posting group; the transaction
// keeps them all or nothing. The `path` of an entry is the index of its row in `valid`, so a refusal names its row.
const postMovements = async (tx: Prisma.TransactionClient, valid: ValidEntry[], importId: string, actor: string): Promise<void> => {
    const entryOf = (entry: ValidEntry, index: number): ItemStockEntry => entry.kind === "SALE"
        ? { item_id: entry.item_id, item_type: "FG", outlet_id: entry.outlet_id, stock_condition: "GOOD", delta: -entry.qty, path: [index] }
        : { item_id: entry.item_id, item_type: "FG", outlet_id: entry.outlet_id, stock_condition: "RETURN", delta: -entry.qty, path: [index] };
    const sales = valid.flatMap((entry, index) => (entry.kind === "SALE" ? [entryOf(entry, index)] : []));
    const returns = valid.flatMap((entry, index) => (entry.kind === "CUSTOMER_RETURN" ? [entryOf(entry, index)] : []));
    // A customer return holds a negative file QTY; the movement is RETURN IN for its absolute value (BR90), which is `-qty`.
    const context = { posting_group_id: importId, actor, sales_import_id: importId };
    if (sales.length > 0) await postItemStockEntries(tx, sales, { ...context, reason: SALE_REASON });
    if (returns.length > 0) await postItemStockEntries(tx, returns, { ...context, reason: RETURN_REASON });
};

/**
 * Posts one preview in the caller's transaction: the header and the outlet rows (a P2002 on the active outlet and date propagates), the
 * locks, the movements, the lines, and `posted_at` from the movement time. A refusal throws `SalesImportRefusal`.
 */
export const postSalesImport = async (
    tx: Prisma.TransactionClient,
    cache: ItemStockSalesImportPreviewCacheDTO,
    actor: string,
    now: Date = new Date(),
): Promise<PostedSalesImport> => {
    const valid = cache.entries.filter(isValid);
    // The route refuses an error row and an empty preview; a preview that reaches the worker with either is a defect, never a post.
    if (valid.length === 0 || cache.entries.some((entry) => entry.result === "ERROR")) {
        throw new SalesImportRefusal(ITEM_STOCK_SALES_IMPORT_FAILED_REASON.IMPORT_FAILED, []);
    }
    const totals = sumByOutlet(valid);
    const salesQty = [...totals.values()].reduce((sum, total) => sum + total.sales_qty, 0);
    const returnQty = [...totals.values()].reduce((sum, total) => sum + total.customer_return_qty, 0);
    const documentNumber = await nextDocumentNumber(tx, now);
    const slug = documentNumber.toLowerCase();

    // Step 3: the partial unique index of (outlet, sales date) serializes two imports of one outlet and date (BR92, AC171).
    await tx.itemStockSalesImport.create({
        data: {
            id: cache.import_id,
            slug,
            document_number: documentNumber,
            sales_date: new Date(`${cache.sales_date}T00:00:00.000Z`),
            original_filename: cache.original_filename,
            outlet_count: totals.size,
            line_count: valid.length,
            sales_qty: salesQty,
            customer_return_qty: returnQty,
            created_by: actor,
            // The placeholder is replaced with the movement time below, in the same transaction.
            posted_at: now,
            outlets: { create: [...totals.keys()].map((outletId) => ({ outlet_id: outletId })) },
        },
        select: { id: true },
    });
    await assertLiveTargets(tx, valid);
    await postMovements(tx, valid, cache.import_id, actor);
    for (let from = 0; from < valid.length; from += LINE_CHUNK) {
        await tx.itemStockSalesImportLine.createMany({
            data: valid.slice(from, from + LINE_CHUNK).map((entry) => ({
                id: randomUUID(),
                import_id: cache.import_id,
                outlet_id: entry.outlet_id,
                item_id: entry.item_id,
                item_type: "FG" as const,
                qty: entry.qty,
            })),
        });
    }
    await tx.$executeRaw`
        UPDATE item_stock_sales_imports
        SET posted_at = (SELECT min(created_at) FROM item_stock_movements WHERE sales_import_id = ${cache.import_id})
        WHERE id = ${cache.import_id}
    `;
    return { slug, documentNumber, lineCount: valid.length, outletCount: totals.size };
};
