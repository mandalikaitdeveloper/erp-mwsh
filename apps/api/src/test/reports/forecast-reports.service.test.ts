import { afterEach, beforeEach, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import * as forecast from "../../modules/application/forecast/forecast.service.js";
import { getForecastDetail } from "../../modules/application/forecast/internal/forecast.read.shared.js";
import * as rmForecast from "../../modules/application/forecast/rm/rm-forecast.service.js";
import { parse } from "csv-parse/sync";
import { z } from "zod";
import { ResponseForecastReportSchema, type RequestForecastReportDTO } from "@erp/shared/forecast/forecast.schema";
import { ResponseForecastRmReportSchema } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { resolveForecastModel } from "@erp/shared/forecast/model-label";
import { itemForecastFixture } from "../forecast/fixtures/item-forecast.fixture.js";
import { TOKO_120, useOutletSales } from "../forecast/forecast.outlet-sales.fixture.js";
import { itemPlanningFixture } from "../forecast/rm/fixtures/item-planning.fixture.js";
const PREFIX = "REPORT-C-";
const period = { start_month: 1, start_year: 2026, horizon: 4 };
const fixture = itemForecastFixture({ prefix: PREFIX });
let warehouseId: string | undefined;

// An FG item (S8): the old tests wrote a finish_goods row.
async function createFgItem(sku: string, options: { name?: string; isOthers?: boolean } = {}) {
    const base = await fixture.createFgItem({ suffix: sku, sku, isOthers: options.isOthers, withParam: false });
    return prisma.item.update({ where: { id: base.id }, data: { name: options.name ?? sku } });
}

// Live GOOD stock at one live Warehouse (S8 BR3, ADR 0023).
async function setStock(itemId: string, qty: number) {
    warehouseId ??= (await fixture.createWarehouse("main")).id;
    await fixture.setWarehouseStock(itemId, warehouseId, qty);
}

async function cleanup() {
    warehouseId = undefined;
    await prisma.rMForecast.deleteMany({ where: { item: { sku: { startsWith: "RPTRM-" } } } });
    await prisma.rMNeedOverride.deleteMany({ where: { item: { sku: { startsWith: "RPTRM-" } } } });
    await prisma.itemSupplier.deleteMany({ where: { supplier: { code: "RPTRM-S" } } });
    await prisma.supplier.deleteMany({ where: { code: "RPTRM-S" } });
    await rmFixture.cleanup();
    await fixture.cleanup();
    await prisma.itemCategory.deleteMany({ where: { slug: PREFIX } });
    await prisma.rMIssuance.deleteMany({ where: { rm: { slug: { startsWith: PREFIX } } } });
    await prisma.fGIssuance.deleteMany({ where: { fg: { slug: { startsWith: PREFIX } } } });
    await prisma.fGRecipeItem.deleteMany({ where: { recipe: { fg: { slug: { startsWith: PREFIX } } } } });
    await prisma.fGRecipe.deleteMany({ where: { fg: { slug: { startsWith: PREFIX } } } });
    await prisma.forecast.deleteMany({ where: { fg: { slug: { startsWith: PREFIX } } } });
    await prisma.finishGoodForecastParam.deleteMany({ where: { fg: { slug: { startsWith: PREFIX } } } });
    await prisma.finishGood.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.finishGoodCategory.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.supplier.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.forecastConfigHistory.deleteMany({ where: { actor_email: "report-c@test.local" } });
    await prisma.forecastGroup.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: PREFIX } } });
    await prisma.outlet.deleteMany({ where: { code: { startsWith: PREFIX } } });
}
beforeEach(cleanup);
afterEach(cleanup);
test("Forecast FG and Others ALL full scope and SELECTED exact cross-page order", async () => {
    const base = await createFgItem(`${PREFIX}BASE`);
    const { category_id, unit_id, size_id } = await prisma.item.findUniqueOrThrow({ where: { id: base.id }, select: { category_id: true, unit_id: true, size_id: true } });
    await prisma.item.createMany({ data: Array.from({ length: 200 }, (_, i) => ({ sku: `${PREFIX}${String(i).padStart(3, "0")}`, type: "FG" as const, name: `${PREFIX}${i}`, category_id, unit_id, size_id, gender: "WOMEN" as const, status: "ACTIVE" as const, is_others: false })) });
    await prisma.item.update({ where: { id: base.id }, data: { sku: `${PREFIX}OTHER`, name: "Other decoy", is_others: true } });
    const itemIdBySku = new Map((await prisma.item.findMany({ where: { sku: { startsWith: PREFIX } }, select: { id: true, sku: true } })).map(row => [row.sku, row.id]));
    const all = await forecast.reportRows({ scope: "ALL", query: { ...period, search: PREFIX, is_others: false }, columns: ["fg_code", "fg_name"] });
    expect(all.total).toBe(200);
    const selected = await forecast.reportRows({ scope: "SELECTED", selected_ids: [4, 3, 2, 1, 0].map(i => itemIdBySku.get(`${PREFIX}${String(i).padStart(3, "0")}`) ?? ""), query: { ...period, search: PREFIX, is_others: false }, columns: ["fg_code"] });
    expect(selected.rows.map(row => row.fg_code)).toEqual([0, 1, 2, 3, 4].map(i => `${PREFIX}${String(i).padStart(3, "0")}`));
    const others = await forecast.reportOthersRows({ scope: "ALL", query: { ...period, search: PREFIX }, columns: ["fg_code"] });
    expect(others.total).toBe(1);
    await expect(forecast.reportRows({ scope: "SELECTED", selected_ids: Array.from({ length: 50_000 }, (_, i) => `missing-${i}`), query: period })).rejects.toThrow("Refresh");
});
test("Forecast FG CSV adds SIZE in ml and TYPE after NAMA and writes plain safety stock total", async () => {
    const size = await prisma.finishGoodSize.upsert({ where: { size: 60 }, create: { size: 60 }, update: {} });
    const category = await prisma.itemCategory.create({ data: { slug: PREFIX, name: "EDP" } });
    const fg = await createFgItem(PREFIX, { name: PREFIX });
    await prisma.item.update({ where: { id: fg.id }, data: { size_id: size.id, category_id: category.id } });
    const request: RequestForecastReportDTO = { scope: "SELECTED", selected_ids: [fg.id], query: { ...period, search: PREFIX }, columns: ["fg_code", "fg_name", "total_forecast", "safety_stock"] };
    const report = await forecast.reportRows(request);
    expect(report.columns.map(column => column.label)).toEqual(["SKU", "NAMA", "TOTAL FORECAST", "SAFETY STOCK FC"]);
    const row = report.rows[0];
    if (!row) throw new Error("Fixture FG missing");
    const rows = z.array(z.record(z.string(), z.string())).parse(parse(await forecast.reportCsv(request), { columns: true, bom: true, skip_empty_lines: true }));
    expect(Object.keys(rows[0] ?? {})).toEqual(["SKU", "NAMA", "SIZE", "TYPE", "TOTAL FORECAST", "SAFETY STOCK FC"]);
    expect(rows[0]?.SIZE).toBe("60 ml");
    expect(rows[0]?.TYPE).toBe("EDP");
    expect(rows[0]?.["TOTAL FORECAST"]).toBe(String(row.total_forecast));
    expect(rows[0]?.["SAFETY STOCK FC"]).toMatch(/^\d+$/);
    expect(String(row.safety_stock)).toBe(rows[0]?.["SAFETY STOCK FC"] ?? "");
});
// RM reports on items (S3b-1 T10). Removed with the RM key (L234): AC18 (BR10 usage parts in the history column; the item usage
// is S3b-2, BR23), the 50,000-row Others selection (the Others list reads the RM engine in S3b-2), and the RM-keyed model tests
// below that need `rm_forecasts` rows of old RM.
const rmFixture = itemPlanningFixture("RPTRM-");
const RM_PERIOD = { start_month: 1, start_year: 2027, horizon: 2 };

async function seedRmItems(count: number) {
    const base = await rmFixture.createRm({ sku: "RPTRM-000" });
    const { category_id, unit_id } = await prisma.item.findUniqueOrThrow({ where: { id: base.id }, select: { category_id: true, unit_id: true } });
    await prisma.item.createMany({ data: Array.from({ length: count - 1 }, (_, i) => ({ sku: `RPTRM-${String(i + 1).padStart(3, "0")}`, type: "RM" as const, name: `RPTRM ${i + 1}`, category_id, unit_id })) });
    const rms = await prisma.item.findMany({ where: { sku: { startsWith: "RPTRM-" }, type: "RM" }, select: { id: true, sku: true }, orderBy: { sku: "asc" } });
    const fg = await rmFixture.createFg({ sku: "RPTRM-FG" });

    await rmFixture.setRecipe(fg.id, rms.map((rm) => ({ componentId: rm.id, quantity: 1 })));
    await rmFixture.setForecast(fg.id, 1, 2027, { base: 10 });
    return rms;
}

test("RM report rejects stale IDs before an unbounded planning calculation", async () => {
    await rmFixture.pinSetting();
    try {
        await seedRmItems(2);
        await expect(rmForecast.reportRows({ scope: "SELECTED", selected_ids: Array.from({ length: 50_000 }, (_, i) => `missing-${i}`), query: RM_PERIOD })).rejects.toThrow("Refresh");
    } finally {
        await rmFixture.restoreSetting();
    }
});

test("RM ALL full scope and selected rows retain the full query order", async () => {
    await rmFixture.pinSetting();
    try {
        const rms = await seedRmItems(60);
        const query = { ...RM_PERIOD, search: "RPTRM-", sortBy: "sku", sortOrder: "asc" } as const;
        const all = await rmForecast.reportRows({ scope: "ALL", query, columns: ["sku", "name"] });
        expect(all.total).toBe(60);
        expect(all.columns.map(column => column.label)).toEqual(["SKU", "Nama"]);
        const picked = rms.slice(0, 5);
        const selected = await rmForecast.reportRows({ scope: "SELECTED", selected_ids: [...picked].reverse().map(rm => rm.id), query, columns: ["sku"] });
        expect(selected.rows.map(row => row.sku)).toEqual(picked.map(rm => rm.sku));
        expect(selected.presentation?.map(row => row.sku)).toEqual(picked.map(rm => rm.sku));
    } finally {
        await rmFixture.restoreSetting();
    }
});

test("FG report preserves surplus and coverage display from the existing table", async () => {
    const fg = await createFgItem(PREFIX, { name: PREFIX });
    const legacy = await forecast.get({ ...period, search: PREFIX });
    const row = legacy.items.find(item => item.item_id === fg.id);
    expect(row).toBeDefined();
    if (!row) throw new Error("Fixture FG missing");
    const number = (value: number) => new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(Math.round(value));
    const months = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
    const expected = row.need_produce > 0 ? `Produksi ${number(row.need_produce)}` : `Sisa ${number(row.stock_surplus)}${row.stock_covered_until ? ` s/d ${months[row.stock_covered_until.month - 1]} ${row.stock_covered_until.year}` : ""}`;
    const report = await forecast.reportRows({ scope: "SELECTED", selected_ids: [fg.id], query: period, columns: ["need_produce"] });
    expect(report.rows[0]?.need_produce).toBe(expected);
    expect(String(report.rows[0]?.need_produce)).toStartWith("Sisa ");
    await expect(forecast.reportRows({ scope: "SELECTED", selected_ids: [fg.id], query: { ...period, export_mode: "PURE" }, columns: ["need_produce"] })).rejects.toThrow("kolom");
    await expect(forecast.reportRows({ scope: "SELECTED", selected_ids: [fg.id], query: period, columns: ["forecast-values", "forecast-values:2026:1"] })).rejects.toThrow("duplikasi");
});

test("RM report preserves Master and group projections", async () => {
    await rmFixture.pinSetting();
    try {
        const rm = await rmFixture.createRm({ sku: "RPTRM-A" });
        const supplier = await prisma.supplier.create({ data: { code: "RPTRM-S", slug: "rptrm-s", name: "RPTRM-S", is_fragrance: true } });
        await prisma.itemSupplier.create({ data: { item_id: rm.id, supplier_id: supplier.id, unit_price: 1, currency: "IDR", is_preferred: true } });
        const fg = await rmFixture.createFg({ sku: "RPTRM-FG" });
        await rmFixture.setRecipe(fg.id, [{ componentId: rm.id, quantity: 1 }]);
        await rmFixture.setForecast(fg.id, 1, 2026, { base: 70 });
        await prisma.rMNeedOverride.create({ data: { item_id: rm.id, item_type: "RM", month: 1, year: 2026, quantity: 20, created_by: "report-c@test.local" } });
        const query = { ...period, search: "RPTRM-A", export_mode: "table" } as const;
        const master = await rmForecast.reportRows({ scope: "SELECTED", selected_ids: [rm.id], query, columns: ["forecast-values", "need_produce"] });
        const legacy = (await rmForecast.get(query)).items[0];
        expect(legacy).toBeDefined();
        if (!legacy) throw new Error("Fixture RM missing");
        expect(master.title).toBe("Master RM");
        expect(master.columns[0]?.label).toBe("FC Jan 2026");
        // FG mode: the Master row shows the effective need (the override 20 replaces the source need 70).
        expect(master.rows[0]?.["forecast-values:2026:1"]).toBe(20);
        expect(master.rows[0]?.need_produce).toBe("Pembelian 20");
        await expect(rmForecast.reportRows({ scope: "SELECTED", selected_ids: [rm.id], query, columns: ["forecast-values", "forecast-values:2026:1"] })).rejects.toThrow("duplikasi");
        const group = await rmForecast.reportRows({ scope: "SELECTED", selected_ids: [rm.id], query: { ...query, group: "FFO" }, columns: ["forecast-values", "need_produce", "recommendation_base"] });
        expect(group.title).toBe("Rekomendasi FFO");
        expect(group.columns[0]?.label).toBe("NEED Jan 2026");
        expect(group.rows[0]?.["forecast-values:2026:1"]).toBe(20);
        expect(group.rows[0]?.recommendation_base).toBeNull();
        expect(legacy.planning?.monthly[0]?.effective_need).toBe(20);
        expect(group.rows[0]?.need_produce).toBe(legacy.need_produce > 0 ? `Pembelian ${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(Math.round(legacy.need_produce))}` : legacy.need_produce < 0 ? `Sisa ${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(Math.round(Math.abs(legacy.need_produce)))}` : "0");
        expect(group.presentation?.[0]?.sku).toBe("RPTRM-A");
    } finally {
        await prisma.rMNeedOverride.deleteMany({ where: { item: { sku: { startsWith: "RPTRM-" } } } });
        await prisma.itemSupplier.deleteMany({ where: { supplier: { code: "RPTRM-S" } } });
        await prisma.supplier.deleteMany({ where: { code: "RPTRM-S" } });
        await rmFixture.restoreSetting();
    }
});

test("FG forecast model projection follows the saved horizon, settings, and report scope", async () => {
    const originalSetting = await prisma.forecastSetting.findUnique({ where: { id: 1 } });
    await prisma.forecastSetting.upsert({
        where: { id: 1 },
        create: { id: 1, forecast_method: "MODEL", fg_forecast_active: true },
        update: { forecast_method: "MODEL", fg_forecast_active: true },
    });
    try {
        const uniform = await createFgItem(PREFIX, { name: PREFIX });
        const mixed = await createFgItem(`${PREFIX}MIX`, { name: `${PREFIX}MIX` });
        const other = await createFgItem(`${PREFIX}OTHER`, { name: `${PREFIX}OTHER`, isOthers: true });
        const stored = { year: 2026, base_forecast: 100, final_forecast: 100, generated_in: new Date("2026-01-01") };
        await prisma.forecast.createMany({ data: [
            { ...stored, item_id: uniform.id, item_type: "FG", month: 1, forecast_for: new Date("2026-01-01"), model_used: "HOLT_WINTERS" },
            { ...stored, item_id: uniform.id, item_type: "FG", month: 2, forecast_for: new Date("2026-02-01"), model_used: "HOLT_WINTERS" },
            { ...stored, item_id: mixed.id, item_type: "FG", month: 1, forecast_for: new Date("2026-01-01"), model_used: "LINEAR_REGRESSION" },
            { ...stored, item_id: mixed.id, item_type: "FG", month: 2, forecast_for: new Date("2026-02-01"), model_used: "HOLT_WINTERS" },
            { ...stored, item_id: other.id, item_type: "FG", month: 1, forecast_for: new Date("2026-01-01"), model_used: "LINEAR_REGRESSION" },
        ] });
        const query = { ...period, search: PREFIX, is_others: false };
        const columns = ["fg_name", "model_used"] as const;
        const all = await forecast.reportRows({ scope: "ALL", query, columns: [...columns] });
        expect(all.rows).toEqual([
            { fg_name: uniform.name, model_used: "HOLT_WINTERS" },
            { fg_name: mixed.name, model_used: null },
        ]);
        const selected = await forecast.reportRows({ scope: "SELECTED", selected_ids: [uniform.id], query, columns: [...columns] });
        const list = await forecast.get(query);
        expect(selected.rows[0]?.model_used).toBe(resolveForecastModel(list.items.find(row => row.item_id === uniform.id)?.monthly_data ?? []));
        const legacy = await forecast.reportRows({ scope: "ALL", query, columns: ["fg_name"] });
        expect(ResponseForecastReportSchema.parse(legacy).rows[0]).not.toHaveProperty("model_used");
        const others = await forecast.reportRows({ scope: "ALL", query: { ...query, is_others: true }, columns: [...columns] });
        expect(others.rows).toEqual([{ fg_name: other.name, model_used: null }]);
        await prisma.forecastSetting.update({ where: { id: 1 }, data: { forecast_method: "PERCENTAGE" } });
        const percentage = await forecast.reportRows({ scope: "ALL", query, columns: [...columns] });
        expect(percentage.rows.map(row => row.model_used)).toEqual([null, null]);
        // AC1 (BR1): Model with FG Forecast inactive shows the same label as with FG Forecast active.
        await prisma.forecastSetting.update({ where: { id: 1 }, data: { forecast_method: "MODEL", fg_forecast_active: false } });
        const inactive = await forecast.reportRows({ scope: "ALL", query, columns: [...columns] });
        expect(inactive.rows).toEqual([
            { fg_name: uniform.name, model_used: "HOLT_WINTERS" },
            { fg_name: mixed.name, model_used: null },
        ]);
        await prisma.forecastSetting.update({ where: { id: 1 }, data: { forecast_method: "PERCENTAGE", fg_forecast_active: true } });

        await prisma.forecastSetting.delete({ where: { id: 1 } });
        const defaults = await forecast.reportRows({ scope: "ALL", query, columns: [...columns] });
        expect(defaults.rows[0]?.model_used).toBe("HOLT_WINTERS");

        await prisma.forecast.updateMany({ where: { item_id: uniform.id, item_type: "FG", year: 2026, month: 2 }, data: { model_used: "PERCENTAGE" } });
        const mixedMethod = await forecast.reportRows({ scope: "ALL", query, columns: [...columns] });
        expect(mixedMethod.rows[0]?.model_used).toBeNull();
    } finally {
        if (originalSetting) await prisma.forecastSetting.upsert({ where: { id: 1 }, create: originalSetting, update: originalSetting });
        else await prisma.forecastSetting.deleteMany({ where: { id: 1 } });
    }
});

test("RM forecast model projection follows the Model method in FG mode (items)", async () => {
    const originalSetting = await prisma.forecastSetting.findUnique({ where: { id: 1 } });
    await rmFixture.pinSetting();
    await prisma.forecastSetting.update({ where: { id: 1 }, data: { forecast_method: "MODEL" } });
    try {
        const rm = await rmFixture.createRm({ sku: "RPTRM-M" });
        const fg = await rmFixture.createFg({ sku: "RPTRM-MFG" });
        await rmFixture.setRecipe(fg.id, [{ componentId: rm.id, quantity: 1 }]);
        await rmFixture.setForecast(fg.id, 1, 2026, { base: 70 });
        await prisma.rMForecast.create({ data: { item_id: rm.id, item_type: "RM", year: 2026, month: 1, base_forecast: 70, final_forecast: 70, forecast_for: new Date("2026-01-01"), generated_in: new Date("2026-01-01"), model_used: "HOLT_WINTERS" } });
        const query = { ...period, search: rm.sku };
        const columns = ["name", "model_used"] as const;
        const master = await rmForecast.reportRows({ scope: "ALL", query, columns: [...columns] });
        expect(master.rows).toEqual([{ name: "RPTRM- RPTRM-M", model_used: "HOLT_WINTERS" }]);
        const list = await rmForecast.get(query);
        expect(master.rows[0]?.model_used).toBe(resolveForecastModel(list.items.find(row => row.item_id === rm.id)?.monthly_data ?? []));
        // The BOM group projection is not a stored RM model; the RM source rule (model-label A2) keeps it unlabeled.
        const group = await rmForecast.reportRows({ scope: "SELECTED", selected_ids: [rm.id], query: { ...query, group: "FP_IMPORT" }, columns: [...columns] });
        expect(group.rows).toEqual([{ name: "RPTRM- RPTRM-M", model_used: null }]);
        const legacy = await rmForecast.reportRows({ scope: "ALL", query, columns: ["name"] });
        expect(ResponseForecastRmReportSchema.parse(legacy).rows[0]).not.toHaveProperty("model_used");
        // AC4 (BR2): Percentage shows no label.
        await prisma.forecastSetting.update({ where: { id: 1 }, data: { forecast_method: "PERCENTAGE" } });
        expect((await rmForecast.reportRows({ scope: "ALL", query, columns: [...columns] })).rows).toEqual([{ name: "RPTRM- RPTRM-M", model_used: null }]);
    } finally {
        await prisma.rMForecast.deleteMany({ where: { item: { sku: { startsWith: "RPTRM-" } } } });
        await rmFixture.restoreSetting();
        if (originalSetting) await prisma.forecastSetting.update({ where: { id: 1 }, data: { forecast_method: originalSetting.forecast_method } });
    }
});
