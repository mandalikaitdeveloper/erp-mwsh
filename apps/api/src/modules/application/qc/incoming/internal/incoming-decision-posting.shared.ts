import { Prisma, type QCDecisionResult, type QCIssuePurpose, type QCLotQualityStatus } from "@prisma/client";
import { lotQualityStatus, type LotDecision } from "@erp/shared/qc/incoming/decision-calculation";
import { lockStockWarehouse, postStockEntries } from "../../../../../lib/stock-ledger.js";
import { postDirectStock, storedFgs } from "../../internal/direct-stock.shared.js";
import type { StoredFgs } from "../../internal/fg-pair.shared.js";
import { destinationTargets, ledgerEntry, postGoodsIssueBatch } from "../../internal/goods-issue.shared.js";
import { createRejectFollowups } from "../../../purchase/internal/reject-followup.shared.js";
import { nextQcNumbers, toQty, writeAuditEvents, type BusinessDate, type LockedLot, type QCActor, type QCClient, type QCIdempotency } from "../../internal/qc.shared.js";
import { invalidQcWarehouse, type LockedPo } from "./incoming-arrival.shared.js";
import { loadDecisionHistory, type DecisionPlanRow } from "./incoming-decision-rules.shared.js";
import type { LockedIncoming } from "./incoming-lock.shared.js";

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

type LotQuantities = { accepted_qty: Prisma.Decimal; hold_qty: Prisma.Decimal; reject_qty: Prisma.Decimal; special_sample_qty: Prisma.Decimal };

/**
 * The status of BR50 that the quantities of the lot still carry (I13). A loan of an older lot returns as undecided, so a GOOD
 * decision alone does not make a RELEASE. The posted special-test Goods Issues are out of the whole (special-test BR22), as in the
 * `qc_lots` status CHECK: REJECT is `reject_qty + special_sample_qty = accepted_qty`.
 */
function statusOf(lot: LotQuantities, decisions: readonly LotDecision[]): QCLotQualityStatus | null {
    const whole = lot.accepted_qty.minus(lot.special_sample_qty);
    const status = lotQualityStatus(toQty(lot.accepted_qty), decisions, toQty(lot.special_sample_qty));
    if (status === "RELEASE" && whole.lte(lot.hold_qty.plus(lot.reject_qty))) return null;
    if (status === "REJECT" && !lot.reject_qty.equals(whole)) return null;
    return status;
}

/** Writes the quantities and the quality status of a lot after a decision or a correction row is stored (BR50). Returns the new lot. */
export async function applyDecidedQuantity(tx: QCClient, lot: LockedLot, { good, reject }: DecidedQuantity): Promise<LockedLot> {
    const { decisions } = await loadDecisionHistory(tx, lot.id);
    const hold_qty = lot.hold_qty.minus(good).minus(reject);
    const reject_qty = lot.reject_qty.plus(reject);
    const values = {
        hold_qty, good_qty: lot.good_qty.plus(good), reject_qty,
        quality_status: statusOf({ accepted_qty: lot.accepted_qty, hold_qty, reject_qty, special_sample_qty: lot.special_sample_qty }, decisions),
        version: lot.version + 1,
    };
    await tx.qCLot.update({ where: { id: lot.id }, data: values });
    return { ...lot, ...values };
}

export type NewDecision = {
    result: QCDecisionResult;
    /** Both are 0 for a check, because only DECIDED moves stock (final-decision BR14). */
    quantity: DecidedQuantity;
    hold?: { held_qty: Prisma.Decimal; ba_number: string } | undefined;
    /** Own Jumlah cacat and its recommendation, or the decision that has them (lot-inspection BR44). */
    sample: { defect_qty: number; recommendation: "ACCEPT" | "HOLD" | null } | { sample_decision_id: string };
    deviation_reason?: string | null | undefined;
    /** Why this new sample replaces an open HOLD (full-inspection BR16). */
    recheck_reason?: string | null | undefined;
    /** "Sortir 100%": the HOLD orders the sort of the rest (full-inspection BR2). */
    full_inspection?: boolean | undefined;
    /** "Jumlah diperiksa": this Release is the result of "Sortir 100%" (full-inspection BR6). */
    checked_qty?: number | undefined;
    notes?: string | undefined;
    plan: DecisionPlanRow | null;
};
export type DecisionContext = {
    po: LockedPo; incoming: LockedIncoming; lot: LockedLot; occurredOn: BusinessDate; actor: QCActor; idempotency: QCIdempotency;
};

/**
 * The time of a new check: now, but at least 1 ms after the newest check of the lot (full-inspection data.md → Data rules, N13). Two
 * checks of the same millisecond would have no sure order. The caller holds the lock of the lot. A corrected check counts too.
 */
async function nextDecisionTime(tx: QCClient, lotId: string): Promise<Date> {
    const { _max } = await tx.qCDecision.aggregate({ where: { lot_id: lotId }, _max: { created_at: true } });
    const now = Date.now();
    return new Date(_max.created_at === null ? now : Math.max(now, _max.created_at.getTime() + 1));
}

/**
 * Writes one decision of a locked lot: its stock, the row with its plan, the follow-up of a REJECT, the balances of the lot, and
 * the audit event with the key of the request. Returns the lot as it is after the write. The caller refreshes the Incoming.
 */
export async function storeDecision(tx: QCClient, context: DecisionContext, decision: NewDecision): Promise<{ id: string; lot: LockedLot }> {
    const { po, incoming, lot, occurredOn, actor, idempotency } = context;
    const { good, reject } = decision.quantity;
    const postingGroupId = decision.result === "DECIDED" ? crypto.randomUUID() : null;
    const fgs = postingGroupId && await postDecidedStock(tx, lot, decision.quantity, {
        period: occurredOn.period, posting_group_id: postingGroupId, actor: actor.email, reason: "QC quality decision",
    });
    const author = { created_by: actor.email, created_by_id: actor.id, created_at: await nextDecisionTime(tx, lot.id) };
    const { id } = await tx.qCDecision.create({
        data: {
            slug: `qcd-${crypto.randomUUID()}`, incoming_id: incoming.id, lot_id: lot.id, result: decision.result, good_qty: good, reject_qty: reject,
            ...decision.hold, ...decision.sample, deviation_reason: decision.deviation_reason ?? null, recheck_reason: decision.recheck_reason ?? null,
            checked_qty: decision.checked_qty ?? null, notes: decision.notes || null, posting_group_id: postingGroupId, occurred_on: occurredOn.date, ...author,
            // The reason of a choice in the check is its deviation_reason, so the order has none (full-inspection I1).
            ...(decision.full_inspection && { full_inspection: { create: { slug: `qcfi-${crypto.randomUUID()}`, at_check: true, ...author } } }),
        },
        select: { id: true },
    });
    if (decision.plan) await tx.qCDecisionSamplingPlan.create({ data: { ...decision.plan, decision_id: id } });
    // BR6, BR18: a REJECT of a COUNT or DIRECT incoming waits for Purchasing. A LEGACY incoming keeps today's behavior (BR12).
    if (reject.gt(0) && incoming.coverage_rule !== "LEGACY") {
        await createRejectFollowups(tx, [{ po_id: po.id, po_item_id: lot.po_item_id, qc_lot_id: lot.id, qc_decision_id: id, reject_qty: reject }]);
    }
    const after = await applyDecidedQuantity(tx, lot, decision.quantity);
    await writeAuditEvents(tx, [{
        event_type: "INCOMING_DECIDED", owner: { incoming_id: incoming.id }, actor, lot_id: lot.id, idempotency,
        source_type: "QC_DECISION", source_id: id, posting_group_id: postingGroupId,
        payload: {
            result: decision.result, good_qty: good.toFixed(2), reject_qty: reject.toFixed(2),
            ...(decision.hold && { held_qty: decision.hold.held_qty.toFixed(2), ba_number: decision.hold.ba_number }),
            ...(decision.full_inspection && { full_inspection: true }),
            ...(decision.checked_qty !== undefined && { checked_qty: new Prisma.Decimal(decision.checked_qty).toFixed(2) }),
            ...("defect_qty" in decision.sample && { defect_qty: new Prisma.Decimal(decision.sample.defect_qty).toFixed(2) }),
            ...(fgs && fgs),
        },
    }]);
    return { id, lot: after };
}

export type DecisionSample = { purpose: QCIssuePurpose; recipient_name: string; qty: number; purpose_detail: string };

/**
 * One permanent Goods Issue per sample of the final decision (final-decision BR16, BR20), in its transaction. `lot` is the lot
 * after the decision. The caller took the numbers before its first posting (N6). One batch writes all samples, and each one is
 * its own document with its own posting group.
 */
export async function postDecisionSamples(
    tx: QCClient, lot: LockedLot, samples: readonly DecisionSample[],
    { numbers, decision_id, occurredOn, actor }: { numbers: readonly string[]; decision_id: string; occurredOn: BusinessDate; actor: QCActor },
): Promise<void> {
    if (samples.length === 0) return;
    await postGoodsIssueBatch(tx, samples.map((sample, index) => ({
        document: {
            issue_number: numbers[index]!, decision_id, type: "CONSUMPTION", purpose: sample.purpose, purpose_detail: sample.purpose_detail,
            occurred_on: occurredOn.date, recipient_name: sample.recipient_name, custodian_location: null, due_date: null,
            reason: `Pengambilan sampel dari keputusan akhir lot ${lot.lot_code}`, notes: null,
        },
        lines: [{ lot, expected_version: lot.version, source_condition: "GOOD", qty: new Prisma.Decimal(sample.qty) }],
    })), { period: occurredOn.period, actor });
}

/** One destructive special test of a saved check: its row, its name, and the n unit of its stored plan (special-test BR11). */
export type DestroyedSample = { special_test_id: string; name: string; qty: number };

/**
 * The Goods Issues of the destroyed units of a check (special-test BR11; api.md → Destructive Goods Issue), in its transaction under
 * the lot lock. One `CONSUMPTION` `SAMPLING` Goods Issue per destructive test, from HOLD in Gudang QC, with the quantity of the stored
 * plan (S10). One number allocation for all, one batch; the Goods Issues store no key of their own, because the decision command
 * owns the idempotency key. `lot` is the lot after the decision. Raises `special_sample_qty` in the same write.
 */
export async function postSpecialTestIssues(
    tx: QCClient, lot: LockedLot, destroyed: readonly DestroyedSample[],
    { decision_id, occurredOn, actor }: { decision_id: string; occurredOn: BusinessDate; actor: QCActor },
): Promise<void> {
    if (destroyed.length === 0) return;
    const numbers = await nextQcNumbers(tx, "QCG", destroyed.length);
    await postGoodsIssueBatch(tx, destroyed.map((test, index) => ({
        document: {
            issue_number: numbers[index]!, decision_id, special_test_id: test.special_test_id, type: "CONSUMPTION", purpose: "SAMPLING",
            purpose_detail: `Uji khusus merusak: ${test.name}`, occurred_on: occurredOn.date, recipient_name: "QC", custodian_location: null,
            due_date: null, reason: "Uji khusus merusak", notes: null,
        },
        lines: [{ lot, expected_version: lot.version, source_condition: "HOLD", qty: new Prisma.Decimal(test.qty) }],
    })), { period: occurredOn.period, actor, specialTestHold: true });
}
