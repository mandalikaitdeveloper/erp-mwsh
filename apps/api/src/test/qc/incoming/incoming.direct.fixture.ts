import prisma from "../../../config/prisma.js";
import { loadSupplierCoverage, type SupplierCoverageRow } from "../../../lib/purchase-coverage/coverage.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { itemBalance } from "../../fixtures/transfer.js";
import { ensureQcWarehouse } from "../../fixtures/qc-warehouse.js";
import { cleanupTracking, day, seedItemTrackingPo } from "../../purchase/tracking/tracking.fixture.js";
import { cleanupShipping } from "../../purchase/tracking/tracking.shipping.fixture.js";
import { addFgLine, cleanupQcItemFixture, seedMainWarehouses, shipItemPo } from "../qc-item.fixture.js";
import { cleanupQcIncoming, jakartaDate, SYSTEM_ACTOR } from "./incoming.fixture.js";

// S4-2b T11: the part B scenario on ITEM rows (BR13, BR14). Item PO: an RM item (100 ordered, 60 shipped) and an FG item (`KTP-GOR`
// style, 50 ordered and shipped). The shipment save sends the RM item to the main RM Warehouse W1 and the FG item to the main FG
// Warehouse F1 (the FG option). `Terima Fisik` posts HOLD at the QC Warehouse Q, never at the destination (back-merge BR5, AC6); the
// destination is the target of the later `Penyerahan`. The Kertas Tester pair scenario of main (RM, FG pair) is gone with BR13.
// Back-merge T6d: this is the item fixture of staging again, with the BR15 names. Shared by the receive and QC suites.
// Clean up with `cleanupDirectScenario`.

export const tag = () => crypto.randomUUID().slice(0, 8);

/** The cleanup order of every item incoming suite: QC rows, tracking and shipping rows, the item fixture warehouses, then Q again. */
export const cleanupDirectScenario = async (): Promise<void> => {
    await cleanupQcIncoming();
    await cleanupTracking();
    await cleanupShipping();
    await cleanupQcItemFixture();
    await ensureQcWarehouse();
};

export const seedDirectScenario = async () => {
    const warehouses = await seedMainWarehouses();
    const po = await seedItemTrackingPo({ quantities: [100] });
    const fgLine = await addFgLine(po, 50);
    const { incoming: row, outcome } = await shipItemPo(po, {
        destination: warehouses.w1.slug,
        items: [
            { po_item_slug: po.po_item_slugs[0]!, quantity: 60 },
            { po_item_slug: fgLine.po_item_slug, quantity: 50, destination_warehouse_slug: warehouses.f1.slug },
        ],
    });
    await prisma.qCIncoming.update({ where: { id: row.id }, data: { delivery_note_number: `SJ-${tag()}`, delivery_note_date: new Date(`${jakartaDate()}T00:00:00.000Z`) } });
    const incoming = await incomingService.detail(row.slug, SYSTEM_ACTOR);
    // Index 0 is the RM item (SHR), index 1 the FG item.
    const itemIds = [po.item_ids[0]!, fgLine.item_id];
    const poItemIds = [po.po_item_ids[0]!, fgLine.po_item_id];
    const poItemSlugs = [po.po_item_slugs[0]!, fgLine.po_item_slug];
    const shipment = await prisma.purchaseTrackingShipment.findFirstOrThrow({ where: { slug: outcome.shipment.slug } });
    return { po, fgLine, ...warehouses, qcWarehouse: warehouses.qc, incoming, itemIds, poItemIds, poItemSlugs, shipment };
};
export type Scenario = Awaited<ReturnType<typeof seedDirectScenario>>;

/** Receive rows by item index (0 the RM item, 1 the FG item); `destination` is the QC change of BR13 (a main Warehouse slug). */
export const receiveRequest = (s: Scenario, rows: Array<{ index: number; qty: number; destination?: string }>, key = crypto.randomUUID()) => ({
    expected_version: s.incoming.version,
    expected_po_version: s.incoming.po.version,
    idempotency_key: key,
    received_on: jakartaDate(),
    items: rows.map((row) => ({
        po_item_slug: s.poItemSlugs[row.index]!,
        received_qty: row.qty,
        ...(row.destination !== undefined && { destination_warehouse_slug: row.destination }),
    })),
});

/** Count of movements of one item at one Warehouse and condition in the item ledger. */
export const movementsOf = (itemId: string, warehouseId: string, condition: "GOOD" | "HOLD" | "REJECT" = "GOOD") =>
    prisma.itemStockMovement.count({ where: { item_id: itemId, warehouse_id: warehouseId, stock_condition: condition } });

/** The live item balance as a number (a missing row reads as zero). */
export const qtyAt = async (itemId: string, warehouseId: string, condition: "GOOD" | "HOLD" | "REJECT" = "GOOD"): Promise<number> =>
    (await itemBalance(itemId, warehouseId, condition)).qty;

export const openQtyOf = async (s: Scenario, index: number): Promise<number> => {
    const rows = await loadSupplierCoverage(prisma, [s.po.po_id]);
    const row = rows.find((line: SupplierCoverageRow) => line.po_item_id === s.poItemIds[index]);
    return Number(row?.open_qty ?? -1);
};

/**
 * One shipment of 60 (item PO, RM item) linked to an AWAITING_RECEIPT incoming (shipment-arrival BR8, BR10, BR20), made through the
 * real shipment save with a Surat Jalan file (BR2, S4-2b T8). The ship date, ETA, and SJ date are set on the rows after the save,
 * because the item save sets the ship date from today (BR39 input is T43). `arrived_on` stays empty until Terima Fisik (BR16).
 */
export const seedLinkedIncoming = async (over: { shipped_on?: Date | null; eta_date?: Date | null; delivery_note_date?: string } = {}) => {
    const warehouses = await seedMainWarehouses();
    const po = await seedItemTrackingPo({ quantities: [100] });
    const { incoming: row, outcome } = await shipItemPo(po, { destination: warehouses.w1.slug, items: [{ po_item_slug: po.po_item_slugs[0]!, quantity: 60 }] });
    const shipmentRow = await prisma.purchaseTrackingShipment.findFirstOrThrow({ where: { slug: outcome.shipment.slug }, select: { id: true } });
    const shipment = await prisma.purchaseTrackingShipment.update({
        where: { id: shipmentRow.id },
        data: {
            shipped_on: over.shipped_on === undefined ? day("2026-11-10") : over.shipped_on,
            ...(over.eta_date !== undefined && { eta_date: over.eta_date }),
        },
    });
    await prisma.qCIncoming.update({ where: { id: row.id }, data: { delivery_note_number: `SJ-${tag()}`, delivery_note_date: new Date(`${over.delivery_note_date ?? jakartaDate()}T00:00:00.000Z`) } });
    const incoming = await incomingService.detail(row.slug, SYSTEM_ACTOR);
    return { po, shipment, destination: warehouses.w1, warehouses, incoming };
};

export const receiveLinked = (linked: Awaited<ReturnType<typeof seedLinkedIncoming>>, receivedOn: string, key = crypto.randomUUID()) => ({
    expected_version: linked.incoming.version,
    expected_po_version: linked.incoming.po.version,
    idempotency_key: key,
    received_on: receivedOn,
    items: [{ po_item_slug: linked.po.po_item_slugs[0]!, received_qty: 60 }],
});
