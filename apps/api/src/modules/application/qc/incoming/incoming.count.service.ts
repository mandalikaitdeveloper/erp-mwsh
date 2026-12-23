import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import {
    assertPurchaseCategory,
    findQcReplay,
    lotAlreadyCounted,
    qcRequestHash,
    qcScope,
    serverBusinessDate,
    staleVersion,
    stateInvalid,
    type QCActor,
    type QCIdempotency,
} from "../internal/qc.shared.js";
import { lockPurchaseOrder } from "./internal/incoming-arrival.shared.js";
import {
    TX_OPTIONS,
    findIncomingIdentity,
    lockIncoming,
    lockIncomingLots,
    settleMutation,
    storeResult,
    storedReplay,
    updatePurchaseOrderCoverage,
    type IncomingResult,
    type Outcome,
} from "./internal/incoming-lock.shared.js";
import { notifyCountDifference, postCount, type CountIncomingInput, type CountItemInput } from "./internal/incoming-count-posting.shared.js";

// QC Incoming, count part: the counts of the lots and their supplier coverage. The count correction (Koreksi Hitung) stands in
// internal/incoming-count-posting.shared.ts. Lock order: incoming.service.ts.

export type { CountIncomingInput };

const decimalText = (value: number): string => new Prisma.Decimal(value).toFixed(2);

/** What identifies one count item in the idempotency hash. "Kirim Ulang" sends the same entry again (S11). */
export const countItemHash = (item: CountItemInput) => ({
    lot_slug: item.lot_slug,
    expected_lot_version: item.expected_lot_version,
    box_lines: item.box_lines.map((line) => ({ ...line, box_content_qty: decimalText(line.box_content_qty) })),
    opened_box_count: item.opened_box_count,
    findings: (item.findings ?? []).map((finding) => ({ ...finding, content_qty: decimalText(finding.content_qty) })),
    weights: (item.weights ?? []).map((weight) => ({ ...weight, weight_qty: decimalText(weight.weight_qty) })),
    over_receipt_reason: item.over_receipt_reason?.trim() || null,
    confirm_over_tolerance: item.confirm_over_tolerance ?? false,
    // Absent on a request from before final-decision, so its hash stays the same.
    ...(item.outcome && { outcome: item.outcome }),
    // The same for a request from before full-inspection (S11, H06).
    ...(item.full_inspection && { full_inspection: true }),
    ...(item.full_count && { full_count: true }),
});

/**
 * Records the count of one lot on the server date, from the boxes that QC entered; the server computes the quantity (S10).
 * A non-zero delta against the accepted quantity writes an immutable PurchaseReceiptQuantityCorrection, moves the stock
 * through the ledger, and changes the supplier coverage and the PO status in the same transaction. A zero delta records
 * only the count. The SJ and receipt stay unchanged. Cek ulang and Hold record the count and move nothing (final-decision BR5, BR7).
 */
export const recordCounts = async (slug: string, data: CountIncomingInput, actor: QCActor): Promise<IncomingResult> => {
    const [item] = data.count_items;
    const idempotency: QCIdempotency = {
        scope: qcScope("QC_INCOMING_COUNT", actor.id),
        key: data.idempotency_key,
        hash: qcRequestHash({ slug, expected_version: data.expected_version, expected_po_version: data.expected_po_version, items: [countItemHash(item)] }),
    };
    const replay = await storedReplay(prisma, idempotency, { actor, action: "receive" });
    if (replay) return replay;
    const occurredOn = serverBusinessDate();
    const identity = await findIncomingIdentity(prisma, slug);

    return settleMutation(prisma, idempotency, { actor, action: "receive" }, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        const po = await lockPurchaseOrder(tx, identity.po_id);
        assertPurchaseCategory(actor, po, "receive");
        const incoming = await lockIncoming(tx, identity.id);
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.incoming_id) return null;
        if (incoming.status === "AWAITING_RECEIPT" || incoming.status === "CANCELLED") throw stateInvalid("Incoming belum diterima atau sudah dibatalkan");
        if (incoming.version !== data.expected_version) throw staleVersion();
        if (po.version !== data.expected_po_version) throw staleVersion();
        const lot = (await lockIncomingLots(tx, incoming.id, [item])).get(item.lot_slug)!;
        // BR7: a lot with an active count is never counted again. The user corrects the last count first.
        if (lot.counted_at !== null) throw lotAlreadyCounted(lot.lot_code);

        const context = { tx, incoming, po, actor, occurredOn, idempotency };
        const posted = await postCount(context, item, lot);
        await notifyCountDifference(context, posted);
        if (posted.coverageMoved) await updatePurchaseOrderCoverage(tx, po.id, data.expected_po_version, actor.email);
        return storeResult(tx, idempotency, incoming.id);
    }, TX_OPTIONS));
};
