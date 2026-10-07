import { afterEach, beforeEach, expect, test } from "bun:test";
import { ForecastArchiveProvenanceSchema } from "@erp/shared/forecast/history/history.schema";
import prisma from "../../../config/prisma.js";
import { getForecastRmLive } from "../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";
import { finalizeHistory } from "../../../modules/application/forecast/history/history.capture.shared.js";
import { cleanupHistoryFixtures, ensureForecastSetting, HIST_ACTOR, HIST_MONTH, HIST_YEAR, seedForecastRow, seedGeneralFg, seedRegularRm } from "./history.fixtures.js";

let originalFgActive: boolean;
beforeEach(async () => { await cleanupHistoryFixtures(); await ensureForecastSetting(); originalFgActive = (await prisma.forecastSetting.findUniqueOrThrow({ where: { id: 1 } })).fg_forecast_active; });
afterEach(async () => { await prisma.purchaseReceiptItem.deleteMany({ where: { po_item: { po: { slug: "hist-po-provenance" } } } }); await prisma.purchaseReceipt.deleteMany({ where: { po: { slug: "hist-po-provenance" } } }); await prisma.warehouse.deleteMany({ where: { slug: "hist-po-provenance-warehouse" } }); await prisma.purchaseOrderItem.deleteMany({ where: { po: { slug: "hist-po-provenance" } } }); await prisma.purchaseOrder.deleteMany({ where: { slug: "hist-po-provenance" } }); await cleanupHistoryFixtures(); await prisma.supplier.deleteMany({ where: { slug: { startsWith: "hist-sup-" } } }); await prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: originalFgActive } }); });

test("FG provenance retains persisted gross values and omits absent engine records", async () => {
    const fg = await seedGeneralFg("RAW");
    const noEngine = await seedGeneralFg("NO-ENGINE");
    await seedForecastRow(fg.id, HIST_YEAR, HIST_MONTH, 500);
    await prisma.forecast.update({ where: { fg_id_month_year: { fg_id: fg.id, month: HIST_MONTH, year: HIST_YEAR } }, data: { model_used: "HOLT_WINTERS", need_produce: 123 } });
    const result = await finalizeHistory(prisma, { scope: "FG_GENERAL", month: HIST_MONTH, year: HIST_YEAR, horizon: 4 }, HIST_ACTOR);
    const rows = await prisma.forecastArchiveRow.findMany({ where: { archive_id: result.context.archive_id } });
    const raw = ForecastArchiveProvenanceSchema.parse(rows.find(row => row.entity_key === fg.id)?.provenance).raw_forecast;
    expect(raw?.final_forecast).toBe(500);
    expect(raw?.need_produce).toBe(123);
    expect(raw?.model_used).toBe("HOLT_WINTERS");
    expect(ForecastArchiveProvenanceSchema.parse(rows.find(row => row.entity_key === noEngine.id)?.provenance).raw_forecast).toBeUndefined();
});

test("FG BOM RM capture never invents an RM engine record", async () => {
    await prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: true } });
    const rm = await seedRegularRm("NO-ENGINE");
    const result = await finalizeHistory(prisma, { scope: "RM", month: HIST_MONTH, year: HIST_YEAR, horizon: 4, poMonths: 3 }, HIST_ACTOR);
    const row = await prisma.forecastArchiveRow.findFirstOrThrow({ where: { archive_id: result.context.archive_id, entity_key: rm.id } });
    expect(ForecastArchiveProvenanceSchema.parse(row.provenance).raw_forecast).toBeUndefined();
});

test("RM BOM provenance retains per-period contribution and excludes deleted supplier parameters", async () => {
    await prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: true } });
    const rm = await seedRegularRm("BOM-PROVENANCE");
    const fg = await seedGeneralFg("BOM-PROVENANCE");
    await seedForecastRow(fg.id, HIST_YEAR, HIST_MONTH, 500);
    await seedForecastRow(fg.id, HIST_YEAR, HIST_MONTH + 1, 200);
    await prisma.fGRecipe.create({ data: { fg_id: fg.id, items: { create: { rm_id: rm.id, quantity: 0.5, use_size_calc: false } } } });
    const old = await prisma.supplier.create({ data: { code: "HIST-SUP-OLD", slug: "hist-sup-old", name: "Old", deleted_at: new Date() } });
    const valid = await prisma.supplier.create({ data: { code: "HIST-SUP-NEW", slug: "hist-sup-new", name: "New" } });
    await prisma.supplierMaterial.createMany({ data: [
        { supplier_id: old.id, raw_material_id: rm.id, unit_price: 1, is_preferred: true, lead_time: 90, min_buy: 1000 },
        { supplier_id: valid.id, raw_material_id: rm.id, unit_price: 1, is_preferred: false, lead_time: 7, min_buy: 10 },
    ] });
    const po = await prisma.purchaseOrder.create({ data: { slug: "hist-po-provenance", supplier_id: valid.id, source: "MANUAL", status: "ORDERED", currency: "IDR", exchange_rate: 1, po_date: new Date(Date.UTC(HIST_YEAR, HIST_MONTH - 1, 1)), total_amount: 100, total_amount_idr: 100, created_by: HIST_ACTOR, updated_by: HIST_ACTOR, items: { create: { slug: "hist-po-provenance-item", rm_id: rm.id, rm_name_snapshot: rm.name, ordered_qty: 100, cancelled_qty: 20, unit_price: 1 } } } });
    const warehouse = await prisma.warehouse.create({ data: { slug: "hist-po-provenance-warehouse", name: "History receipt warehouse", type: [] } });
    const poItem = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po_id: po.id } });
    for (const [index, type] of (["RECEIPT", "REVERSAL"] as const).entries()) {
        const receipt = await prisma.purchaseReceipt.create({ data: { slug: `hist-po-provenance-receipt-${index}`, receipt_number: `HIST-PR-${index}`, po_id: po.id, warehouse_id: warehouse.id, type, receipt_date: po.po_date, idempotency_key: crypto.randomUUID(), request_hash: "history-provenance", po_version: 1, created_by: HIST_ACTOR } });
        await prisma.purchaseReceiptItem.create({ data: { slug: `hist-po-provenance-receipt-item-${index}`, receipt_id: receipt.id, po_id: po.id, po_item_id: poItem.id, type, qty: index === 0 ? 30 : 10, missing_qty: index === 0 ? 5 : 2, created_by: HIST_ACTOR } });
    }
    const result = await finalizeHistory(prisma, { scope: "RM", month: HIST_MONTH, year: HIST_YEAR, horizon: 4, poMonths: 3 }, HIST_ACTOR);
    const row = await prisma.forecastArchiveRow.findFirstOrThrow({ where: { archive_id: result.context.archive_id, entity_key: rm.id } });
    const provenance = ForecastArchiveProvenanceSchema.parse(row.provenance);
    expect(provenance.row_parameters?.lead_time).toBeNull();
    expect(provenance.row_parameters?.moq).toBe(0);
    expect(provenance.recipe_lines?.[0]).toMatchObject({ fg_id: fg.id, rm_id: rm.id, quantity: 0.5, use_size_calc: false });
    expect(provenance.recipe_lines?.[0]?.monthly?.map(value => value.rm_need)).toEqual([250, 100, 0, 0]);
    expect(provenance.rm_contributions?.filter(value => value.fg_id === fg.id).map(value => [value.month, value.net_quantity, value.rm_need])).toEqual([[10, 500, 250], [11, 200, 100], [12, 0, 0], [1, 0, 0]]);
    expect(provenance.raw_forecast).toBeUndefined();
    expect(provenance.po_details?.find(value => value.po_slug === po.slug)).toMatchObject({ original_ordered_qty: 100, cancelled_qty: 20, net_missing_qty: 3, ordered_qty: 80, received_qty: 20, open_qty: 57, supplier_name: "New" });
    await prisma.supplierMaterial.updateMany({ where: { supplier_id: old.id, raw_material_id: rm.id }, data: { is_preferred: false } });
    await prisma.supplierMaterial.updateMany({ where: { supplier_id: valid.id, raw_material_id: rm.id }, data: { is_preferred: true } });
    const next = await getForecastRmLive(prisma, { start_month: HIST_MONTH + 1, start_year: HIST_YEAR, horizon: 4, search: rm.name });
    expect(next.items.find(value => value.rm_slug === rm.slug)).toMatchObject({ lead_time: 7, moq: 10 });
    await prisma.purchaseOrder.update({ where: { id: po.id }, data: { status: "CANCELLED" } });
    expect(ForecastArchiveProvenanceSchema.parse((await prisma.forecastArchiveRow.findUniqueOrThrow({ where: { id: row.id } })).provenance).po_details).toEqual(provenance.po_details);
});
