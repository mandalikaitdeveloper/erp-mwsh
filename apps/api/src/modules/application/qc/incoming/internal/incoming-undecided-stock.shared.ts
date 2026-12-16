import type { Prisma } from "@prisma/client";
import { lockStockWarehouse, postStockEntries, type StockPostingResult } from "../../../../../lib/stock-ledger.js";
import { postDirectStock } from "../../internal/direct-stock.shared.js";
import { destinationTargets, ledgerEntry } from "../../internal/goods-issue.shared.js";
import type { LockedLot, QCClient } from "../../internal/qc.shared.js";
import { invalidQcWarehouse } from "./incoming-arrival.shared.js";

/**
 * Moves the undecided quantity of a lot at its place (lot-release BR1, BR5): HOLD in Gudang QC, or GOOD at the destination of
 * a lot in the direct flow. The count, its correction, and the receive correction use it. The caller holds the lot lock.
 */
export async function postUndecidedStock(
    tx: QCClient, lot: LockedLot, delta: Prisma.Decimal, { period, ...ledger }: { period: Date; posting_group_id: string; actor: string; reason: string },
): Promise<StockPostingResult[]> {
    const targets = await destinationTargets(tx, [lot]);
    if (targets.size > 0) return postDirectStock(tx, [ledgerEntry(lot, "GOOD", period, delta, targets)], ledger);
    if ((await lockStockWarehouse(tx, lot.qc_warehouse_id)) !== "QC_INCOMING") throw invalidQcWarehouse();
    return postStockEntries(tx, [ledgerEntry(lot, "HOLD", period, delta, targets)], ledger);
}
