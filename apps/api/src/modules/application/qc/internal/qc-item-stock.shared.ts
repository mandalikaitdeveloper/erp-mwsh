import { Prisma, type ItemType, type StockCondition } from "@prisma/client";
import { BadRequestError } from "../../../../lib/errors.js";
import {
    lockItemStockItems,
    lockItemStockWarehouse,
    postItemStockEntries,
    type ItemStockContext,
    type ItemStockEntry,
} from "../../../../lib/item-stock-ledger.js";
import { DIRECT_STOCK_SHORT_MESSAGE, itemQtyOfLine } from "./direct-stock.shared.js";
import { qcItemLineSelect, type QCClient } from "./qc.shared.js";

// Item ledger adapter of the QC flow (back-merge plan → Item ledger adapter, D3, D4, BR2). It keeps the entry shape of the
// #995 callers (keyed by lot, quantity in the PO line unit) and posts through the item ledger. It lives in `qc/internal/`
// because it reads QC lots (A08).

/** One movement of a lot: `delta` is in the unit of the PO line of the lot (the caller's unit). */
export type QcLotStockEntry = {
    lot_id: string;
    warehouse_id: string;
    stock_condition: StockCondition;
    delta: Prisma.Decimal.Value;
    /** Request line of the entry for the details of STOCK_INSUFFICIENT. */
    path?: Array<string | number>;
    /** Needed on every entry when `context.idempotency` is set. Entries of one ledger key must carry the same key. */
    idempotency_key?: string;
};

/** The ledger context of the caller, unchanged. The adapter makes the posting group (one per document action) unless the caller names it. */
export type QcLotStockContext = Omit<ItemStockContext, "posting_group_id"> & { posting_group_id?: string };

export type QcLotStockMovement = { item_id: string; warehouse_id: string; stock_condition: StockCondition; movement_id: number };
export type QcLotStockPosting = { posting_group_id: string; movements: QcLotStockMovement[] };

type LedgerKeyEntry = ItemStockEntry & { warehouse_id: string };

const keyOf = (entry: { item_id: string; warehouse_id: string; stock_condition: StockCondition }): string =>
    `${entry.item_id}|${entry.warehouse_id}|${entry.stock_condition}`;

/** The item, the item type, and the frozen line factor of each lot, in one statement (D09). A lot without an item is a broken row. */
async function readLotItems(tx: QCClient, lotIds: readonly string[]) {
    const rows = await tx.qCLot.findMany({
        where: { id: { in: [...lotIds] } },
        select: { id: true, item_id: true, item_type: true, incoming_item: { select: { po_item: { select: qcItemLineSelect } } } },
    });
    return new Map(rows.map((row) => [row.id, row]));
}

/**
 * Posts the entries of one document action as ONE posting group in the item ledger (BR2, D3).
 * Each delta goes from the line unit to the item unit by the frozen factor (`itemQtyOfLine`). Entries of the same ledger key
 * (item, Warehouse, condition) are summed, and a zero sum is dropped (D4). Lock order (N2): the caller holds the document, the
 * incoming, and the lots; this function locks the Warehouses in id order, then the items (sorted), then posts.
 * The caller's idempotency context goes to the ledger unchanged. A shortage refuses with STOCK_INSUFFICIENT and the stock opname message (BR19).
 */
export async function postQcLotStock(
    tx: QCClient,
    entries: readonly QcLotStockEntry[],
    context: QcLotStockContext,
): Promise<QcLotStockPosting> {
    const posting_group_id = context.posting_group_id ?? crypto.randomUUID();
    if (entries.length === 0) return { posting_group_id, movements: [] };

    const lots = await readLotItems(tx, entries.map((entry) => entry.lot_id));
    const summed = new Map<string, LedgerKeyEntry>();
    for (const entry of entries) {
        const converted = toLedgerEntry(lots, entry);
        const key = keyOf(converted);
        const present = summed.get(key);
        if (present === undefined) {
            summed.set(key, converted);
            continue;
        }
        if (present.idempotency_key !== entry.idempotency_key) throw new RangeError("Entries of one ledger key must carry the same idempotency key");
        present.delta = new Prisma.Decimal(present.delta).add(converted.delta);
    }
    const postable = [...summed.values()].filter(isPostable);
    if (postable.length === 0) return { posting_group_id, movements: [] };

    await lockWarehousesThenItems(tx, postable);
    return postGroup(tx, postable, { ...context, posting_group_id });
}

/**
 * The receipt mode of the adapter (design → Revision R3): ONE posting group per row, never a sum. `purchase_receipt_items.item_stock_movement_id`
 * is unique per receipt row, so two receipt rows of one ledger key (item, Warehouse, condition) keep two movements, as `postItemQcGroups` did.
 * Each delta goes from the line unit to the item unit by the frozen factor. The result keeps the order of `rows`; a row of zero quantity has
 * no movement (`movements: []`). The caller holds the PO, incoming, and lot locks. Locks: the Warehouses in id order, then the items (sorted),
 * once for all rows, then each row posts in its own group. The caller idempotency context goes to the ledger unchanged, so each row
 * carries its own `idempotency_key`. A group is named by this function; `context.posting_group_id` does not apply. Other callers keep the sum mode (D4).
 * The loop is the shape that the ledger key forces (a group holds one movement per key), the same D09 exception as `postItemQcGroups`.
 */
export async function postQcReceiptRows(
    tx: QCClient,
    rows: readonly QcLotStockEntry[],
    context: Omit<QcLotStockContext, "posting_group_id">,
): Promise<QcLotStockPosting[]> {
    if (rows.length === 0) return [];
    const lots = await readLotItems(tx, rows.map((row) => row.lot_id));
    const converted = rows.map((row) => toLedgerEntry(lots, row));
    const postable = converted.filter(isPostable);
    if (postable.length > 0) await lockWarehousesThenItems(tx, postable);
    const postings: QcLotStockPosting[] = [];
    for (const entry of converted) {
        const posting_group_id = crypto.randomUUID();
        postings.push(isPostable(entry) ? await postGroup(tx, [entry], { ...context, posting_group_id }) : { posting_group_id, movements: [] });
    }
    return postings;
}

/** One lot entry as a ledger entry: the item of the lot and the delta in the item unit. A broken row is a plain Error (the generic 500, E04). */
function toLedgerEntry(lots: Awaited<ReturnType<typeof readLotItems>>, entry: QcLotStockEntry): LedgerKeyEntry {
    const lot = lots.get(entry.lot_id);
    const line = lot?.incoming_item?.po_item;
    if (!lot || lot.item_id === null || lot.item_type === null || !line) throw new Error(`QC_ITEM_LINE_EXPECTED: lot ${entry.lot_id} has no item or PO line`);
    return {
        item_id: lot.item_id,
        warehouse_id: entry.warehouse_id,
        stock_condition: entry.stock_condition,
        item_type: lot.item_type as ItemType,
        delta: itemQtyOfLine(line, entry.delta, entry.path ?? []),
        ...(entry.path === undefined ? {} : { path: entry.path }),
        ...(entry.idempotency_key === undefined ? {} : { idempotency_key: entry.idempotency_key }),
    };
}

const isPostable = (entry: LedgerKeyEntry): boolean => !new Prisma.Decimal(entry.delta).isZero();

/** Lock order (F5): the Warehouses in id order, then the items sorted. The ledger refuses a frozen Warehouse after its own checks. */
async function lockWarehousesThenItems(tx: QCClient, entries: readonly LedgerKeyEntry[]): Promise<void> {
    for (const id of [...new Set(entries.map((entry) => entry.warehouse_id))].sort()) await lockItemStockWarehouse(tx, id);
    await lockItemStockItems(tx, [...new Set(entries.map((entry) => entry.item_id))].sort());
}

/** One posting group in the item ledger. A shortage refuses with STOCK_INSUFFICIENT and the stock opname message (BR19). */
async function postGroup(tx: QCClient, entries: readonly LedgerKeyEntry[], context: ItemStockContext): Promise<QcLotStockPosting> {
    try {
        const posted = await postItemStockEntries(tx, [...entries], context);
        return {
            posting_group_id: context.posting_group_id,
            movements: posted.map(({ entry, movement_id }) => ({
                item_id: entry.item_id,
                warehouse_id: entry.warehouse_id!,
                stock_condition: entry.stock_condition,
                movement_id,
            })),
        };
    } catch (error) {
        if (error instanceof BadRequestError && error.code === "STOCK_INSUFFICIENT") {
            throw new BadRequestError(DIRECT_STOCK_SHORT_MESSAGE, "STOCK_INSUFFICIENT");
        }
        throw error;
    }
}
