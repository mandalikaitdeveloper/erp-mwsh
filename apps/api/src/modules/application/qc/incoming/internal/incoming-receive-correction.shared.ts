import { nextPurchaseReceiptNumber } from "../../../purchase/internal/purchase.coverage.shared.js";
import {
    assertUndecided,
    downstreamExists,
    insufficientBalance,
    lockLots,
    qcNotFound,
    refreshIncomingStatuses,
    stateInvalid,
    writeAuditEvents,
} from "../../internal/qc.shared.js";
import { updatePurchaseOrderCoverage, type CorrectionContext } from "./incoming-lock.shared.js";
import { postUndecidedStock } from "./incoming-undecided-stock.shared.js";

/** Koreksi Terima Fisik: reverses the receipt of one lot. Runs in the transaction of `correct`, which holds the PO and Incoming locks. */
export async function correctReceive({ tx, incoming, po, data, actor, occurredOn, idempotency }: CorrectionContext): Promise<void> {
    const lotIdentity = await tx.qCLot.findFirst({ where: { incoming_id: incoming.id, slug: data.source_event_slug }, select: { id: true } });
    if (!lotIdentity) throw qcNotFound("Lot sumber koreksi tidak ditemukan pada Incoming ini");
    const [lot] = await lockLots(tx, [lotIdentity.id]);
    if (!lot || lot.receive_corrections.length > 0) throw stateInvalid("Penerimaan lot sudah dikoreksi");
    await assertUndecided(tx, lot);
    if (!lot.accepted_qty.equals(lot.received_qty)) throw downstreamExists("Balik koreksi hitung lot terlebih dahulu");
    // A counted COUNT lot holds supplier coverage; the count correction reverses it before the receipt can be reversed.
    if (incoming.coverage_rule === "COUNT" && lot.counted_at !== null) throw downstreamExists("Balik koreksi hitung lot terlebih dahulu");
    if (lot.hold_qty.lt(lot.received_qty)) throw insufficientBalance("Saldo HOLD lot tidak mencukupi untuk koreksi penerimaan");

    const original = await tx.purchaseReceiptItem.findUniqueOrThrow({
        where: { id: lot.receipt_item_id },
        select: { id: true, receipt: { select: { receipt_date: true } } },
    });
    const receiptNumber = await nextPurchaseReceiptNumber(tx, occurredOn.period);
    const postingGroupId = crypto.randomUUID();
    const posting = await postUndecidedStock(tx, lot, lot.received_qty.negated(), {
        period: occurredOn.period, posting_group_id: postingGroupId, actor: actor.email, reason: `QC receive correction ${receiptNumber}`,
    });
    // A legacy-shaped REVERSAL receipt keeps the original receipt as history and nets the supplier coverage.
    const reversalReceiptId = crypto.randomUUID();
    const reversalItemId = crypto.randomUUID();
    await tx.purchaseReceipt.create({
        data: {
            id: reversalReceiptId,
            slug: `receipt-${crypto.randomUUID()}`,
            receipt_number: receiptNumber,
            po_id: incoming.po_id,
            warehouse_id: incoming.qc_warehouse_id,
            type: "REVERSAL",
            receipt_date: occurredOn.date,
            original_receipt_date: original.receipt.receipt_date,
            original_period_month: new Date(Date.UTC(original.receipt.receipt_date.getUTCFullYear(), original.receipt.receipt_date.getUTCMonth(), 1)),
            idempotency_key: data.idempotency_key,
            request_hash: idempotency.hash,
            po_version: po.version + 1,
            notes: data.reason.trim(),
            created_by: actor.email,
        },
    });
    await tx.purchaseReceiptItem.create({
        data: {
            id: reversalItemId,
            slug: `receipt-item-${crypto.randomUUID()}`,
            receipt_id: reversalReceiptId,
            po_id: incoming.po_id,
            po_item_id: lot.po_item_id,
            type: "REVERSAL",
            qty: lot.received_qty,
            missing_qty: 0,
            reversal_of_item_id: original.id,
            reversal_reason: data.reason.trim(),
            stock_movement_id: posting.movement_id,
            created_by: actor.email,
        },
    });
    const correctionId = crypto.randomUUID();
    await tx.qCIncomingCorrection.create({
        data: {
            id: correctionId,
            slug: `qcx-${crypto.randomUUID()}`,
            incoming_id: incoming.id,
            kind: "RECEIVE",
            lot_id: lot.id,
            reversal_receipt_item_id: reversalItemId,
            reason: data.reason.trim(),
            posting_group_id: postingGroupId,
            occurred_on: occurredOn.date,
            created_by: actor.email,
            created_by_id: actor.id,
        },
    });
    await tx.qCLot.update({
        where: { id: lot.id },
        data: { accepted_qty: 0, hold_qty: 0, version: { increment: 1 } },
    });
    await tx.qCIncomingItem.update({ where: { id: lot.incoming_item_id }, data: { received_qty: { decrement: lot.received_qty } } });
    await refreshIncomingStatuses(tx, [incoming.id], { reason: data.reason.trim(), actorEmail: actor.email });
    await updatePurchaseOrderCoverage(tx, incoming.po_id, data.expected_po_version!, actor.email);
    await writeAuditEvents(tx, [{
        event_type: "INCOMING_CORRECTED", owner: { incoming_id: incoming.id }, actor, lot_id: lot.id, idempotency,
        source_type: "QC_INCOMING_CORRECTION", source_id: correctionId, posting_group_id: postingGroupId,
        payload: { kind: "RECEIVE", source_event_slug: data.source_event_slug, qty: lot.received_qty.toFixed(2), ...posting.fgs },
    }]);
}
