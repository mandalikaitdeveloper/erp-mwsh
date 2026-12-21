import prisma from "../../config/prisma.js";
import { ensureQcWarehouse } from "../fixtures/qc-warehouse.js";
import { seedLegacyReceipt, seedOrderedPo, type OrderedPoFixture } from "../purchase/receipt/receipt.fixtures.js";

// S4-2b T10 (N5): the old rows that the item suites need only to prove BR3 (an old row is hidden). The rows are inserted
// directly (plan S4-1 N11 pattern), because the LEGACY incoming create service is gone (T20). A row carries `rm_id` and no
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
            coverage_rule: "COUNT", delivery_note_number: `SJ-OLD-${tag}`, delivery_note_date: new Date(), status: "AWAITING_RECEIPT",
            created_by: ACTOR, created_by_id: "qc-old-row-fixture",
        },
        select: { id: true, slug: true },
    });
    await prisma.qCIncomingItem.create({
        data: {
            slug: `qcold-in-item-${tag}`, incoming_id: incoming.id, po_id: po.po_id, po_item_id: po.po_item_ids[0]!, rm_id: po.rm_ids[0]!,
            delivery_note_qty: qty, allocated_qty: qty,
        },
    });
    return { incoming_id: incoming.id, incoming_slug: incoming.slug, po_slug: po.po_slug };
};

/**
 * One posted CONSUMPTION goods issue of an OLD lot (S4-2b T14, BR3): an old-row PO with its legacy receipt, an incoming item and a
 * lot on the RM key, and the issue with its one line. The rows are inserted directly; `cleanupQcIncoming` removes them.
 */
export const seedOldRowIssue = async (): Promise<{ issue_slug: string; issue_number: string; lot_slug: string }> => {
    const po = await seedOrderedPo({ version: 1, ordered_quantities: [10] });
    const receipt = await seedLegacyReceipt(po, [{ item_index: 0, qty: 10 }]);
    const old = await seedOldRowIncoming(po, 10);
    const qc = await ensureQcWarehouse();
    const tag = crypto.randomUUID().slice(0, 8);
    const incomingItem = await prisma.qCIncomingItem.findFirstOrThrow({ where: { incoming_id: old.incoming_id }, select: { id: true } });
    const lot = await prisma.qCLot.create({
        data: {
            slug: `qcold-lot-${tag}`, lot_code: `QCL-OLD-${tag}`, incoming_id: old.incoming_id, incoming_item_id: incomingItem.id,
            po_item_id: po.po_item_ids[0]!, rm_id: po.rm_ids[0]!, qc_warehouse_id: qc.id, receipt_item_id: receipt.items[0]!.id,
            received_qty: 10, accepted_qty: 10, hold_qty: 8, issued_permanent_qty: 2, counted_at: new Date(),
            stock_place: "QC_WAREHOUSE",
        },
        select: { id: true, slug: true },
    });
    const issue = await prisma.qCIssue.create({
        data: {
            slug: `qcold-issue-${tag}`, issue_number: `QCG-OLD-${tag}`, type: "CONSUMPTION", purpose: "SAMPLING", qc_warehouse_id: qc.id,
            occurred_on: new Date(), recipient_name: "Lab QC", reason: "Sampel uji", created_by: ACTOR, created_by_id: "qc-old-row-fixture",
        },
        select: { id: true, slug: true, issue_number: true },
    });
    await prisma.qCIssueItem.create({
        data: { slug: `qcold-issue-item-${tag}`, issue_id: issue.id, lot_id: lot.id, qc_warehouse_id: qc.id, source_condition: "HOLD", issued_qty: 2 },
    });
    return { issue_slug: issue.slug, issue_number: issue.issue_number, lot_slug: lot.slug };
};
