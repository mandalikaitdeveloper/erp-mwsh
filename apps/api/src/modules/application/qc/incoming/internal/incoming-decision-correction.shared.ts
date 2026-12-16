import { lockStockWarehouse, postStockEntries } from "../../../../../lib/stock-ledger.js";
import { voidRejectFollowupForDecision } from "../../../purchase/internal/reject-followup.shared.js";
import { downstreamExists, lockLots, qcNotFound, refreshIncomingStatuses, stateInvalid, writeAuditEvents } from "../../internal/qc.shared.js";
import { directEntry, directTargets, postDirectStock } from "../../internal/direct-stock.shared.js";
import { invalidQcWarehouse } from "./incoming-arrival.shared.js";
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
    // GOOD that is allocated or consumed downstream blocks an unsafe reversal.
    if (lot.good_qty.minus(lot.allocated_good_qty).lt(decision.good_qty) || lot.reject_qty.lt(decision.reject_qty)) {
        throw downstreamExists("Saldo keputusan sudah dialokasikan atau dipakai dokumen lain; selesaikan dokumen terkait");
    }
    const postingGroupId = crypto.randomUUID();
    const total = decision.good_qty.plus(decision.reject_qty);
    if (incoming.coverage_rule === "DIRECT") {
        // Part B (BR18): the good part never moved, so only the rejected part returns from REJECT to GOOD.
        if (decision.reject_qty.gt(0)) {
            const target = (await directTargets(tx, [lot])).get(lot.id)!;
            await postDirectStock(tx, [
                directEntry(target, "GOOD", occurredOn.period, decision.reject_qty),
                directEntry(target, "REJECT", occurredOn.period, decision.reject_qty.negated()),
            ], { posting_group_id: postingGroupId, actor: actor.email, reason: "QC decision correction" });
        }
    } else {
        if ((await lockStockWarehouse(tx, incoming.qc_warehouse_id)) !== "QC_INCOMING") throw invalidQcWarehouse();
        await postStockEntries(tx, [
            { entity_type: "RM" as const, entity_id: lot.rm_id, location_id: incoming.qc_warehouse_id, stock_condition: "HOLD" as const, period_month: occurredOn.period, delta: total },
            ...(decision.good_qty.gt(0) ? [{ entity_type: "RM" as const, entity_id: lot.rm_id, location_id: incoming.qc_warehouse_id, stock_condition: "GOOD" as const, period_month: occurredOn.period, delta: decision.good_qty.negated() }] : []),
            ...(decision.reject_qty.gt(0) ? [{ entity_type: "RM" as const, entity_id: lot.rm_id, location_id: incoming.qc_warehouse_id, stock_condition: "REJECT" as const, period_month: occurredOn.period, delta: decision.reject_qty.negated() }] : []),
        ], { posting_group_id: postingGroupId, actor: actor.email, reason: "QC decision correction" });
    }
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
    await tx.qCLot.update({
        where: { id: lot.id },
        data: {
            hold_qty: { increment: total },
            good_qty: { decrement: decision.good_qty },
            reject_qty: { decrement: decision.reject_qty },
            version: { increment: 1 },
        },
    });
    // The follow-up of the decision is voided; a REPLACE one also reverses its coverage and moves the PO version.
    await voidRejectFollowupForDecision(tx, {
        qc_decision_id: decision.id, correction_id: correctionId, receipt_item_id: lot.receipt_item_id,
        po: { id: po.id, version: po.version }, actor_email: actor.email, occurred_on: occurredOn.date,
    });
    await refreshIncomingStatuses(tx, [incoming.id]);
    await writeAuditEvents(tx, [{
        event_type: "INCOMING_CORRECTED", owner: { incoming_id: incoming.id }, actor, lot_id: lot.id, idempotency,
        source_type: "QC_INCOMING_CORRECTION", source_id: correctionId, posting_group_id: postingGroupId,
        payload: { kind: "DECISION", source_event_slug: data.source_event_slug },
    }]);
}
