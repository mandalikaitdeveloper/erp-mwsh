import { voidRejectFollowupForDecision } from "../../../purchase/internal/reject-followup.shared.js";
import { recheckIssues } from "@erp/shared/qc/incoming/decision-calculation";
import { assertCorrectionLeavesIssues } from "../../internal/recheck-issue.shared.js";
import { assertNotHandedOver, downstreamExists, lockLots, qcNotFound, refreshIncomingStatuses, stateInvalid, writeAuditEvents } from "../../internal/qc.shared.js";
import { applyDecidedQuantity, postDecidedStock, reversed } from "./incoming-decision-posting.shared.js";
import { loadDecisionHistory } from "./incoming-decision-rules.shared.js";
import type { CorrectionContext } from "./incoming-lock.shared.js";

/** Reverses one quality decision. Runs in the transaction of `correct`, which holds the PO and Incoming locks. */
export async function correctDecision({ tx, incoming, po, data, actor, occurredOn, idempotency }: CorrectionContext): Promise<void> {
    const decision = await tx.qCDecision.findFirst({
        where: { incoming_id: incoming.id, slug: data.source_event_slug },
        include: { corrections: { select: { id: true } } },
    });
    if (!decision) throw qcNotFound("Keputusan sumber koreksi tidak ditemukan pada Incoming ini");
    const [lot] = await lockLots(tx, [decision.lot_id]);
    if (!lot) throw qcNotFound("Lot tidak ditemukan");
    if (decision.corrections.length > 0) throw stateInvalid("Keputusan sudah dikoreksi");
    await assertNotHandedOver(tx, lot);
    // BR55: the samples of this decision came out of its GOOD. The balance check below does not see them when another decision gave GOOD.
    // special-test BR19: the Goods Issue of the destroyed units of a special test stays POSTED and does not block the correction; the
    // units are gone, so the lot keeps its lower undecided quantity.
    const samples = await tx.qCIssue.findMany({
        where: { decision_id: decision.id, special_test_id: null, status: { not: "REVERSED" } }, orderBy: { issue_number: "asc" }, select: { issue_number: true },
    });
    if (samples.length > 0) {
        throw downstreamExists(`Keputusan ini punya permintaan sampel ${samples.map((issue) => issue.issue_number).join(", ")}. Balik Goods Issue itu dulu`);
    }
    // GOOD that is allocated or consumed downstream blocks an unsafe reversal.
    if (lot.good_qty.minus(lot.allocated_good_qty).lt(decision.good_qty) || lot.reject_qty.lt(decision.reject_qty)) {
        throw downstreamExists("Saldo keputusan sudah dialokasikan atau dipakai dokumen lain; selesaikan dokumen terkait");
    }
    const { rows, checks } = await loadDecisionHistory(tx, lot.id);
    const later = rows.slice(rows.findIndex((row) => row.id === decision.id) + 1);
    // A check is the ground of every row after it. A HOLD or a Release after a decision names the undecided quantity of that moment
    // (lot-inspection BR39, final-decision BR14), so no older decision gives a quantity back under it.
    if (later.length > 0 && (decision.result !== "DECIDED" || later.some((row) => row.result !== "DECIDED"))) {
        const newest = later.at(-1)!;
        throw downstreamExists(`Lot ${lot.lot_code} punya ${newest.ba_number ? `HOLD ${newest.ba_number}` : "pemeriksaan atau keputusan"} sesudah ini. Koreksi yang terbaru dulu`);
    }
    // full-inspection A6, AC34: the check that is newest after this correction must not be a HOLD of a lot with nothing undecided.
    const left = rows.filter((row) => row.id !== decision.id).at(-1);
    const undecided = lot.hold_qty.plus(decision.good_qty).plus(decision.reject_qty);
    if (left?.result === "HOLD" && undecided.lte(0)) {
        throw stateInvalid(`Koreksi ini membuka lagi HOLD${left.ba_number ? ` ${left.ba_number}` : ""}, tetapi lot ${lot.lot_code} tidak punya jumlah yang belum diputuskan. Koreksi hitungnya dulu`);
    }
    // full-inspection A10, AC44: a "Cek ulang" that this correction brings back keeps its units in the lot.
    assertCorrectionLeavesIssues(recheckIssues(checks.filter(({ row }) => row.id !== decision.id)).waiting_issue_qty, undecided);
    const returned = reversed({ good: decision.good_qty, reject: decision.reject_qty });
    // Only a final decision moved stock, so the correction of a check moves none (BR57).
    const postingGroupId = decision.result === "DECIDED" ? crypto.randomUUID() : null;
    const fgs = postingGroupId && await postDecidedStock(tx, lot, returned, {
        period: occurredOn.period, posting_group_id: postingGroupId, source_group_id: decision.posting_group_id, actor: actor.email, reason: "QC decision correction",
    });
    const correctionId = crypto.randomUUID();
    await tx.qCIncomingCorrection.create({
        data: {
            id: correctionId,
            slug: `qcx-${crypto.randomUUID()}`,
            incoming_id: incoming.id,
            kind: "DECISION",
            decision_id: decision.id,
            reason: data.reason.trim(),
            posting_group_id: postingGroupId,
            occurred_on: occurredOn.date,
            created_by: actor.email,
            created_by_id: actor.id,
        },
    });
    await applyDecidedQuantity(tx, lot, returned);
    // The follow-up of the decision is voided; a REPLACE one also reverses its coverage and moves the PO version.
    await voidRejectFollowupForDecision(tx, {
        qc_decision_id: decision.id, correction_id: correctionId, receipt_item_id: lot.receipt_item_id,
        po: { id: po.id, version: po.version }, actor_email: actor.email, occurred_on: occurredOn.date,
    });
    await refreshIncomingStatuses(tx, [incoming.id]);
    await writeAuditEvents(tx, [{
        event_type: "INCOMING_CORRECTED", owner: { incoming_id: incoming.id }, actor, lot_id: lot.id, idempotency,
        source_type: "QC_INCOMING_CORRECTION", source_id: correctionId, posting_group_id: postingGroupId,
        payload: { kind: "DECISION", source_event_slug: data.source_event_slug, ...(fgs && fgs) },
    }]);
}
