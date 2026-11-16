import { Prisma, type PurchaseOrderStatus, type QCDestinationKind, type QCHandoverStatus, type QCIncomingStatus } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { deleteItems } from "../fg/fg-item.fixture.js";

/*
 * Plan T5 fixtures: the documents that the role removal guards and the fractional obligation read
 * (docs/modules/inventory/item-master/flow.md#roles, #fractional-obligation). Rows are written directly,
 * so the tests reach no QC, purchase, forecast, or Prodev service (N9). Every row carries the prefix.
 */

export const ROLE_PREFIX = "RT5-";
const SLUG = "rt5-";
const ACTOR = "rt5@test.local";
const ACTOR_ID = "00000000-0000-4000-8000-0000000000t5".replace("t5", "05");

export type RoleWarehouses = { rm: string; fg: string; qc: string };

let sequence = 0;
const next = (label: string) => `${label}${Date.now().toString(36)}${(sequence += 1).toString(36)}`.slice(0, 20);

export async function seedWarehouses(): Promise<RoleWarehouses> {
    const rm = await prisma.warehouse.create({ data: { slug: `${SLUG}wh-rm`, name: "RT5 RM", type: ["RAW_MATERIAL"] } });
    const fg = await prisma.warehouse.create({ data: { slug: `${SLUG}wh-fg`, name: "RT5 FG", type: ["FINISH_GOODS"] } });
    const qc = await prisma.warehouse.create({ data: { slug: `${SLUG}wh-qc`, name: "RT5 QC", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING" } });
    return { rm: rm.id, fg: fg.id, qc: qc.id };
}

export async function seedSupplier(isFragrance = false): Promise<number> {
    const code = next("RT5").slice(0, 15);
    const supplier = await prisma.supplier.create({ data: { code, slug: `${SLUG}${code.toLowerCase()}`, name: `${ROLE_PREFIX}Supplier`, is_fragrance: isFragrance } });
    return supplier.id;
}

export async function linkSupplier(itemId: string, isFragrance: boolean): Promise<void> {
    const supplierId = await seedSupplier(isFragrance);
    await prisma.supplierMaterial.create({ data: { supplier_id: supplierId, raw_material_id: itemId, currency: "IDR", unit_price: 1 } });
}

export type SeededPoLine = { poId: string; poItemId: string };

/** A PO with one line of the item. */
export async function seedPoLine(input: {
    itemId: string;
    status: PurchaseOrderStatus;
    destinationWarehouseId: string | null;
    orderedQty: Prisma.Decimal.Value;
}): Promise<SeededPoLine> {
    const supplierId = await seedSupplier();
    const slug = `${SLUG}po-${next("")}`;
    const po = await prisma.purchaseOrder.create({
        data: {
            slug,
            supplier_id: supplierId,
            destination_warehouse_id: input.destinationWarehouseId,
            source: "MANUAL",
            status: input.status,
            currency: "IDR",
            exchange_rate: 1,
            po_date: new Date(Date.UTC(2026, 10, 1)),
            total_amount: 100,
            total_amount_idr: 100,
            subtotal_amount: 100,
            subtotal_amount_idr: 100,
            supplier_payable_amount: 100,
            supplier_payable_amount_idr: 100,
            created_by: ACTOR,
            updated_by: ACTOR,
        },
    });
    const line = await prisma.purchaseOrderItem.create({
        data: {
            slug: `${slug}-l1`,
            po_id: po.id,
            rm_id: input.itemId,
            rm_name_snapshot: `${ROLE_PREFIX}line`,
            ordered_qty: input.orderedQty,
            unit_price: 1,
        },
    });
    return { poId: po.id, poItemId: line.id };
}

export type SeededLot = SeededPoLine & { incomingId: string; lotId: string; qcWarehouseId: string; destinationWarehouseId: string };

/**
 * A received QC incoming with one lot of the item. `custody` = quantity still in QC custody (GOOD); the
 * rest of the received quantity is handed over. An INSPECTION_COMPLETED incoming with custody 0 is closed.
 */
export async function seedQcLot(input: {
    itemId: string;
    warehouses: RoleWarehouses;
    qty: Prisma.Decimal.Value;
    custody?: Prisma.Decimal.Value;
    incomingStatus?: QCIncomingStatus;
    destinationKind?: QCDestinationKind;
}): Promise<SeededLot> {
    const destinationKind = input.destinationKind ?? "RM";
    const destinationWarehouseId = destinationKind === "FG" ? input.warehouses.fg : input.warehouses.rm;
    const qty = new Prisma.Decimal(input.qty);
    const custody = new Prisma.Decimal(input.custody ?? input.qty);
    const line = await seedPoLine({ itemId: input.itemId, status: "PARTIALLY_RECEIVED", destinationWarehouseId, orderedQty: qty.plus(10) });
    const tag = next("");
    const receipt = await prisma.purchaseReceipt.create({
        data: {
            slug: `${SLUG}rc-${tag}`, receipt_number: `RT5${tag}`.slice(0, 20), po_id: line.poId, warehouse_id: input.warehouses.qc,
            type: "RECEIPT", receipt_date: new Date(Date.UTC(2026, 10, 2)), idempotency_key: crypto.randomUUID(),
            request_hash: "rt5", po_version: 1, created_by: ACTOR,
        },
    });
    const receiptItem = await prisma.purchaseReceiptItem.create({
        data: { slug: `${SLUG}ri-${tag}`, receipt_id: receipt.id, po_id: line.poId, po_item_id: line.poItemId, type: "RECEIPT", qty, created_by: ACTOR },
    });
    const incoming = await prisma.qCIncoming.create({
        data: {
            slug: `${SLUG}in-${tag}`, incoming_number: `RT5-IN-${tag}`.slice(0, 30), po_id: line.poId,
            qc_warehouse_id: input.warehouses.qc, destination_warehouse_id: destinationWarehouseId, destination_kind: destinationKind,
            sj_number: `SJ-${tag}`, sj_date: new Date(Date.UTC(2026, 10, 2)), status: input.incomingStatus ?? "INSPECTION_COMPLETED",
            received_on: new Date(Date.UTC(2026, 10, 2)), receipt_id: receipt.id, created_by: ACTOR, created_by_id: ACTOR_ID,
        },
    });
    const incomingItem = await prisma.qCIncomingItem.create({
        data: { slug: `${SLUG}ii-${tag}`, incoming_id: incoming.id, po_id: line.poId, po_item_id: line.poItemId, rm_id: input.itemId, sj_qty: qty, received_qty: qty },
    });
    const lot = await prisma.qCLot.create({
        data: {
            slug: `${SLUG}lot-${tag}`, lot_code: `RT5-${tag}`, incoming_id: incoming.id, incoming_item_id: incomingItem.id,
            po_item_id: line.poItemId, rm_id: input.itemId, qc_warehouse_id: input.warehouses.qc, destination_warehouse_id: destinationWarehouseId,
            receipt_item_id: receiptItem.id, received_qty: qty, accepted_qty: qty, good_qty: custody, handed_over_qty: qty.minus(custody),
        },
    });
    return { ...line, incomingId: incoming.id, lotId: lot.id, qcWarehouseId: input.warehouses.qc, destinationWarehouseId };
}

/** A handover of the lot with the given status and quantity. */
export async function seedHandover(lot: SeededLot, status: QCHandoverStatus, kind: QCDestinationKind, qty: Prisma.Decimal.Value = 1): Promise<string> {
    const tag = next("");
    const handover = await prisma.qCHandover.create({
        data: {
            slug: `${SLUG}ho-${tag}`, handover_number: `RT5-HO-${tag}`.slice(0, 30), status,
            source_warehouse_id: lot.qcWarehouseId, destination_warehouse_id: lot.destinationWarehouseId, destination_kind: kind,
            occurred_on: new Date(Date.UTC(2026, 10, 3)), created_by: ACTOR, created_by_id: ACTOR_ID,
            // CHECK qc_handovers_cancel_check. RECEIVED and REVERSED need a posting group: use the QC service for those.
            ...(status === "CANCELLED" && { cancelled_at: new Date(), cancel_reason: "RT5 fixture" }),
        },
    });
    await prisma.qCHandoverItem.create({
        data: {
            slug: `${SLUG}hi-${tag}`, handover_id: handover.id, lot_id: lot.lotId, source_warehouse_id: lot.qcWarehouseId,
            destination_warehouse_id: lot.destinationWarehouseId, qty,
        },
    });
    return handover.id;
}

export async function seedStock(itemId: string, locationId: string, condition: "GOOD" | "HOLD" | "REJECT", qty: Prisma.Decimal.Value, period = new Date(Date.UTC(2026, 10, 1))): Promise<void> {
    await prisma.itemStock.create({ data: { item_id: itemId, location_id: locationId, stock_condition: condition, period_month: period, qty } });
}

export async function seedWorkOrder(itemId: string, year: number, month: number): Promise<void> {
    await prisma.rMWorkOrder.create({ data: { rm_id: itemId, year, month, quantity: 5, created_by: ACTOR } });
}

/** A recipe of `fgId` that uses `rmId` as a component. */
export async function seedRecipe(fgId: string, rmId: string): Promise<void> {
    await prisma.fGRecipe.create({ data: { fg_id: fgId } });
    await prisma.fGRecipeItem.create({ data: { fg_id: fgId, rm_id: rmId, quantity: 1 } });
}

/** An OPEN (or FINISHED) Prodev projection with `memberId` as member and `referenceId` as its reference FG. */
export async function seedProdevMember(memberId: string, referenceId: string, status: "OPEN" | "FINISHED" = "OPEN"): Promise<void> {
    const tag = next("");
    const group = await prisma.forecastGroup.create({ data: { name: `${ROLE_PREFIX}G ${tag}`, name_key: `${SLUG}g-${tag}` } });
    const reference = await prisma.forecastGroup.create({ data: { name: `${ROLE_PREFIX}R ${tag}`, name_key: `${SLUG}r-${tag}` } });
    const projection = await prisma.prodevProjection.create({
        data: { forecast_group_id: group.id, reference_group_id: reference.id, launch_month: 1, launch_year: 2027, horizon: 3, status, created_by: ACTOR },
    });
    await prisma.prodevProjectionMember.create({ data: { fg_id: memberId, projection_id: projection.id, reference_fg_id: referenceId } });
}

/** Deletes every fixture row of the prefix, children first. */
export async function cleanupRoleFixtures(): Promise<void> {
    const items = await prisma.item.findMany({ where: { sku: { startsWith: ROLE_PREFIX } }, select: { id: true } });
    const ids = items.map((item) => item.id);
    const lots = await prisma.qCLot.findMany({ where: { rm_id: { in: ids } }, select: { id: true } });
    await prisma.qCHandoverItem.deleteMany({ where: { lot_id: { in: lots.map((lot) => lot.id) } } });
    await prisma.qCHandover.deleteMany({ where: { slug: { startsWith: `${SLUG}ho-` } } });
    await prisma.qCLot.deleteMany({ where: { rm_id: { in: ids } } });
    await prisma.qCIncomingItem.deleteMany({ where: { rm_id: { in: ids } } });
    await prisma.qCIncoming.deleteMany({ where: { slug: { startsWith: `${SLUG}in-` } } });
    await prisma.purchaseReceiptItem.deleteMany({ where: { slug: { startsWith: `${SLUG}ri-` } } });
    await prisma.purchaseReceipt.deleteMany({ where: { slug: { startsWith: `${SLUG}rc-` } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { rm_id: { in: ids } } });
    await prisma.purchaseOrder.deleteMany({ where: { slug: { startsWith: `${SLUG}po-` } } });
    await prisma.rMWorkOrder.deleteMany({ where: { rm_id: { in: ids } } });
    await prisma.fGRecipeItem.deleteMany({ where: { OR: [{ rm_id: { in: ids } }, { fg_id: { in: ids } }] } });
    await prisma.fGRecipe.deleteMany({ where: { fg_id: { in: ids } } });
    const projections = await prisma.prodevProjectionMember.findMany({ where: { fg_id: { in: ids } }, select: { projection_id: true } });
    await prisma.prodevProjectionMember.deleteMany({ where: { OR: [{ fg_id: { in: ids } }, { reference_fg_id: { in: ids } }] } });
    await prisma.prodevProjection.deleteMany({ where: { id: { in: projections.map((row) => row.projection_id) } } });
    await prisma.forecastGroup.deleteMany({ where: { name_key: { startsWith: SLUG } } });
    await deleteItems({ sku: { startsWith: ROLE_PREFIX } });
    await prisma.supplier.deleteMany({ where: { slug: { startsWith: SLUG } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: SLUG } } });
    await prisma.loggingActivity.deleteMany({ where: { description: { contains: ROLE_PREFIX } } });
}
