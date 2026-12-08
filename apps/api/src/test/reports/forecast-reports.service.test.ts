import { afterEach, beforeEach, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import * as forecast from "../../modules/application/forecast/forecast.service.js";
import { getForecastDetail } from "../../modules/application/forecast/internal/forecast.read.shared.js";
import * as rmForecast from "../../modules/application/forecast/rm/rm-forecast.service.js";
import * as recipe from "../../modules/application/forecast/recipe/recipe.service.js";
import { parse } from "csv-parse/sync";
import { z } from "zod";
import { ResponseForecastReportSchema, type RequestForecastReportDTO } from "@erp/shared/forecast/forecast.schema";
import { ResponseForecastRmReportSchema } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { resolveForecastModel } from "@erp/shared/forecast/model-label";
import { FGRecipeImportRowSchema } from "@erp/shared/forecast/recipe/import/import.schema";
import { itemForecastFixture } from "../forecast/fixtures/item-forecast.fixture.js";
import { TOKO_120, useOutletSales } from "../forecast/forecast.outlet-sales.fixture.js";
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
test("Recipe default CSV retains importable ingredient rows for ALL and SELECTED", async () => {
    const fg = await prisma.finishGood.create({ data: { code: PREFIX, slug: PREFIX, name: PREFIX, status: "ACTIVE" } });
    const rm = await prisma.rawMaterial.create({ data: { barcode: PREFIX, slug: PREFIX, name: PREFIX } });
    await prisma.fGRecipe.create({ data: { fg_id: fg.id, description: "=roundtrip", items: { create: { rm_id: rm.id, quantity: 1.25, use_size_calc: true } } } });
    for (const scope of ["ALL", "SELECTED"] as const) {
        const query = { search: PREFIX, recipe_state: "with_recipe" } as const;
        const buffer = await recipe.reportCsv(scope === "SELECTED" ? { scope, query, selected_ids: [fg.slug] } : { scope, query });
        const rows = z.array(z.record(z.string(), z.string())).parse(parse(buffer.toString(), { columns: true, bom: true, skip_empty_lines: true }));
        expect(rows).toHaveLength(1);
        const row = FGRecipeImportRowSchema.parse(rows[0]);
        expect(row["RM BARCODE"]).toBe(PREFIX);
        expect(row.QUANTITY).toBe(1.25);
        expect(row["USE SIZE CALC"]).toBe(true);
        expect(row.DESCRIPTION).toBe("=roundtrip");
    }
});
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
test("Recipe reports preserve product identity and exact selection", async () => {
    const fg = await prisma.finishGood.create({ data: { code: PREFIX, slug: PREFIX, name: PREFIX, status: "ACTIVE" } });
    const report = await recipe.reportRows({ scope: "SELECTED", selected_ids: [fg.slug], query: { recipe_state: "without_recipe" }, columns: ["fg_code", "item_count"] });
    expect(report.total).toBe(1);
    expect(report.rows[0]).toEqual({ fg_code: PREFIX, item_count: 0 });
    await expect(recipe.reportRows({ scope: "SELECTED", selected_ids: Array.from({ length: 50_000 }, (_, i) => `missing-${i}`), query: { recipe_state: "without_recipe" } })).rejects.toThrow("Refresh");
});
test("RM report rejects stale IDs before an unbounded planning calculation", async () => {
    await expect(rmForecast.reportRows({ scope: "SELECTED", selected_ids: Array.from({ length: 50_000 }, (_, i) => `missing-${i}`), query: period })).rejects.toThrow("Refresh");
});

test("RM ALL full scope and selected rows retain the full query order", async () => {
    // FG-active mode lists only RMs on an active FG BOM; these fixtures have none.
    const originalSetting = await prisma.forecastSetting.findUnique({ where: { id: 1 } });
    await prisma.forecastSetting.upsert({ where: { id: 1 }, create: { id: 1, fg_forecast_active: false }, update: { fg_forecast_active: false } });
    try {
        await prisma.rawMaterial.createMany({ data: Array.from({ length: 200 }, (_, i) => ({ barcode: `${PREFIX}${String(i).padStart(3, "0")}`, slug: `${PREFIX}${String(i).padStart(3, "0")}`, name: `${PREFIX}${i}` })) });
        const query = { ...period, search: PREFIX, sortBy: "code", sortOrder: "asc" } as const;
        const all = await rmForecast.reportRows({ scope: "ALL", query, columns: ["rm_code", "rm_name"] });
        expect(all.total).toBe(200);
        const selected = await rmForecast.reportRows({ scope: "SELECTED", selected_ids: [0, 1, 2, 3, 4].reverse().map(i => `${PREFIX}${String(i).padStart(3, "0")}`), query, columns: ["rm_code"] });
        expect(selected.rows.map(row => row.rm_code)).toEqual([0, 1, 2, 3, 4].map(i => `${PREFIX}${String(i).padStart(3, "0")}`));
    } finally {
        if (originalSetting) await prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: originalSetting.fg_forecast_active } });
        else await prisma.forecastSetting.deleteMany({ where: { id: 1 } });
    }
});

test("AC18 (BR10): the Forecast RM report shows one total per month; print and CSV carry no parts", async () => {
    // FG Forecast inactive: the 2026-10 usage of the RM is RM Issuance 300 (two channels) plus BOM 700 = 1,000.
    const originalSetting = await prisma.forecastSetting.findUnique({ where: { id: 1 } });
    await prisma.forecastSetting.upsert({ where: { id: 1 }, create: { id: 1, fg_forecast_active: false }, update: { fg_forecast_active: false } });
    try {
        const rm = await prisma.rawMaterial.create({ data: { barcode: `${PREFIX}AC18`, slug: `${PREFIX}ac18`, name: `${PREFIX}AC18`, is_others: false } });
        const fg = await prisma.finishGood.create({ data: { code: `${PREFIX}AC18FG`, slug: `${PREFIX}ac18fg`, name: `${PREFIX}AC18FG`, status: "ACTIVE" } });
        await prisma.fGRecipe.create({ data: { fg_id: fg.id, items: { create: { rm_id: rm.id, quantity: 1 } } } });
        const [all, offline] = await Promise.all([
            prisma.issuanceChannel.create({ data: { code: `${PREFIX}ALL`, name: "AC18 all", created_by: "report-c@test.local" } }),
            prisma.issuanceChannel.create({ data: { code: `${PREFIX}OFF`, name: "AC18 offline", created_by: "report-c@test.local" } }),
        ]);
        await prisma.fGIssuance.create({ data: { fg_id: fg.id, channel_id: all.id, year: 2026, month: 10, qty: 700, created_by: "report-c@test.local" } });
        await prisma.rMIssuance.create({ data: { rm_id: rm.id, channel_id: all.id, year: 2026, month: 10, qty: 100, created_by: "report-c@test.local" } });
        await prisma.rMIssuance.create({ data: { rm_id: rm.id, channel_id: offline.id, year: 2026, month: 10, qty: 200, created_by: "report-c@test.local" } });
        const query = { search: rm.name, start_month: 11, start_year: 2026, horizon: 2, sales_history_view: 3 };
        const columns = ["rm_code", "sales-history:2026:10"] as const;

        const print = await rmForecast.reportRows({ scope: "ALL", query, columns: [...columns] });
        expect(print.rows).toHaveLength(1);
        expect(print.rows[0]?.["sales-history:2026:10"]).toBe(1000);
        expect(Object.keys(print.rows[0] ?? {}).join(" ")).not.toMatch(/rm_issuance|bom_usage/);

        const csv = parse(await rmForecast.reportCsv({ scope: "ALL", query, columns: [...columns] }), { columns: true, bom: true, skip_empty_lines: true });
        expect(csv).toHaveLength(1);
        expect(Object.values(csv[0] ?? {})).toContain("1000");
        expect(Object.keys(csv[0] ?? {}).join(" ")).not.toMatch(/RM ISSUANCE|BOM/i);
    } finally {
        if (originalSetting) await prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: originalSetting.fg_forecast_active } });
        else await prisma.forecastSetting.deleteMany({ where: { id: 1 } });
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

test("RM report preserves Master and group projections and valid 50k Others selection", async () => {
    const originalSetting = await prisma.forecastSetting.findUnique({ where: { id: 1 } });
    await prisma.forecastSetting.upsert({ where: { id: 1 }, create: { id: 1, fg_forecast_active: false }, update: { fg_forecast_active: false } });
    try {
    const rm = await prisma.rawMaterial.create({ data: { barcode: PREFIX, slug: PREFIX, name: PREFIX } });
    const supplier = await prisma.supplier.create({ data: { code: PREFIX, slug: PREFIX, name: PREFIX, is_fragrance: true } });
    await prisma.supplierMaterial.create({ data: { supplier_id: supplier.id, currency: supplier.currency, raw_material_id: rm.id, unit_price: 1, is_preferred: true } });
    // Recommendation groups only include RMs on an active FG BOM.
    const fg = await prisma.finishGood.create({ data: { code: PREFIX, slug: PREFIX, name: PREFIX, status: "ACTIVE" } });
    await prisma.fGRecipe.create({ data: { fg_id: fg.id, items: { create: { rm_id: rm.id, quantity: 1 } } } });
    await prisma.rMForecast.create({ data: { rm_id: rm.id, month: 1, year: 2026, base_forecast: 70, final_forecast: 70, forecast_for: new Date("2026-01-01"), generated_in: new Date("2026-01-01") } });
    await prisma.rMNeedOverride.create({ data: { rm_id: rm.id, month: 1, year: 2026, quantity: 20, created_by: "report-c@test.local" } });
    const query = { ...period, search: PREFIX, export_mode: "table" } as const;
    const master = await rmForecast.reportRows({ scope: "SELECTED", selected_ids: [rm.slug], query, columns: ["forecast-values", "need_produce"] });
    const legacy = (await rmForecast.get(query)).items[0];
    expect(legacy).toBeDefined();
    if (!legacy) throw new Error("Fixture RM missing");
    expect(master.title).toBe("Master RM");
    expect(master.columns[0]?.label).toBe("FC Jan 2026");
    expect(master.rows[0]?.["forecast-values:2026:1"]).toBe(70);
    expect(master.rows[0]?.need_produce).toBe("Pembelian 70");
    await expect(rmForecast.reportRows({ scope: "SELECTED", selected_ids: [rm.slug], query, columns: ["forecast-values", "forecast-values:2026:1"] })).rejects.toThrow("duplikasi");
    const group = await rmForecast.reportRows({ scope: "SELECTED", selected_ids: [rm.slug], query: { ...query, group: "FFO" }, columns: ["forecast-values", "need_produce"] });
    expect(group.title).toBe("Rekomendasi FFO");
    expect(group.columns[0]?.label).toBe("NEED Jan 2026");
    expect(group.rows[0]?.["forecast-values:2026:1"]).toBe(20);
    expect(legacy.planning?.monthly[0]?.effective_need).toBe(20);
    expect(group.rows[0]?.need_produce).toBe(legacy.need_produce > 0 ? `Pembelian ${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(Math.round(legacy.need_produce))}` : legacy.need_produce < 0 ? `Sisa ${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(Math.round(Math.abs(legacy.need_produce)))}` : "0");
    const largePrefix = `${PREFIX}large-`;
    await prisma.$executeRaw`INSERT INTO raw_materials(id,slug,barcode,name,is_others,created_at,updated_at) SELECT ${largePrefix} || n::text, ${largePrefix} || n::text, ${largePrefix} || LPAD(n::text,5,'0'), ${largePrefix} || n::text, TRUE, NOW(), NOW() FROM generate_series(1,50000) AS n`;
    // BR2: analyze the seeded table before the report plans it; a stale n_live_tup of 1 makes the
    // planner choose a slow plan on 50,000 new rows.
    await prisma.$executeRaw`ANALYZE raw_materials`;
    const selected = Array.from({ length: 50_000 }, (_, i) => `${largePrefix}${i + 1}`);
    const others = await rmForecast.reportRows({ scope: "SELECTED", selected_ids: selected, query: { ...period, is_others: true, search: largePrefix }, columns: ["rm_code"] });
    expect(others.total).toBe(50_000);
    expect(others.rows).toHaveLength(50_000);
    expect(new Set(others.rows.map(row => row.rm_code)).size).toBe(50_000);
    } finally {
        if (originalSetting) await prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: originalSetting.fg_forecast_active } });
        else await prisma.forecastSetting.deleteMany({ where: { id: 1 } });
    }
}, 120_000);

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

test("RM forecast model projection follows the Model method for every FG Forecast state", async () => {
    const originalSetting = await prisma.forecastSetting.findUnique({ where: { id: 1 } });
    await prisma.forecastSetting.upsert({
        where: { id: 1 },
        create: { id: 1, forecast_method: "MODEL", fg_forecast_active: false },
        update: { forecast_method: "MODEL", fg_forecast_active: false },
    });
    try {
        const rm = await prisma.rawMaterial.create({ data: { barcode: PREFIX, slug: PREFIX, name: `${PREFIX}MAIN` } });
        const other = await prisma.rawMaterial.create({ data: { barcode: `${PREFIX}OTHER`, slug: `${PREFIX}OTHER`, name: `${PREFIX}OTHER`, is_others: true } });
        const fg = await prisma.finishGood.create({ data: { code: PREFIX, slug: PREFIX, name: PREFIX, status: "ACTIVE" } });
        await prisma.fGRecipe.create({ data: { fg_id: fg.id, items: { create: { rm_id: rm.id, quantity: 1 } } } });
        const supplier = await prisma.supplier.create({ data: { code: PREFIX, slug: PREFIX, name: PREFIX, is_fragrance: true } });
        await prisma.supplierMaterial.create({ data: { supplier_id: supplier.id, currency: supplier.currency, raw_material_id: rm.id, unit_price: 1, is_preferred: true } });
        const stored = { year: 2026, month: 1, base_forecast: 70, final_forecast: 70, forecast_for: new Date("2026-01-01"), generated_in: new Date("2026-01-01"), model_used: "HOLT_WINTERS" } as const;
        await prisma.rMForecast.createMany({ data: [{ ...stored, rm_id: rm.id }, { ...stored, rm_id: other.id }] });
        const query = { ...period, search: rm.name };
        const columns = ["rm_name", "model_used"] as const;
        const master = await rmForecast.reportRows({ scope: "ALL", query, columns: [...columns] });
        expect(master.rows).toEqual([{ rm_name: rm.name, model_used: "HOLT_WINTERS" }]);
        const list = await rmForecast.get(query);
        expect(master.rows[0]?.model_used).toBe(resolveForecastModel(list.items.find(row => row.rm_slug === rm.slug)?.monthly_data ?? []));
        const group = await rmForecast.reportRows({ scope: "SELECTED", selected_ids: [rm.slug], query: { ...query, group: "FFO" }, columns: [...columns] });
        expect(group.rows[0]?.model_used).toBe("HOLT_WINTERS");
        const legacy = await rmForecast.reportRows({ scope: "ALL", query, columns: ["rm_name"] });
        expect(ResponseForecastRmReportSchema.parse(legacy).rows[0]).not.toHaveProperty("model_used");
        const others = await rmForecast.reportRows({ scope: "ALL", query: { ...query, search: other.name, is_others: true }, columns: [...columns] });
        expect(others.rows).toEqual([{ rm_name: other.name, model_used: null }]);
        // AC2 (BR1): FG Forecast active and Model show the Master RM label.
        await prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: true } });
        const activeMaster = await rmForecast.reportRows({ scope: "ALL", query, columns: [...columns] });
        expect(activeMaster.rows).toEqual([{ rm_name: rm.name, model_used: "HOLT_WINTERS" }]);
        const bomGroup = await rmForecast.reportRows({ scope: "ALL", query: { ...query, group: "FFO" }, columns: [...columns] });
        // The BOM group projection is not a stored RM model; the RM source rule (model-label A2) keeps it unlabeled.
        expect(bomGroup.rows).toEqual([{ rm_name: rm.name, model_used: null }]);
        // AC4 (BR2): Percentage shows no label in either state.
        for (const fg_forecast_active of [true, false]) {
            await prisma.forecastSetting.update({ where: { id: 1 }, data: { forecast_method: "PERCENTAGE", fg_forecast_active } });
            expect((await rmForecast.reportRows({ scope: "ALL", query, columns: [...columns] })).rows).toEqual([{ rm_name: rm.name, model_used: null }]);
        }
    } finally {
        if (originalSetting) await prisma.forecastSetting.update({ where: { id: 1 }, data: {
            forecast_method: originalSetting.forecast_method, fg_forecast_active: originalSetting.fg_forecast_active,
        } });
        else await prisma.forecastSetting.deleteMany({ where: { id: 1 } });
    }
});

test("FG and Others report columns follow the method; Toko and Gudang follow the M1 model (D3, D4, AC17)", async () => {
    const { mkdtemp, mkdir, writeFile, rm: remove } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const root = await mkdtemp(join(tmpdir(), "forecast-report-outlet-"));
    const previousDir = process.env.OUTLET_JSON_STORAGE_DIR;
    const originalSetting = await prisma.forecastSetting.findUnique({ where: { id: 1 } });
    // The FG have no forecast group, so they take the Lainnya scope (percentage-settings BR1): p 20, window 1 month, n 3.
    const scopes = {
        warehouse_safety_top6_percentage: 20, warehouse_safety_top6_sales_window_months: 1, warehouse_safety_top6_application_months: 6,
        warehouse_safety_others_percentage: 20, warehouse_safety_others_sales_window_months: 1, warehouse_safety_others_application_months: 3,
    };
    const setting = (forecast_method: "MODEL" | "PERCENTAGE") => prisma.forecastSetting.upsert({
        where: { id: 1 },
        create: { id: 1, forecast_method, ...scopes },
        update: { forecast_method, ...scopes },
    });
    try {
        await setting("MODEL");
        const pct = await createFgItem(`${PREFIX}PCT`, { name: `${PREFIX}PCT` });
        const lr = await createFgItem(`${PREFIX}LR`, { name: `${PREFIX}LR` });
        const others = await createFgItem(`${PREFIX}OTH`, { name: `${PREFIX}OTH`, isOthers: true });
        await prisma.finishGoodForecastParam.create({ data: { item_id: others.id, item_type: "FG", safety_percentage: 20 } });
        const stored = { year: 2026, month: 1, forecast_for: new Date("2026-01-01"), generated_in: new Date("2026-01-01"), base_forecast: 1000, final_forecast: 1000 };
        await prisma.forecast.createMany({ data: [
            { ...stored, item_id: pct.id, item_type: "FG", model_used: "PERCENTAGE" },
            { ...stored, item_id: lr.id, item_type: "FG", model_used: "LINEAR_REGRESSION" },
            { ...stored, item_id: others.id, item_type: "FG", base_forecast: 500, final_forecast: 500, model_used: "LINEAR_REGRESSION" },
        ] });
        // Sales M−1 (December 2025) 800 for each FG: Gudang = ROUND(800 × 20 ÷ 100) = 160.
        const channel = await prisma.issuanceChannel.create({ data: { code: `${PREFIX}CH`, name: PREFIX, created_by: "report-c@test.local" } });
        await prisma.itemIssuance.createMany({ data: [pct, lr, others].map(fg => ({ item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2025, month: 12, qty: 800, created_by: "report-c@test.local" })) });
        // Toko: sample SD of the weekly totals × Z80, 17 times the sample of 3.5 → ROUND(59.5 × Z) = 50.
        const outlet = await prisma.outlet.create({ data: { code: `${PREFIX}OUTLET`, slug: `${PREFIX}outlet`, name: PREFIX } });
        await mkdir(join(root, "sales"));
        await writeFile(join(root, "sales/2025-12.json"), JSON.stringify([170, 255, 204, 306].map((quantity, index) => ({ outlet_code: outlet.code, product_code: `${PREFIX}PCT`, date: `2025-12-${String(1 + index * 7).padStart(2, "0")}`, quantity }))
            .concat([170, 255, 204, 306].map((quantity, index) => ({ outlet_code: outlet.code, product_code: `${PREFIX}LR`, date: `2025-12-${String(1 + index * 7).padStart(2, "0")}`, quantity })))));
        process.env.OUTLET_JSON_STORAGE_DIR = root;
        const query = { ...period, search: PREFIX, is_others: false };
        const keys = (report: { columns: { key: string }[] }) => report.columns.map(column => column.key);

        // D3: Model omits SS TOKO and SS GUDANG from the default columns; a request that names them gets their values.
        const modelDefault = await forecast.reportRows({ scope: "ALL", query });
        expect(keys(modelDefault)).toContain("safety_stock");
        expect(keys(modelDefault)).not.toContain("safety_stock_outlet");
        expect(keys(modelDefault)).not.toContain("safety_stock_warehouse");
        const named = ["fg_code", "safety_stock_outlet", "safety_stock_warehouse"] as const;
        expect((await forecast.reportRows({ scope: "ALL", query, columns: [...named] })).rows).toEqual([
            { fg_code: lr.sku, safety_stock_outlet: 0, safety_stock_warehouse: 0 },
            { fg_code: pct.sku, safety_stock_outlet: 50, safety_stock_warehouse: 160 },
        ]);
        const modelCsv = (await forecast.reportCsv({ scope: "ALL", query })).toString("utf8").split("\r\n")[0] ?? "";
        expect(modelCsv).not.toContain("SS TOKO");
        expect(modelCsv).not.toContain("SS GUDANG");

        // AC17: Percentage keeps the default columns; the PERCENTAGE row shows 50 and 160, the LINEAR_REGRESSION row 0 and 0.
        await setting("PERCENTAGE");
        expect(keys(await forecast.reportRows({ scope: "ALL", query }))).toEqual(expect.arrayContaining(["safety_stock_outlet", "safety_stock_warehouse"]));
        expect((await forecast.reportRows({ scope: "ALL", query, columns: [...named] })).rows).toEqual([
            { fg_code: lr.sku, safety_stock_outlet: 0, safety_stock_warehouse: 0 },
            { fg_code: pct.sku, safety_stock_outlet: 50, safety_stock_warehouse: 160 },
        ]);

        // D4: Others omit the four safety columns by default; an old request that names them gets 0.
        for (const method of ["PERCENTAGE", "MODEL"] as const) {
            await setting(method);
            const othersDefault = await forecast.reportOthersRows({ scope: "ALL", query: { ...period, search: PREFIX } });
            for (const key of ["safety_percentage", "safety_stock", "safety_stock_outlet", "safety_stock_warehouse"]) expect(keys(othersDefault)).not.toContain(key);
            const old = await forecast.reportOthersRows({ scope: "ALL", query: { ...period, search: PREFIX }, columns: ["fg_code", "safety_percentage", "safety_stock", "safety_stock_ratio", "safety_stock_outlet", "safety_stock_warehouse"] });
            expect(old.rows).toEqual([{ fg_code: others.sku, safety_percentage: 0, safety_stock: 0, safety_stock_ratio: 0, safety_stock_outlet: 0, safety_stock_warehouse: 0 }]);
        }
    } finally {
        if (previousDir === undefined) delete process.env.OUTLET_JSON_STORAGE_DIR;
        else process.env.OUTLET_JSON_STORAGE_DIR = previousDir;
        await remove(root, { recursive: true, force: true });
        if (originalSetting) await prisma.forecastSetting.upsert({ where: { id: 1 }, create: originalSetting, update: originalSetting });
        else await prisma.forecastSetting.deleteMany({ where: { id: 1 } });
    }
});


// percentage-settings (T9): reports and exports read the scopes through the same read as the list (BR8).
const SCOPES = {
    warehouse_safety_top6_percentage: 20, warehouse_safety_top6_sales_window_months: 1, warehouse_safety_top6_application_months: 6,
    warehouse_safety_others_percentage: 20, warehouse_safety_others_sales_window_months: 1, warehouse_safety_others_application_months: 3,
};
const SETTING_COLUMNS = { sales_history_months: true, ...Object.fromEntries(Object.keys(SCOPES).map((key) => [key, true])) } as const;
const ACTOR = "report-c@test.local";

/** Pins the Lainnya scope and runs `body`; the settings row is restored afterwards. */
async function withScopes(values: Partial<typeof SCOPES> & { sales_history_months?: number }, body: () => Promise<void>) {
    const previous = await prisma.forecastSetting.findUnique({ where: { id: 1 }, select: SETTING_COLUMNS });
    const pinned = { ...SCOPES, sales_history_months: 3, ...values };
    await prisma.forecastSetting.upsert({ where: { id: 1 }, create: { id: 1, ...pinned }, update: pinned });
    try {
        await body();
    } finally {
        if (previous) await prisma.forecastSetting.update({ where: { id: 1 }, data: previous });
        else await prisma.forecastSetting.deleteMany({ where: { id: 1 } });
    }
}

type MonthSales = { year: number; month: number; qty: number };
/** A regular FG without a forecast group, PERCENTAGE rows from November 2026, opening stock, and Sales per month. */
async function createReportFg(suffix: string, bases: number[], options: { stock: number; sales: MonthSales[]; safetyStock?: number }) {
    const code = `${PREFIX}${suffix}`;
    // The slug keeps the case of PREFIX: the cleanup of this file finds FG rows by it.
    const fg = await createFgItem(code);
    for (const [index, base] of bases.entries()) {
        const month = ((10 + index) % 12) + 1;
        const year = 2026 + Math.floor((10 + index) / 12);
        await prisma.forecast.create({ data: {
            item_id: fg.id, item_type: "FG", month, year, model_used: "PERCENTAGE", status: "DRAFT", base_forecast: base, final_forecast: base, need_produce: 0,
            is_actionable: index === 0, forecast_for: new Date(Date.UTC(year, month - 1, 1)), generated_in: new Date(Date.UTC(2026, 10, 1)),
        } });
    }
    if (options.stock > 0) await setStock(fg.id, options.stock);
    if (options.safetyStock !== undefined) {
        await prisma.fGSafetyStock.create({ data: { item_id: fg.id, item_type: "FG", month: 11, year: 2026, mean_absolute_error: 0, safety_stock_quantity: options.safetyStock, safety_stock_ratio: 0, z_value_used: 1.65, additional_ratio: 0 } });
    }
    const channel = await prisma.issuanceChannel.create({ data: { code: `${PREFIX}CH-${suffix}`, name: PREFIX, created_by: ACTOR } });
    await prisma.itemIssuance.createMany({ data: options.sales.map((entry) => ({ item_id: fg.id, item_type: "FG", channel_id: channel.id, year: entry.year, month: entry.month, qty: entry.qty, created_by: ACTOR })) });
    return fg;
}

const parseCsv = (buffer: Buffer) => z.array(z.record(z.string(), z.string())).parse(parse(buffer.toString(), { columns: true, bom: true, skip_empty_lines: true }));

test("AC24: print, CSV, and export show the same monthly FC, Total Forecast, Safety Stock FC, and JML FC in PURE and DISPLAY", async () => {
    // The AC8 FG: Lainnya p 20, n 3, window 1, Sales M−1 800 → Gudang 160, a real Outlet Sales file → Toko 120; opening stock 500; FC Safety 150.
    const outletSales = await useOutletSales({ outletCode: `${PREFIX}TOKO`, months: [{ year: 2026, month: 10 }] });
    try {
      await withScopes({}, async () => {
        const fg = await createReportFg("AC24", [1000, 1000, 1000, 1000], { stock: 500, safetyStock: 150, sales: [{ year: 2026, month: 10, qty: 800 }] });
        await outletSales.addProducts([fg.sku]);
        const query = { start_month: 11, start_year: 2026, horizon: 4, search: fg.sku };
        const columns = ["forecast-values", "total_forecast", "safety_stock", "total_demand"] as const;
        const named = ["FC Nov 2026", "FC Des 2026", "FC Jan 2027", "FC Feb 2027", "TOTAL FORECAST", "SAFETY STOCK FC", "JML FC"];
        const expected = {
            PURE: [1280, 1280, 1280, 1000, 4840, 150, 4990],
            DISPLAY: [780, 1280, 1280, 1000, 4340, 150, 4490],
        } as const;

        for (const mode of ["PURE", "DISPLAY"] as const) {
            const request: RequestForecastReportDTO = { scope: "ALL", query: { ...query, export_mode: mode }, columns: [...columns] };

            // POST /forecast/report/print
            const print = await forecast.reportRows(request);
            expect(print.columns.map((column) => column.label)).toEqual(named);
            expect(print.columns.map((column) => print.rows[0]?.[column.key])).toEqual([...expected[mode]]);

            // POST /forecast/report/csv
            const csvRow = parseCsv(await forecast.reportCsv(request))[0]!;
            expect(named.map((label) => Number(csvRow[label]))).toEqual([...expected[mode]]);

            // GET /forecast/export with export_columns
            const exported = parseCsv(await forecast.exportCsv({ ...query, export_mode: mode, export_columns: columns.join(",") }))[0]!;
            expect(named.map((label) => Number(exported[label]))).toEqual([...expected[mode]]);

            // GET /forecast/export without export_columns: one row per month with the same monthly FC.
            const monthly = parseCsv(await forecast.exportCsv({ ...query, export_mode: mode }));
            expect(monthly).toHaveLength(4);
            expect(monthly.map((row) => Number(row[mode === "PURE" ? "PURE_FORECAST" : "FINAL_FORECAST"]))).toEqual(expected[mode].slice(0, 4));
        }

        // GET /forecast/:fg_slug shows the same gross and final per month.
        const detail = await getForecastDetail(prisma, fg.id, 11, 2026, 4);
        expect([detail.safety_stock_outlet, detail.safety_stock_warehouse]).toEqual([TOKO_120, 160]);
        expect(detail.monthly_data.map((month) => month.gross_forecast)).toEqual([1280, 1280, 1280, 1000]);
        expect(detail.monthly_data.map((month) => month.final_forecast)).toEqual([780, 1280, 1280, 1000]);
      });
    } finally {
        await outletSales.restore();
    }
});

test("a report with a sales window of 6 months and sales_history_months 3 still returns 3 history months", async () => {
    // Window May–Oct 2026: 1,200 × 3, 0, 0, 600 → 4,200 × 20 ÷ (100 × 4 months) = 210 (Lainnya p 20, W 6).
    await withScopes({ warehouse_safety_others_sales_window_months: 6 }, async () => {
        const fg = await createReportFg("W6", [1000], { stock: 0, sales: [
            { year: 2026, month: 5, qty: 1200 }, { year: 2026, month: 6, qty: 1200 }, { year: 2026, month: 7, qty: 1200 }, { year: 2026, month: 10, qty: 600 },
        ] });
        const request: RequestForecastReportDTO = { scope: "ALL", query: { start_month: 11, start_year: 2026, horizon: 1, search: fg.sku }, columns: ["fg_code", "sales-history", "safety_stock_warehouse"] };

        const report = await forecast.reportRows(request);
        expect(report.history_periods.map((entry) => entry.month)).toEqual([8, 9, 10]);
        expect(report.columns.map((column) => column.label)).toEqual(["SKU", "ACT Agu 2026", "ACT Sep 2026", "ACT Okt 2026", "SS GUDANG (PER BULAN)"]);
        expect(report.rows[0]?.safety_stock_warehouse).toBe(210);

        const csv = parseCsv(await forecast.reportCsv(request))[0]!;
        expect(Object.keys(csv).filter((header) => header.startsWith("ACT "))).toHaveLength(3);
        expect(Number(csv["SS GUDANG (PER BULAN)"])).toBe(210);
    });
});
