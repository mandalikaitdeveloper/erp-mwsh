import type { Prisma, QCLotQualityStatus } from "@prisma/client";
import { lotQualityStatus, type LotDecision } from "@erp/shared/qc/incoming/decision-calculation";
import { lockStockWarehouse, postStockEntries } from "../../../../../lib/stock-ledger.js";
import { postDirectStock } from "../../internal/direct-stock.shared.js";
import { destinationTargets, ledgerEntry } from "../../internal/goods-issue.shared.js";
import { toQty, type LockedLot, type QCClient } from "../../internal/qc.shared.js";
import { invalidQcWarehouse } from "./incoming-arrival.shared.js";
import { loadDecisionHistory } from "./incoming-decision-rules.shared.js";

// The effect of a quality decision on the stock and on its lot. A correction is the same effect with negated quantities.

export type DecidedQuantity = { good: Prisma.Decimal; reject: Prisma.Decimal };

/** The quantities that take the effect of a decision back. */
export const reversed = ({ good, reject }: DecidedQuantity): DecidedQuantity => ({ good: good.negated(), reject: reject.negated() });

/** Moves the decided quantity at the place of the lot (lot-release BR3, BR5). `good` and `reject` leave the undecided quantity. */
export async function postDecidedStock(
    tx: QCClient, lot: LockedLot, { good, reject }: DecidedQuantity, { period, ...ledger }: { period: Date; posting_group_id: string; actor: string; reason: string },
): Promise<void> {
    const targets = await destinationTargets(tx, [lot]);
    const entry = (condition: "GOOD" | "HOLD" | "REJECT", delta: Prisma.Decimal) => ledgerEntry(lot, condition, period, delta, targets);
    if (targets.size > 0) {
        // Part B (BR18): the goods are GOOD at the destination since the receive, so only the rejected part moves.
        if (!reject.isZero()) await postDirectStock(tx, [entry("GOOD", reject.negated()), entry("REJECT", reject)], ledger);
        return;
    }
    if ((await lockStockWarehouse(tx, lot.qc_warehouse_id)) !== "QC_INCOMING") throw invalidQcWarehouse();
    await postStockEntries(tx, [
        entry("HOLD", good.plus(reject).negated()),
        ...(good.isZero() ? [] : [entry("GOOD", good)]),
        ...(reject.isZero() ? [] : [entry("REJECT", reject)]),
    ], ledger);
}

type LotQuantities = { accepted_qty: Prisma.Decimal; hold_qty: Prisma.Decimal; reject_qty: Prisma.Decimal };

/**
 * The status of BR50 that the quantities of the lot still carry (I13). A loan of an older lot returns as undecided, so a GOOD
 * decision alone does not make a RELEASE.
 */
function statusOf(lot: LotQuantities, decisions: readonly LotDecision[]): QCLotQualityStatus | null {
    const status = lotQualityStatus(toQty(lot.accepted_qty), decisions);
    if (status === "RELEASE" && lot.accepted_qty.lte(lot.hold_qty.plus(lot.reject_qty))) return null;
    if (status === "REJECT" && !lot.reject_qty.equals(lot.accepted_qty)) return null;
    return status;
}

/** Writes the quantities and the quality status of a lot after a decision or a correction row is stored (BR50). */
export async function applyDecidedQuantity(tx: QCClient, lot: LockedLot, { good, reject }: DecidedQuantity): Promise<void> {
    const { decisions } = await loadDecisionHistory(tx, lot.id);
    const hold_qty = lot.hold_qty.minus(good).minus(reject);
    const reject_qty = lot.reject_qty.plus(reject);
    await tx.qCLot.update({
        where: { id: lot.id },
        data: {
            hold_qty, good_qty: lot.good_qty.plus(good), reject_qty,
            quality_status: statusOf({ accepted_qty: lot.accepted_qty, hold_qty, reject_qty }, decisions),
            version: { increment: 1 },
        },
    });
}
