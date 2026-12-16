import { Prisma, type QCIssuePurpose, type QCLotQualityStatus } from "@prisma/client";
import { lotQualityStatus, type LotDecision } from "@erp/shared/qc/incoming/decision-calculation";
import { lockStockWarehouse, postStockEntries } from "../../../../../lib/stock-ledger.js";
import { postDirectStock, storedFgs } from "../../internal/direct-stock.shared.js";
import type { StoredFgs } from "../../internal/fg-pair.shared.js";
import { destinationTargets, ledgerEntry, postGoodsIssue } from "../../internal/goods-issue.shared.js";
import { toQty, type BusinessDate, type LockedLot, type QCActor, type QCClient } from "../../internal/qc.shared.js";
import { invalidQcWarehouse } from "./incoming-arrival.shared.js";
import { loadDecisionHistory } from "./incoming-decision-rules.shared.js";

// The effect of a quality decision on the stock and on its lot. A correction is the same effect with negated quantities.

export type DecidedQuantity = { good: Prisma.Decimal; reject: Prisma.Decimal };

/** The quantities that take the effect of a decision back. */
export const reversed = ({ good, reject }: DecidedQuantity): DecidedQuantity => ({ good: good.negated(), reject: reject.negated() });

/**
 * Moves the decided quantity at the place of the lot (lot-release BR3, BR5). `good` and `reject` leave the undecided quantity.
 * A correction gives the posting group of its source. The result belongs on the audit event of the posting.
 */
export async function postDecidedStock(
    tx: QCClient, lot: LockedLot, { good, reject }: DecidedQuantity, { period, source_group_id, ...ledger }: { period: Date; posting_group_id: string; source_group_id?: string | null; actor: string; reason: string },
): Promise<StoredFgs> {
    const targets = await destinationTargets(tx, [lot], source_group_id);
    const entry = (condition: "GOOD" | "HOLD" | "REJECT", delta: Prisma.Decimal) => ledgerEntry(lot, condition, period, delta, targets);
    if (targets.size > 0) {
        // Part B (BR18): the goods are GOOD at the destination since the receive, so only the rejected part moves.
        if (!reject.isZero()) await postDirectStock(tx, [entry("GOOD", reject.negated()), entry("REJECT", reject)], ledger);
        return storedFgs(targets);
    }
    if ((await lockStockWarehouse(tx, lot.qc_warehouse_id)) !== "QC_INCOMING") throw invalidQcWarehouse();
    await postStockEntries(tx, [
        entry("HOLD", good.plus(reject).negated()),
        ...(good.isZero() ? [] : [entry("GOOD", good)]),
        ...(reject.isZero() ? [] : [entry("REJECT", reject)]),
    ], ledger);
    return {};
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

/** Writes the quantities and the quality status of a lot after a decision or a correction row is stored (BR50). Returns the new lot. */
export async function applyDecidedQuantity(tx: QCClient, lot: LockedLot, { good, reject }: DecidedQuantity): Promise<LockedLot> {
    const { decisions } = await loadDecisionHistory(tx, lot.id);
    const hold_qty = lot.hold_qty.minus(good).minus(reject);
    const reject_qty = lot.reject_qty.plus(reject);
    const values = {
        hold_qty, good_qty: lot.good_qty.plus(good), reject_qty,
        quality_status: statusOf({ accepted_qty: lot.accepted_qty, hold_qty, reject_qty }, decisions),
        version: lot.version + 1,
    };
    await tx.qCLot.update({ where: { id: lot.id }, data: values });
    return { ...lot, ...values };
}

export type DecisionSample = { purpose: QCIssuePurpose; recipient_name: string; qty: number; purpose_detail: string };

/**
 * One permanent Goods Issue per sample of "Permintaan Sampel" (BR54, BR55), in the transaction of the decision. `lot` is the lot
 * after the decision. The caller took the numbers before its first posting (N6). The samples are at most 10, and each one is its
 * own document with its own posting group, so the writer runs once per sample (D09 exemption, plan note N17).
 */
export async function postDecisionSamples(
    tx: QCClient, lot: LockedLot, samples: readonly DecisionSample[],
    { numbers, decision_id, occurredOn, actor }: { numbers: readonly string[]; decision_id: string; occurredOn: BusinessDate; actor: QCActor },
): Promise<void> {
    let current = lot;
    for (const [index, sample] of samples.entries()) {
        const qty = new Prisma.Decimal(sample.qty);
        await postGoodsIssue(tx, {
            issue_number: numbers[index]!, decision_id, type: "CONSUMPTION", purpose: sample.purpose, purpose_detail: sample.purpose_detail,
            occurred_on: occurredOn.date, recipient_name: sample.recipient_name, custodian_location: null, due_date: null,
            reason: `Permintaan sampel dari keputusan lot ${lot.lot_code}`, notes: null,
        }, [{ lot: current, expected_version: current.version, source_condition: "GOOD", qty }], { period: occurredOn.period, actor });
        // The writer moved the GOOD of this locked lot and raised its version.
        current = { ...current, good_qty: current.good_qty.minus(qty), version: current.version + 1 };
    }
}
