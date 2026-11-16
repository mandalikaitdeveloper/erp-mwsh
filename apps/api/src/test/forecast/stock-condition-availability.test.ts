import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../config/prisma.js";
import { fx } from "./rm/rm-item.fixture.js";
import { getForecastRm, getForecastRmDetail } from "../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";
import { runRmForecast } from "../../modules/application/forecast/rm/internal/rm-forecast.run.shared.js";
import { updateManualRmForecast, updateSafetyRatioRm } from "../../modules/application/forecast/rm/internal/rm-forecast.mutation.shared.js";
import { detail as materialDetail } from "../../modules/application/forecast/recipe/materials/materials.service.js";
import { QueryForecastRmSchema } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { QueryRecipeMaterialSchema } from "@erp/shared/forecast/recipe/materials/materials.schema";

// ST-08: forecast and planning use GOOD on operational (non-QC) warehouses only.
// Fixture for October 2026: GOOD 50, HOLD 10, REJECT 5 on a STANDARD warehouse and GOOD 20 on a QC warehouse.
const ACTOR = "stock-availability.test@test.local";
const PREFIX = "SCA-";
const OCTOBER = new Date("2026-10-01T00:00:00.000Z");
const ids = { rm: "", rmSlug: "", fg: "", channel: 0, supplier: 0, po: "", std: "", qc: "" };

async function cleanup() {
    await prisma.purchaseOrderItem.deleteMany({ where: { po: { slug: { startsWith: "sca-" } } } });
    await prisma.purchaseOrder.deleteMany({ where: { slug: { startsWith: "sca-" } } });
    await prisma.rMSafetyStock.deleteMany({ where: { rm: { item: { sku: { startsWith: PREFIX } } } } });
    await prisma.rMForecast.deleteMany({ where: { rm: { item: { sku: { startsWith: PREFIX } } } } });
    await fx.rMStock.deleteMany({ where: { rm: { item: { sku: { startsWith: PREFIX } } } } });
    await prisma.supplierMaterial.deleteMany({ where: { raw_material: { sku: { startsWith: PREFIX } } } });
    await fx.fGIssuance.deleteMany({ where: { fg: { item: { sku: { startsWith: PREFIX } } } } });
    await prisma.fGRecipeItem.deleteMany({ where: { rm: { item: { sku: { startsWith: PREFIX } } } } });
    await prisma.fGRecipe.deleteMany({ where: { fg: { item: { sku: { startsWith: PREFIX } } } } });
    await fx.finishGood.deleteMany({ where: { code: { startsWith: PREFIX } } });
    await fx.rawMaterial.deleteMany({ where: { barcode: { startsWith: PREFIX } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: PREFIX } } });
    await prisma.supplier.deleteMany({ where: { code: { startsWith: PREFIX } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "sca-" } } });
}

beforeAll(async () => {
    await cleanup();
    const rm = await fx.rawMaterial.create({ data: { barcode: `${PREFIX}RM`, slug: "sca-rm", name: "SCA RM" } });
    ids.rm = rm.id;
    ids.rmSlug = rm.slug;
    ids.std = (await prisma.warehouse.create({ data: { slug: "sca-wh-std", name: "SCA Standard", type: ["RAW_MATERIAL"] } })).id;
    ids.qc = (await prisma.warehouse.create({ data: { slug: "sca-wh-qc", name: "SCA QC", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING" } })).id;
    await fx.rMStock.createMany({ data: [
        { rm_id: rm.id, location_id: ids.std, stock_condition: "GOOD", period_month: OCTOBER, qty: new Prisma.Decimal(50) },
        { rm_id: rm.id, location_id: ids.std, stock_condition: "HOLD", period_month: OCTOBER, qty: new Prisma.Decimal(10) },
        { rm_id: rm.id, location_id: ids.std, stock_condition: "REJECT", period_month: OCTOBER, qty: new Prisma.Decimal(5) },
        { rm_id: rm.id, location_id: ids.qc, stock_condition: "GOOD", period_month: OCTOBER, qty: new Prisma.Decimal(20) },
    ] });

    // Demand: one FG uses 1 unit of the RM; 14 months of 100 issuance give a nonzero RM forecast.
    const fg = await fx.finishGood.create({ data: { code: `${PREFIX}FG`, slug: "sca-fg", name: "SCA FG", status: "ACTIVE" } });
    ids.fg = fg.id;
    await prisma.fGRecipe.create({ data: { fg_id: fg.id, items: { create: [{ rm_id: rm.id, quantity: new Prisma.Decimal(1) }] } } });
    ids.channel = (await prisma.issuanceChannel.create({ data: { code: `${PREFIX}CH`, name: "SCA Channel", created_by: ACTOR } })).id;
    const periods = Array.from({ length: 14 }, (_, index) => {
        const date = new Date(Date.UTC(2026, 8 - index, 1));
        return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 };
    });
    await fx.fGIssuance.createMany({ data: periods.map((p) => ({ fg_id: fg.id, channel_id: ids.channel, year: p.year, month: p.month, qty: 100, created_by: ACTOR })) });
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
    test("runRmForecast uses GOOD on operational warehouses as the current stock", async () => {
        await runRmForecast(prisma, { rm_slug: ids.rmSlug, start_month: 10, start_year: 2026, horizon: 1, model_used: "AUTO" }, ACTOR);
        const october = await prisma.rMForecast.findUniqueOrThrow({ where: { rm_id_month_year: { rm_id: ids.rm, month: 10, year: 2026 } } });
        const finalForecast = Number(october.final_forecast);
        expect(finalForecast).toBeGreaterThan(85);
        expect(Number(october.need_produce)).toBeCloseTo(finalForecast - 50, 2);
    });

    test("getForecastRm and getForecastRmDetail report 50 and keep the open PO separate", async () => {
        const list = await getForecastRm(prisma, QueryForecastRmSchema.parse({ search: `${PREFIX}RM`, start_month: 10, start_year: 2026, horizon: 1 }));
        const item = list.items.find((row) => row.rm_slug === ids.rmSlug);
        expect(item?.current_stock).toBe(50);
        expect(item?.open_po_quantity).toBe(30);

        const detail = await getForecastRmDetail(prisma, ids.rmSlug, 10, 2026, 1);
        expect(detail.current_stock).toBe(50);
        expect(detail.open_po_quantity).toBe(30);
    });

    test("updateManualRmForecast and updateSafetyRatioRm subtract only operational GOOD stock", async () => {
        await updateManualRmForecast(prisma, { rm_slug: ids.rmSlug, month: 10, year: 2026, final_forecast: 200 }, ACTOR);
        let october = await prisma.rMForecast.findUniqueOrThrow({ where: { rm_id_month_year: { rm_id: ids.rm, month: 10, year: 2026 } } });
        expect(Number(october.need_produce)).toBe(150);

        await updateSafetyRatioRm(prisma, { rm_slug: ids.rmSlug, month: 10, year: 2026, add_ss_ratio: 0 }, ACTOR);
        october = await prisma.rMForecast.findUniqueOrThrow({ where: { rm_id_month_year: { rm_id: ids.rm, month: 10, year: 2026 } } });
        expect(Number(october.need_produce)).toBeCloseTo(Number(october.final_forecast) - 50, 2);
    });

    test("recipe material detail deducts operational GOOD stock only", async () => {
        const result = await materialDetail(ids.rmSlug, QueryRecipeMaterialSchema.parse({ start_month: 10, start_year: 2026, horizon: 1 }));
        expect(result.stock).toBe(50);
    });
});
