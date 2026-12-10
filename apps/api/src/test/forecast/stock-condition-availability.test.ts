import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../config/prisma.js";
import { updateManualRmForecast, updateSafetyRatioRm } from "../../modules/application/forecast/rm/internal/rm-forecast.mutation.shared.js";
import { itemPlanningFixture } from "./rm/fixtures/item-planning.fixture.js";

// ST-08: forecast and planning use GOOD on operational (non-QC) warehouses only.
// S3b-1 T13 removed the old RM list and detail reader test (BR3, L234): the item reader tests own the current stock and Open PO 0 (BR8, BR9).
// Fixture for October 2026: GOOD 50, HOLD 10, REJECT 5 on a STANDARD warehouse and GOOD 20 on a QC warehouse.
const ACTOR = "stock-availability.test@test.local";
const PREFIX = "SCA-";
const OCTOBER = new Date("2026-10-01T00:00:00.000Z");
const ids = { rm: "", rmSlug: "", fg: "", channel: 0, supplier: 0, po: "", std: "", qc: "" };

async function cleanup() {
    await prisma.purchaseOrderItem.deleteMany({ where: { po: { slug: { startsWith: "sca-" } } } });
    await prisma.purchaseOrder.deleteMany({ where: { slug: { startsWith: "sca-" } } });
    await prisma.rMSafetyStock.deleteMany({ where: { rm: { barcode: { startsWith: PREFIX } } } });
    await prisma.rMForecast.deleteMany({ where: { rm: { barcode: { startsWith: PREFIX } } } });
    await prisma.rMStock.deleteMany({ where: { rm: { barcode: { startsWith: PREFIX } } } });
    await prisma.supplierMaterial.deleteMany({ where: { raw_material: { barcode: { startsWith: PREFIX } } } });
    await prisma.fGIssuance.deleteMany({ where: { fg: { code: { startsWith: PREFIX } } } });
    await prisma.fGRecipeItem.deleteMany({ where: { rm: { barcode: { startsWith: PREFIX } } } });
    await prisma.fGRecipe.deleteMany({ where: { fg: { code: { startsWith: PREFIX } } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: PREFIX } } });
    await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: PREFIX } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: PREFIX } } });
    await prisma.supplier.deleteMany({ where: { code: { startsWith: PREFIX } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "sca-" } } });
}

beforeAll(async () => {
    await cleanup();
    const rm = await prisma.rawMaterial.create({ data: { barcode: `${PREFIX}RM`, slug: "sca-rm", name: "SCA RM" } });
    ids.rm = rm.id;
    ids.rmSlug = rm.slug;
    ids.std = (await prisma.warehouse.create({ data: { slug: "sca-wh-std", name: "SCA Standard", type: ["RAW_MATERIAL"] } })).id;
    ids.qc = (await prisma.warehouse.create({ data: { slug: "sca-wh-qc", name: "SCA QC", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING" } })).id;
    await prisma.rMStock.createMany({ data: [
        { rm_id: rm.id, location_id: ids.std, stock_condition: "GOOD", period_month: OCTOBER, qty: new Prisma.Decimal(50) },
        { rm_id: rm.id, location_id: ids.std, stock_condition: "HOLD", period_month: OCTOBER, qty: new Prisma.Decimal(10) },
        { rm_id: rm.id, location_id: ids.std, stock_condition: "REJECT", period_month: OCTOBER, qty: new Prisma.Decimal(5) },
        { rm_id: rm.id, location_id: ids.qc, stock_condition: "GOOD", period_month: OCTOBER, qty: new Prisma.Decimal(20) },
    ] });

    // Demand: one FG uses 1 unit of the RM; 14 months of 100 issuance give a nonzero RM forecast.
    const fg = await prisma.finishGood.create({ data: { code: `${PREFIX}FG`, slug: "sca-fg", name: "SCA FG", status: "ACTIVE" } });
    ids.fg = fg.id;
    await prisma.fGRecipe.create({ data: { fg_id: fg.id, items: { create: [{ rm_id: rm.id, quantity: new Prisma.Decimal(1) }] } } });
    ids.channel = (await prisma.issuanceChannel.create({ data: { code: `${PREFIX}CH`, name: "SCA Channel", created_by: ACTOR } })).id;
    const periods = Array.from({ length: 14 }, (_, index) => {
        const date = new Date(Date.UTC(2026, 8 - index, 1));
        return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 };
    });
    await prisma.fGIssuance.createMany({ data: periods.map((p) => ({ fg_id: fg.id, channel_id: ids.channel, year: p.year, month: p.month, qty: 100, created_by: ACTOR })) });
    const supplier = await prisma.supplier.create({ data: { code: `${PREFIX}SUP`, slug: "sca-sup", name: "SCA Supplier", source: "LOCAL" } });
    ids.supplier = supplier.id;
    await prisma.supplierMaterial.create({ data: { supplier_id: supplier.id, currency: supplier.currency, raw_material_id: rm.id, unit_price: new Prisma.Decimal(1), is_preferred: true, lead_time: 30 } });

    // Open PO 30 stays separate from the available stock.
    const po = await prisma.purchaseOrder.create({ data: {
        slug: "sca-po", po_number: "PO-SCA-0001", supplier_id: supplier.id, source: "MANUAL", status: "ORDERED", currency: "IDR",
        exchange_rate: new Prisma.Decimal(1), po_date: new Date("2026-09-01T00:00:00.000Z"),
        total_amount: new Prisma.Decimal(30), total_amount_idr: new Prisma.Decimal(30),
        supplier_payable_amount: new Prisma.Decimal(30), supplier_payable_amount_idr: new Prisma.Decimal(30),
        created_by: ACTOR, updated_by: ACTOR,
        items: { create: [{ slug: "sca-po-item", rm_id: rm.id, rm_code_snapshot: null, rm_name_snapshot: "SCA RM", rm_uom_snapshot: "KG",
            ordered_qty: new Prisma.Decimal(30), cancelled_qty: new Prisma.Decimal(0), manual_qty: new Prisma.Decimal(30), unit_price: new Prisma.Decimal(1) }] },
    } });
    ids.po = po.id;
});

afterAll(cleanup);

describe("RM forecast and planning readers", () => {
    // S3b-2 T11 (L234): the old case ran on an RM row and subtracted the operational GOOD stock of the month (ST-08: GOOD 50
    // outside the QC warehouse, so need 200 - 50 = 150). On items the stock is the live GOOD total over every live Warehouse,
    // QC_INCOMING included; HOLD and REJECT do not count (README BR8, ID4). The same fixture gives 50 + 20 = 70, so need is 130.
    test("updateManualRmForecast and updateSafetyRatioRm subtract the live GOOD stock of the item (BR8)", async () => {
        const itemFixture = itemPlanningFixture("SCA-ITEM-");
        await itemFixture.cleanup();
        await itemFixture.pinSetting();
        try {
            const item = await itemFixture.createRm({ sku: "SCA-ITEM-RM" });
            await itemFixture.setStock(item.id, "RM", 50);
            await itemFixture.setStock(item.id, "RM", 10, "HOLD");
            await itemFixture.setStock(item.id, "RM", 5, "REJECT");
            const qc = await prisma.warehouse.create({ data: { slug: "sca-item-wh-qc", name: "SCA ITEM QC", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING" } });
            await prisma.itemStockBalance.create({ data: { item_id: item.id, item_type: "RM", warehouse_id: qc.id, stock_condition: "GOOD", qty: 20 } });
            await prisma.rMForecast.create({
                data: { item_id: item.id, item_type: "RM", month: 10, year: 2026, base_forecast: 100, final_forecast: 100, forecast_for: OCTOBER, generated_in: OCTOBER, is_actionable: true, updated_by: ACTOR },
            });
            const october = () => prisma.rMForecast.findUniqueOrThrow({ where: { item_id_month_year: { item_id: item.id, month: 10, year: 2026 } } });

            await updateManualRmForecast(prisma, { item_id: item.id, month: 10, year: 2026, final_forecast: 200 }, ACTOR);
            expect(Number((await october()).need_produce)).toBe(130);

            await updateSafetyRatioRm(prisma, { item_id: item.id, month: 10, year: 2026, add_ss_ratio: 0 }, ACTOR);
            const after = await october();
            expect(Number(after.need_produce)).toBeCloseTo(Number(after.final_forecast) - 70, 2);
        } finally {
            await itemFixture.cleanup();
            await itemFixture.restoreSetting();
        }
    });
});
