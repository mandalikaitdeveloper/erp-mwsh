import type { Prisma, StockCondition } from "@prisma/client";
import { lockItemStockWarehouse } from "../../../../../lib/item-stock-ledger.js";
import { postQcLotStock } from "../../internal/qc-item-stock.shared.js";
import type { LockedItemLot, QCClient } from "../../internal/qc.shared.js";
import { invalidQcWarehouse } from "./incoming-arrival.shared.js";

/**
 * The ledger context of one QC posting. The posting group is the one that the caller stores on its row. `period` is the month of the
 * business date in the old ledger; the item ledger keeps its own month rows, so it is accepted and not read.
 */
export type LotPostingLedger = { posting_group_id: string; actor: string; reason: string; period?: Date };

/**
 * Where the stock of a lot is and in which condition its undecided quantity sits (lot-release BR1, BR5, BR13): GOOD at the destination
 * of a lot that already went there (DIRECT), else HOLD in Gudang QC. The Gudang QC role is checked under the Warehouse share lock.
 * The item ledger key is the item of the lot, so no FG pair is read.
 */
export async function undecidedStockPlace(
    tx: QCClient,
    lot: Pick<LockedItemLot, "id" | "stock_place" | "qc_warehouse_id" | "destination_warehouse_id">,
): Promise<{ warehouse_id: string; condition: Extract<StockCondition, "GOOD" | "HOLD">; direct: boolean }> {
    if (lot.stock_place === "DESTINATION") {
        // The receive sets the destination of every DIRECT lot (BR14); a missing value is a broken row, not a client error (E04).
        if (!lot.destination_warehouse_id) throw new Error(`DIRECT lot ${lot.id} has no destination warehouse`);
        return { warehouse_id: lot.destination_warehouse_id, condition: "GOOD", direct: true };
    }
    if ((await lockItemStockWarehouse(tx, lot.qc_warehouse_id))?.stock_role !== "QC_INCOMING") throw invalidQcWarehouse();
    return { warehouse_id: lot.qc_warehouse_id, condition: "HOLD", direct: false };
}

/**
 * Moves the undecided quantity of a lot at its place (lot-release BR1, BR5): HOLD in Gudang QC, or GOOD at the destination of
 * a lot in the direct flow. The count, its correction, and the receive correction use it. The caller holds the lot lock.
 * `delta` is in the PO line unit; the adapter converts it to the item unit (BR2). Returns the movement of the posting (null when the
 * delta is zero), which the receive correction stores on its reversal receipt row (R3).
 */
export async function postUndecidedStock(
    tx: QCClient, lot: LockedItemLot, delta: Prisma.Decimal, { period: _period, ...ledger }: LotPostingLedger,
): Promise<{ movement_id: number | null }> {
    const place = await undecidedStockPlace(tx, lot);
    const { movements } = await postQcLotStock(tx, [{ lot_id: lot.id, warehouse_id: place.warehouse_id, stock_condition: place.condition, delta }], ledger);
    return { movement_id: movements[0]?.movement_id ?? null };
}
