import { Prisma } from "@prisma/client";
import { BadRequestError } from "../../../../lib/errors.js";
import { lockItemStockItems, lockItemStockWarehouse, postItemStockEntries, type ItemStockEntry } from "../../../../lib/item-stock-ledger.js";
import { lockStockWarehouse, postStockEntries, type StockPostingEntry, type StockPostingResult } from "../../../../lib/stock-ledger.js";
import { resolvePairedFgs } from "./fg-pair.shared.js";
import type { QCClient } from "./qc.shared.js";

// Part B (BR15, BR17–BR19): a lot of a DIRECT incoming posts its GOOD and REJECT on its own destination warehouse.
// The legacy flow (COUNT, LEGACY) keeps HOLD on the QC warehouse and does not use this file.

export const DIRECT_STOCK_SHORT_MESSAGE = "Stok gudang tujuan tidak mencukupi. Jalankan stok opname dulu.";

/** The fields of a lot that a DIRECT posting reads. */
export type DirectLot = { id: string; rm_id: string; incoming_item_id: string; destination_warehouse_id: string | null };

/** The stock entity and location of one DIRECT lot (BR15): the RM, or the paired FG of the RM at an FG destination. */
export type DirectTarget = { kind: "RM" | "FG"; entity_id: string; location_id: string };

/**
 * The destination of each DIRECT lot, keyed by lot id. The caller passes DIRECT lots only. The FG entity is the paired
 * FG of the lot RM (1:1, handover-to-fg BR2); a missing pair refuses with FG_PAIR_INVALID.
 */
export async function directTargets(tx: QCClient, lots: readonly DirectLot[]): Promise<Map<string, DirectTarget>> {
    if (lots.length === 0) return new Map();
    const items = await tx.qCIncomingItem.findMany({
        where: { id: { in: lots.map((lot) => lot.incoming_item_id) } },
        select: { id: true, destination_kind: true },
    });
    const kindByItem = new Map(items.map((item) => [item.id, item.destination_kind]));
    const fgLots = lots.filter((lot) => kindByItem.get(lot.incoming_item_id) === "FG");
    const pairs = await resolvePairedFgs(tx, fgLots.map((lot) => lot.rm_id));
    return new Map(lots.map((lot) => {
        // The receive sets the destination of every DIRECT lot (BR14); a missing value is a broken row, not a client error.
        // A plain Error: errorHandler answers the generic 500 and logs this text (E04).
        if (!lot.destination_warehouse_id) throw new Error(`DIRECT lot ${lot.id} has no destination warehouse`);
        const fg = kindByItem.get(lot.incoming_item_id) === "FG";
        return [lot.id, {
            kind: fg ? "FG" : "RM",
            entity_id: fg ? pairs.get(lot.rm_id)! : lot.rm_id,
            location_id: lot.destination_warehouse_id,
        }];
    }));
}

/** One ledger entry of a DIRECT lot at its destination. */
export const directEntry = (
    target: DirectTarget,
    condition: StockPostingEntry["stock_condition"],
    period: Date,
    delta: Prisma.Decimal,
): StockPostingEntry => ({
    entity_type: target.kind,
    entity_id: target.entity_id,
    location_id: target.location_id,
    stock_condition: condition,
    period_month: period,
    delta,
});

// ─── Item ledger variant (S4-2b, BR14, BR32) ────────────────────────────────
export type ItemQcPosting = { posting_group_id: string; movement_id: number };

/**
 * Posts the QC entries of item rows in the item ledger, ONE posting group per entry (BR32, N4): each receipt row, count, decision
 * row, and correction has its own group, so the stock history shows one movement per row. The caller holds the PO, incoming, and
 * lot locks. This function takes the Warehouse locks FOR SHARE in id order, then the item rows FOR UPDATE (lock order of
 * `lib/item-stock-ledger.ts`), then posts the entries one after the other in the caller transaction. The loop is the shape that the
 * ledger key forces (a group holds one movement per item, Warehouse, and condition), so it is the one D09 exception of the QC flow.
 * A shortage refuses with STOCK_INSUFFICIENT and the stock opname message (BR19). The result keeps the order of `entries`.
 */
export async function postItemQcEntries(
    tx: QCClient,
    entries: readonly ItemStockEntry[],
    context: { actor: string; reason: (index: number) => string },
): Promise<ItemQcPosting[]> {
    const warehouseIds = [...new Set(entries.flatMap((entry) => (entry.warehouse_id === undefined ? [] : [entry.warehouse_id])))].sort();
    for (const id of warehouseIds) await lockItemStockWarehouse(tx, id);
    await lockItemStockItems(tx, entries.map((entry) => entry.item_id));
    const postings: ItemQcPosting[] = [];
    for (const [index, entry] of entries.entries()) {
        const posting_group_id = crypto.randomUUID();
        try {
            const [posted] = await postItemStockEntries(tx, [entry], { posting_group_id, actor: context.actor, reason: context.reason(index) });
            postings.push({ posting_group_id, movement_id: posted!.movement_id });
        } catch (error) {
            if (error instanceof BadRequestError && error.code === "STOCK_INSUFFICIENT") {
                throw new BadRequestError(DIRECT_STOCK_SHORT_MESSAGE, "STOCK_INSUFFICIENT");
            }
            throw error;
        }
    }
    return postings;
}

type DirectPostingContext = Parameters<typeof postStockEntries>[2];

/**
 * Posts DIRECT entries in the caller transaction. It locks each destination warehouse first (lock order: lots, then
 * warehouses), then runs the ledger. A shortage refuses with STOCK_INSUFFICIENT and the stock opname message (BR19).
 */
export async function postDirectStock(
    tx: QCClient,
    entries: StockPostingEntry[],
    context: DirectPostingContext,
): Promise<StockPostingResult[]> {
    for (const location of new Set(entries.map((entry) => entry.location_id))) await lockStockWarehouse(tx, location);
    try {
        return await postStockEntries(tx, entries, context);
    } catch (error) {
        if (error instanceof BadRequestError && error.code === "STOCK_INSUFFICIENT") {
            throw new BadRequestError(DIRECT_STOCK_SHORT_MESSAGE, "STOCK_INSUFFICIENT");
        }
        throw error;
    }
}
