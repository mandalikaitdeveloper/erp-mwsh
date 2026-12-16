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
import { postCounts, type CountIncomingInput } from "./internal/incoming-count-posting.shared.js";

// QC Incoming, count part: the counts of the lots and their supplier coverage. The count correction (Koreksi Hitung) stands in
// internal/incoming-count-posting.shared.ts. Lock order: incoming.service.ts.

export type { CountIncomingInput };

export const countItemsHash = (items: CountIncomingInput["count_items"]) =>
    items.map((item) => ({
        lot_slug: item.lot_slug,
        expected_lot_version: item.expected_lot_version,
        matches_sj: item.matches_sj,
        actual_qty: item.actual_qty === undefined ? null : new Prisma.Decimal(item.actual_qty).toFixed(2),
        reason: item.reason?.trim() || null,
        over_receipt_reason: item.over_receipt_reason?.trim() || null,
    })).sort((left, right) => left.lot_slug.localeCompare(right.lot_slug));

/**
 * Records counts on the server date. A non-zero delta against the accepted quantity writes an immutable
 * PurchaseReceiptQuantityCorrection, moves HOLD through the ledger, and changes the supplier coverage and
 * the PO status in the same transaction. A zero delta records only the count. The SJ and receipt stay unchanged.
 */
export const recordCounts = async (slug: string, data: CountIncomingInput, actor: QCActor): Promise<IncomingResult> => {
    const idempotency: QCIdempotency = {
        scope: qcScope("QC_INCOMING_COUNT", actor.id),
        key: data.idempotency_key,
        hash: qcRequestHash({ slug, expected_version: data.expected_version, expected_po_version: data.expected_po_version, items: countItemsHash(data.count_items) }),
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
        const lots = await lockIncomingLots(tx, incoming.id, data.count_items);

        // BR7: a lot with an active count is never counted again. The user corrects the last count first.
        for (const row of data.count_items) {
            const lot = lots.get(row.lot_slug)!;
            if (lot.counted_at !== null) throw lotAlreadyCounted(lot.lot_code);
        }

        const { coverageMoved } = await postCounts({ tx, incoming, po, actor, occurredOn, idempotency }, data.count_items, lots);
        if (coverageMoved) await updatePurchaseOrderCoverage(tx, po.id, data.expected_po_version, actor.email);
        return storeResult(tx, idempotency, incoming.id);
    }, TX_OPTIONS));
};
