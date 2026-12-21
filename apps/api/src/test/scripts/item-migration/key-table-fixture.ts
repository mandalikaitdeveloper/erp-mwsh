import prisma from "../../../config/prisma.js";
import { createSupplier, createWarehouse } from "./legacy-fixture.js";

// Rows of the ADR 0029 tables keyed by an old FG or RM id (plan T8, N3). Each seed helper writes one legacy row per
// table through the Prisma delegates. `cleanupKeyRows` removes the rows before the item world is cleaned: after a
// stage ran, they point at items with a RESTRICT foreign key.

const made = {
    fg: [] as string[], rm: [] as string[],
    lot: [] as string[], incomingItem: [] as string[], incoming: [] as string[], receiptItem: [] as string[], receipt: [] as string[],
    poItem: [] as string[], po: [] as string[],
    projection: [] as string[], group: [] as string[],
};

const MONTH = { month: 1, year: 2027 } as const;
const FORECAST_DATES = { forecast_for: new Date("2027-01-01T00:00:00.000Z"), generated_in: new Date("2026-12-01T00:00:00.000Z") };

/** Tables of ADR 0029 with an FG key: table → old key column. */
export const FG_KEY_TABLES = {
    forecasts: "fg_id", fg_safety_stocks: "fg_id", finish_good_forecast_params: "fg_id",
    prodev_projection_members: "fg_id", prodev_sales_copies: "fg_id", prodev_forecasts: "fg_id", discontinue_anchors: "fg_id",
} as const;

/** Tables of ADR 0029 with an RM key: table → old key column. */
export const RM_KEY_TABLES = {
    raw_material_forecast_params: "rm_id", rm_forecasts: "rm_id", rm_safety_stocks: "rm_id", rm_work_orders: "rm_id", rm_need_overrides: "rm_id",
    rm_recommendation_corrections: "rm_id", rm_work_order_changes: "rm_id", rm_planning_visibilities: "rm_id", rm_planning_notes: "rm_id",
    rm_planning_note_revisions: "rm_id", rm_forecast_model_decisions: "rm_id", purchase_order_items: "rm_id", qc_incoming_items: "rm_id",
    qc_lots: "rm_id", prodev_recommendation_corrections: "rm_id",
} as const;

/** A prodev projection with its two forecast groups. The member, sales copy, and forecast rows hang on it. */
async function createProjection(): Promise<string> {
    const suffix = crypto.randomUUID().slice(0, 8);
    const target = await prisma.forecastGroup.create({ data: { name: `IMIG G1 ${suffix}`, name_key: `imig g1 ${suffix}` } });
    const reference = await prisma.forecastGroup.create({ data: { name: `IMIG G2 ${suffix}`, name_key: `imig g2 ${suffix}` } });
    made.group.push(target.id, reference.id);
    const projection = await prisma.prodevProjection.create({
        data: { forecast_group_id: target.id, reference_group_id: reference.id, launch_month: 2, launch_year: 2027, horizon: 6, created_by: "imig-test" },
    });
    made.projection.push(projection.id);
    return projection.id;
}

/** One row per FG-keyed table. `referenceFgId` is the reference FG of the prodev member; `anchorRmId` is the anchor RM of the discontinue anchor. */
export async function seedFgKeyRows(fgId: string, options: { referenceFgId: string; anchorRmId: string }): Promise<void> {
    made.fg.push(fgId);
    await prisma.forecast.create({ data: { fg_id: fgId, ...MONTH, base_forecast: 5, final_forecast: 5, ...FORECAST_DATES } });
    await prisma.fGSafetyStock.create({
        data: { fg_id: fgId, ...MONTH, mean_absolute_error: 1, safety_stock_quantity: 2, safety_stock_ratio: 0.5, z_value_used: 1.28 },
    });
    await prisma.finishGoodForecastParam.create({ data: { fg_id: fgId } });
    await prisma.discontinueAnchor.create({ data: { fg_id: fgId, anchor_rm_id: options.anchorRmId, ...MONTH, quantity: 3, created_by: "imig-test" } });

    const projectionId = await createProjection();
    await prisma.prodevProjectionMember.create({ data: { projection_id: projectionId, fg_id: fgId, reference_fg_id: options.referenceFgId } });
    await prisma.prodevSalesCopy.create({ data: { projection_id: projectionId, fg_id: fgId, year: 2026, month: 12, qty: 4 } });
    await prisma.prodevForecast.create({
        data: { projection_id: projectionId, fg_id: fgId, year: 2027, month: 2, model_used: "MA3", base_forecast: 1, final_forecast: 1 },
    });
}

/** One row per RM-keyed table. The PO, QC, and prodev rows need parents: a supplier, a Warehouse, a PO, a receipt, a projection. */
export async function seedRmKeyRows(rmId: string): Promise<void> {
    made.rm.push(rmId);
    await prisma.rawMaterialForecastParam.create({ data: { rm_id: rmId } });
    await prisma.rMForecast.create({ data: { rm_id: rmId, ...MONTH, base_forecast: 5, final_forecast: 5, ...FORECAST_DATES } });
    await prisma.rMSafetyStock.create({
        data: { rm_id: rmId, ...MONTH, mean_absolute_error: 1, safety_stock_quantity: 2, safety_stock_ratio: 0.5, z_value_used: 1.28 },
    });
    await prisma.rMWorkOrder.create({ data: { rm_id: rmId, ...MONTH, quantity: 7, created_by: "imig-test" } });
    await prisma.rMNeedOverride.create({ data: { rm_id: rmId, ...MONTH, quantity: 7, created_by: "imig-test" } });
    await prisma.rMRecommendationCorrection.create({ data: { rm_id: rmId, ...MONTH, created_by: "imig-test" } });
    await prisma.rMWorkOrderChange.create({ data: { rm_id: rmId, ...MONTH, type: "CREATED", after: {}, created_by: "imig-test" } });
    await prisma.rMPlanningVisibility.create({ data: { rm_id: rmId, ...MONTH, hidden_by: "imig-test" } });
    await prisma.rmPlanningNote.create({ data: { rm_id: rmId, ...MONTH, note: "imig", created_by: "imig-test", updated_by: "imig-test" } });
    await prisma.rmPlanningNoteRevision.create({ data: { rm_id: rmId, ...MONTH, note_after: "imig", version_after: 1, changed_by: "imig-test" } });
    await prisma.rmForecastModelDecision.create({
        data: { rm_id: rmId, year: 2027, month: 1, chosen_model: "MA3", reason: "NEW", margin_used: 0 },
    });

    const projectionId = await createProjection();
    await prisma.prodevRecommendationCorrection.create({ data: { projection_id: projectionId, rm_id: rmId, created_by: "imig-test" } });

    await seedPoChain(rmId);
}

/** A PO line of the RM, with a QC incoming item and a QC lot on it (the three tables that reference each other). */
export async function seedPoChain(rmId: string): Promise<{ poId: string; poItemId: string }> {
    const supplierId = await createSupplier(`IMIG-PO-${crypto.randomUUID().slice(0, 6)}`);
    const warehouseId = await createWarehouse();
    const suffix = crypto.randomUUID().slice(0, 8);
    const po = await prisma.purchaseOrder.create({
        data: {
            slug: `imig-po-${suffix}`, supplier_id: supplierId, source: "MANUAL", currency: "IDR", exchange_rate: 1, po_date: new Date("2026-12-01T00:00:00.000Z"),
            total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0, created_by: "imig-test", updated_by: "imig-test",
        },
    });
    made.po.push(po.id);

    const poItem = await prisma.purchaseOrderItem.create({
        data: { slug: `imig-poi-${suffix}`, po_id: po.id, rm_id: rmId, rm_name_snapshot: "IMIG RM", ordered_qty: 10, unit_price: 1 },
    });
    made.poItem.push(poItem.id);
    const poItemId = poItem.id;

    const incoming = await prisma.qCIncoming.create({
        data: { slug: `imig-qi-${suffix}`, incoming_number: `IMIG-QI-${suffix}`, po_id: po.id, qc_warehouse_id: warehouseId, created_by: "imig-test", created_by_id: "imig-test" },
    });
    made.incoming.push(incoming.id);
    const incomingItem = await prisma.qCIncomingItem.create({
        data: { slug: `imig-qii-${suffix}`, incoming_id: incoming.id, po_id: po.id, po_item_id: poItemId, rm_id: rmId, delivery_note_qty: 10 },
    });
    made.incomingItem.push(incomingItem.id);
    const receipt = await prisma.purchaseReceipt.create({
        data: {
            slug: `imig-pr-${suffix}`, receipt_number: `IMIG-PR-${suffix}`, po_id: po.id, warehouse_id: warehouseId, type: "RECEIPT",
            receipt_date: new Date("2026-12-02T00:00:00.000Z"), idempotency_key: crypto.randomUUID(), request_hash: "imig", po_version: 1, created_by: "imig-test",
        },
    });
    made.receipt.push(receipt.id);
    const receiptItem = await prisma.purchaseReceiptItem.create({
        data: { slug: `imig-pri-${suffix}`, receipt_id: receipt.id, po_id: po.id, po_item_id: poItemId, type: "RECEIPT", qty: 10, created_by: "imig-test" },
    });
    made.receiptItem.push(receiptItem.id);
    const lot = await prisma.qCLot.create({
        data: {
            slug: `imig-lot-${suffix}`, lot_code: `IMIG-LOT-${suffix}`, incoming_id: incoming.id, incoming_item_id: incomingItem.id, po_item_id: poItemId,
            rm_id: rmId, qc_warehouse_id: warehouseId, receipt_item_id: receiptItem.id, received_qty: 10, accepted_qty: 10, good_qty: 10,
            // A lot of the old RM key sits in Gudang QC (stock_place has no default, back-merge BR11).
            stock_place: "QC_WAREHOUSE",
        },
    });
    made.lot.push(lot.id);
    return { poId: po.id, poItemId };
}

/** Rows that still point at an old key or at an item, by table, for the test of one table. */
export async function cleanupKeyRows(): Promise<void> {
    await prisma.qCLot.deleteMany({ where: { id: { in: made.lot } } });
    await prisma.qCIncomingItem.deleteMany({ where: { id: { in: made.incomingItem } } });
    await prisma.qCIncoming.deleteMany({ where: { id: { in: made.incoming } } });
    await prisma.purchaseReceiptItem.deleteMany({ where: { id: { in: made.receiptItem } } });
    await prisma.purchaseReceipt.deleteMany({ where: { id: { in: made.receipt } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { id: { in: made.poItem } } });
    await prisma.purchaseOrder.deleteMany({ where: { id: { in: made.po } } });
    await prisma.prodevForecast.deleteMany({ where: { projection_id: { in: made.projection } } });
    await prisma.prodevSalesCopy.deleteMany({ where: { projection_id: { in: made.projection } } });
    await prisma.prodevRecommendationCorrection.deleteMany({ where: { projection_id: { in: made.projection } } });
    await prisma.prodevProjectionMember.deleteMany({ where: { projection_id: { in: made.projection } } });
    await prisma.prodevProjection.deleteMany({ where: { id: { in: made.projection } } });
    await prisma.forecastGroup.deleteMany({ where: { id: { in: made.group } } });

    // The remaining tables hold no parent row: remove by old key, and by item (rows the stage moved to an item).
    const rmIds = { in: made.rm };
    const fgIds = { in: made.fg };
    const items = await prisma.item.findMany({ select: { id: true } });
    const itemIds = { in: items.map((item) => item.id) };
    await prisma.forecast.deleteMany({ where: { OR: [{ fg_id: fgIds }, { item_id: itemIds }] } });
    await prisma.fGSafetyStock.deleteMany({ where: { OR: [{ fg_id: fgIds }, { item_id: itemIds }] } });
    await prisma.finishGoodForecastParam.deleteMany({ where: { OR: [{ fg_id: fgIds }, { item_id: itemIds }] } });
    await prisma.discontinueAnchor.deleteMany({ where: { OR: [{ fg_id: fgIds }, { item_id: itemIds }] } });
    await prisma.rawMaterialForecastParam.deleteMany({ where: { OR: [{ rm_id: rmIds }, { item_id: itemIds }] } });
    await prisma.rMForecast.deleteMany({ where: { OR: [{ rm_id: rmIds }, { item_id: itemIds }] } });
    await prisma.rMSafetyStock.deleteMany({ where: { OR: [{ rm_id: rmIds }, { item_id: itemIds }] } });
    await prisma.rMWorkOrder.deleteMany({ where: { OR: [{ rm_id: rmIds }, { item_id: itemIds }] } });
    await prisma.rMNeedOverride.deleteMany({ where: { OR: [{ rm_id: rmIds }, { item_id: itemIds }] } });
    await prisma.rMRecommendationCorrection.deleteMany({ where: { OR: [{ rm_id: rmIds }, { item_id: itemIds }] } });
    await prisma.rMWorkOrderChange.deleteMany({ where: { OR: [{ rm_id: rmIds }, { item_id: itemIds }] } });
    await prisma.rMPlanningVisibility.deleteMany({ where: { OR: [{ rm_id: rmIds }, { item_id: itemIds }] } });
    await prisma.rmPlanningNoteRevision.deleteMany({ where: { OR: [{ rm_id: rmIds }, { item_id: itemIds }] } });
    await prisma.rmPlanningNote.deleteMany({ where: { OR: [{ rm_id: rmIds }, { item_id: itemIds }] } });
    await prisma.rmForecastModelDecision.deleteMany({ where: { OR: [{ rm_id: rmIds }, { item_id: itemIds }] } });
    for (const list of Object.values(made)) list.length = 0;
}
