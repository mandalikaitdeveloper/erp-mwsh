import type { Prisma } from "@prisma/client";
import { lockStockWarehouse, postStockEntries } from "../../../../../lib/stock-ledger.js";
import { postDirectStock, storedFgs } from "../../internal/direct-stock.shared.js";
import type { StoredFgs } from "../../internal/fg-pair.shared.js";
import { destinationTargets, ledgerEntry } from "../../internal/goods-issue.shared.js";
import type { LockedLot, QCClient } from "../../internal/qc.shared.js";
import { invalidQcWarehouse } from "./incoming-arrival.shared.js";

/**
 * Moves the undecided quantity of a lot at its place (lot-release BR1, BR5): HOLD in Gudang QC, or GOOD at the destination of
 * a lot in the direct flow. The count, its correction, and the receive correction use it. The caller holds the lot lock.
 * A correction gives the posting group of its source. `fgs` belongs on the audit event of the posting.
 */
export async function postUndecidedStock(
    tx: QCClient, lot: LockedLot, delta: Prisma.Decimal, { period, source_group_id, ...ledger }: { period: Date; posting_group_id: string; source_group_id?: string | null; actor: string; reason: string },
): Promise<{ movement_id: number; fgs: StoredFgs }> {
    const targets = await destinationTargets(tx, [lot], source_group_id);
    if (targets.size > 0) {
        const [posting] = await postDirectStock(tx, [ledgerEntry(lot, "GOOD", period, delta, targets)], ledger);
        return { movement_id: posting!.movement_id, fgs: storedFgs(targets) };
    }
    if ((await lockStockWarehouse(tx, lot.qc_warehouse_id)) !== "QC_INCOMING") throw invalidQcWarehouse();
    const [posting] = await postStockEntries(tx, [ledgerEntry(lot, "HOLD", period, delta, targets)], ledger);
    return { movement_id: posting!.movement_id, fgs: {} };
}
