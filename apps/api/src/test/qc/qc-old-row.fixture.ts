import prisma from "../../config/prisma.js";
import { ensureQcWarehouse } from "../fixtures/qc-warehouse.js";
import type { OrderedPoFixture } from "../purchase/receipt/receipt.fixtures.js";

// S4-2b T10 (N5): the old rows that the item suites need only to prove BR3 (an old row is hidden). The rows are inserted
// directly (plan S4-1 N11 pattern), because the LEGACY `incomingService.create` goes in T20. A row carries `rm_id` and no
// `item_id`. Remove the rows with `cleanupQcIncoming` (`incoming.fixture.ts`), which also removes the PO of `seedOrderedPo`.
// Test code only.
const ACTOR = "qc-old-row-fixture@test.local";

export type OldRowIncoming = { incoming_id: string; incoming_slug: string; po_slug: string };

/** One AWAITING_RECEIPT incoming of an old-row PO (`seedOrderedPo`): an incoming item on the RM key, no lot. */
export const seedOldRowIncoming = async (po: Pick<OrderedPoFixture, "po_id" | "po_slug" | "rm_ids" | "po_item_ids">, qty = 10): Promise<OldRowIncoming> => {
    const qc = await ensureQcWarehouse();
    const tag = crypto.randomUUID().slice(0, 8);
    const incoming = await prisma.qCIncoming.create({
        data: {
            slug: `qcold-in-${tag}`, incoming_number: `QCI-OLD-${tag}`.slice(0, 30), po_id: po.po_id, qc_warehouse_id: qc.id,
            coverage_rule: "COUNT", sj_number: `SJ-OLD-${tag}`, sj_date: new Date(), status: "AWAITING_RECEIPT",
            created_by: ACTOR, created_by_id: "qc-old-row-fixture",
        },
        select: { id: true, slug: true },
    });
    await prisma.qCIncomingItem.create({
        data: {
            slug: `qcold-in-item-${tag}`, incoming_id: incoming.id, po_id: po.po_id, po_item_id: po.po_item_ids[0]!, rm_id: po.rm_ids[0]!,
            sj_qty: qty, allocated_qty: qty,
        },
    });
    return { incoming_id: incoming.id, incoming_slug: incoming.slug, po_slug: po.po_slug };
};
