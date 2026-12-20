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
        const lot = lots.get(entry.lot_id);
        const line = lot?.incoming_item?.po_item;
        // A broken row, not a client error: a plain Error (the generic 500, E04).
        if (!lot || lot.item_id === null || lot.item_type === null || !line) throw new Error(`QC_ITEM_LINE_EXPECTED: lot ${entry.lot_id} has no item or PO line`);
        const delta = itemQtyOfLine(line, entry.delta, entry.path ?? []);
        const ledgerKey = { item_id: lot.item_id, warehouse_id: entry.warehouse_id, stock_condition: entry.stock_condition };
        const key = keyOf(ledgerKey);
        const present = summed.get(key);
        if (present === undefined) {
            summed.set(key, {
                ...ledgerKey,
                item_type: lot.item_type as ItemType,
                delta,
                ...(entry.path === undefined ? {} : { path: entry.path }),
                ...(entry.idempotency_key === undefined ? {} : { idempotency_key: entry.idempotency_key }),
            });
            continue;
        }
        if (present.idempotency_key !== entry.idempotency_key) throw new RangeError("Entries of one ledger key must carry the same idempotency key");
        present.delta = new Prisma.Decimal(present.delta).add(delta);
    }
    const postable = [...summed.values()].filter((entry) => !new Prisma.Decimal(entry.delta).isZero());
    if (postable.length === 0) return { posting_group_id, movements: [] };

    const warehouseIds = [...new Set(postable.map((entry) => entry.warehouse_id))].sort();
    for (const id of warehouseIds) await lockItemStockWarehouse(tx, id);
    await lockItemStockItems(tx, [...new Set(postable.map((entry) => entry.item_id))].sort());
    try {
        const posted = await postItemStockEntries(tx, postable, { ...context, posting_group_id });
        return {
            posting_group_id,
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
