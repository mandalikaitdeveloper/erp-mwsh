import { createHash } from "node:crypto";
import prisma from "../../../config/prisma.js";
import type { RequestUser } from "../../../types/index.js";
import { seedItemOrderedPo, type ItemQcPo } from "../../purchase/po/po-item-qc.fixture.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";

// T6b: an AWAITING_RECEIPT item Incoming for the service-level receive tests. Rows are inserted directly: the QC incoming service, the
// routes, and PO Tracking do not load until T6c to T8b (plan N1), so this fixture imports none of them. The Incoming and its item use
// the BR15 names (`delivery_note_*`). Test code only.
const ACTOR = "qc-receive-fixture@test.local";

export const RECEIVE_ACTOR: RequestUser = { id: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], email: ACTOR, is_system: true };

export const today = (): string =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

export type AwaitingReceive = {
    po: ItemQcPo;
    incoming_id: string;
    incoming_slug: string;
    incoming_item_id: string;
    version: number;
};

/**
 * One item PO (line unit = item unit unless `ratio` is set: item-unit quantity of 1 line unit) and one AWAITING_RECEIPT incoming that
 * allocates `qty` of line 0, with a delivery note file and a Packing List file (final-decision BR24). `coverage_rule` DIRECT keeps the
 * destination of the arrival on the item row (BR14).
 */
export const seedAwaitingReceive = async (input: { qty: number; ordered?: number; ratio?: number; documents?: boolean; coverage_rule?: "DIRECT" | "COUNT"; po?: ItemQcPo }): Promise<AwaitingReceive> => {
    const tag = crypto.randomUUID().slice(0, 8);
    // `ordered` is the PO quantity when it is above the allocation of the Incoming (the rest stays open on the PO).
    // `po` adds one more Incoming (a second shipment) to a PO that another call made; its version must be the current one.
    const po = input.po ?? await seedItemOrderedPo([input.ordered ?? input.qty]);
    if (input.ratio !== undefined) {
        await prisma.purchaseOrderItem.update({ where: { id: po.po_item_ids[0]! }, data: { item_unit_ratio_n: input.ratio, item_unit_ratio_d: 1 } });
    }
    const incoming = await prisma.qCIncoming.create({
        data: {
            slug: `qrc-in-${tag}`, incoming_number: `QCI-QRC-${tag}`.slice(0, 30), po_id: po.po_id, qc_warehouse_id: po.qc_warehouse_id,
            destination_warehouse_id: po.warehouse_id, destination_kind: "RM", coverage_rule: input.coverage_rule ?? "DIRECT",
            delivery_note_number: `SJ-${tag}`, delivery_note_date: new Date(), status: "AWAITING_RECEIPT",
            created_by: ACTOR, created_by_id: "qc-receive-fixture",
        },
    });
    const incomingItem = await prisma.qCIncomingItem.create({
        data: {
            slug: `qrc-in-item-${tag}`, incoming_id: incoming.id, po_id: po.po_id, po_item_id: po.po_item_ids[0]!, item_id: po.item_ids[0]!, item_type: "RM",
            delivery_note_qty: input.qty, allocated_qty: input.qty, destination_warehouse_id: po.warehouse_id, destination_kind: "RM",
        },
    });
    if (input.documents !== false) {
        await prisma.qCAttachment.createMany({
            data: (["DELIVERY_NOTE", "PACKING_LIST"] as const).map((document_type) => {
                const fileTag = crypto.randomUUID().slice(0, 8);
                return {
                    slug: `qcat-qrc-${fileTag}`, owner_type: "INCOMING" as const, incoming_id: incoming.id, document_type, title: `${document_type} ${fileTag}`,
                    file_key: `qc-receive-fixture/${fileTag}.pdf`, original_name: "fixture.pdf", mime_type: "application/pdf", size_bytes: 1024, uploaded_by: ACTOR,
                    idempotency_key: crypto.randomUUID(), request_hash: createHash("sha256").update(fileTag).digest("hex"),
                };
            }),
        });
    }
    return { po, incoming_id: incoming.id, incoming_slug: incoming.slug, incoming_item_id: incomingItem.id, version: incoming.version };
};

/** The request of `receive` for `rows` of line 0 (quantities in the line unit). */
export const receiveBody = (ctx: AwaitingReceive, rows: Array<{ qty: number; batch?: string }>, over: { key?: string; received_on?: string } = {}) => ({
    expected_version: ctx.version,
    expected_po_version: ctx.po.version,
    idempotency_key: over.key ?? crypto.randomUUID(),
    received_on: over.received_on ?? today(),
    items: rows.map((row) => ({ po_item_slug: ctx.po.po_item_slugs[0]!, received_qty: row.qty, ...(row.batch === undefined ? {} : { supplier_batch: row.batch }) })),
});

/** Removes the rows of this fixture and of the PO fixture, the item stock first. The QC Warehouse is shared and stays. */
export const cleanupAwaitingReceives = async (): Promise<void> => {
    const mine = { po: { supplier: { code: { startsWith: "PIQC-S-" } } } };
    const items = { item: { sku: { startsWith: "PIQC-" } } };
    await prisma.qCAuditEvent.deleteMany({ where: { incoming: mine } });
    // The guard qc_inspection_lines_frozen refuses a row delete of a box line; TRUNCATE fires no row trigger (as qc.fixture.ts).
    await prisma.$executeRaw`TRUNCATE TABLE "qc_count_box_findings", "qc_count_box_lines", "qc_lot_box_lines"`;
    await prisma.qCLot.deleteMany({ where: { incoming: mine } });
    await prisma.$transaction([
        prisma.qCAttachment.deleteMany({ where: { incoming: mine } }),
        prisma.qCIncomingItem.deleteMany({ where: { incoming: mine } }),
        prisma.qCIncoming.deleteMany({ where: mine }),
    ]);
    await prisma.purchaseReceiptItem.deleteMany({ where: { po_item: mine } });
    await prisma.itemStockMovement.deleteMany({ where: items });
    await prisma.itemStockBalance.deleteMany({ where: items });
    await prisma.purchaseReceipt.deleteMany({ where: mine });
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
};
