import { Prisma } from "@prisma/client";
import { BadRequestError } from "../../../../lib/errors.js";
import { lockStockWarehouse, postStockEntries, type StockPostingEntry, type StockPostingResult } from "../../../../lib/stock-ledger.js";
import { assertPostedFgsActive, resolveLotFgs, type StoredFgs } from "./fg-pair.shared.js";
import type { QCClient } from "./qc.shared.js";

// Part B (BR15, BR17–BR19): a lot of a DIRECT incoming posts its GOOD and REJECT on its own destination warehouse.
// The legacy flow (COUNT, LEGACY) keeps HOLD on the QC warehouse and does not use this file.

export const DIRECT_STOCK_SHORT_MESSAGE = "Stok gudang tujuan tidak mencukupi. Jalankan stok opname dulu.";

/** The fields of a lot that a DIRECT posting reads. */
export type DirectLot = { id: string; rm_id: string; incoming_item_id: string; receipt_item_id: string; destination_warehouse_id: string | null };

/** The stock entity and location of one DIRECT lot (BR15): the RM, or the FG of the lot at an FG destination. */
export type DirectTarget = { kind: "RM" | "FG"; entity_id: string; location_id: string };

/**
 * The destination of each DIRECT lot, keyed by lot id. The caller passes DIRECT lots only. An FG destination takes the FG of
 * the receipt, or the FG of the posting `sourceGroupId` that the caller gives back (`resolveLotFgs`).
 */
export async function directTargets(tx: QCClient, lots: readonly DirectLot[], sourceGroupId?: string | null): Promise<Map<string, DirectTarget>> {
    if (lots.length === 0) return new Map();
    const items = await tx.qCIncomingItem.findMany({
        where: { id: { in: lots.map((lot) => lot.incoming_item_id) } },
        select: { id: true, destination_kind: true },
    });
    const kindByItem = new Map(items.map((item) => [item.id, item.destination_kind]));
    const fgLots = lots.filter((lot) => kindByItem.get(lot.incoming_item_id) === "FG");
    const fgs = await resolveLotFgs(tx, fgLots, sourceGroupId);
    return new Map(lots.map((lot) => {
        // The receive sets the destination of every DIRECT lot (BR14); a missing value is a broken row, not a client error.
        // A plain Error: errorHandler answers the generic 500 and logs this text (E04).
        if (!lot.destination_warehouse_id) throw new Error(`DIRECT lot ${lot.id} has no destination warehouse`);
        const fg = kindByItem.get(lot.incoming_item_id) === "FG";
        return [lot.id, {
            kind: fg ? "FG" : "RM",
            entity_id: fg ? fgs.get(lot.id)! : lot.rm_id,
            location_id: lot.destination_warehouse_id,
        }];
    }));
}

/** The FG of each FG lot in `targets`, for the payload of the audit event of the posting. */
export const storedFgs = (targets: ReadonlyMap<string, DirectTarget>): StoredFgs => {
    const fgs = [...targets].flatMap(([lotId, target]) => target.kind === "FG" ? [[lotId, target.entity_id] as const] : []);
    return fgs.length > 0 ? { paired_fgs: Object.fromEntries(fgs) } : {};
};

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
        const posted = await postStockEntries(tx, entries, context);
        await assertPostedFgsActive(tx, entries);
        return posted;
    } catch (error) {
        if (error instanceof BadRequestError && error.code === "STOCK_INSUFFICIENT") {
            throw new BadRequestError(DIRECT_STOCK_SHORT_MESSAGE, "STOCK_INSUFFICIENT");
        }
        throw error;
    }
}
