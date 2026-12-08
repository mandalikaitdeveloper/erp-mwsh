import { expect, test } from "bun:test";
import { QueryForecastSchema, ResponseForecastSchema, ResponseForecastListSchema } from "./forecast.schema.js";
import { buildForecastReportColumns, withSafetyAdditionColumns } from "./forecast-report.js";

const item = ResponseForecastSchema.parse({
    item_id: "3f2c8a14-7b6d-4e0a-9c55-1d2e3f4a5b6c", sku: "FG", name: "Forecast", category_name: null,
    size: null, unit_name: null, forecast_group: null, z_value: 0, lead_time: 0,
    current_stock: 300, need_produce: 200, total_forecast: 200, safety_stock: 10,
    total_demand: 210, stock_surplus: 0, stock_covered_until: null,
    add_ss_ratio: 0, safety_percentage: 0, distribution_percentage: 0,
    reference_distribution_percentage: null, mape: null, safety_stock_summary: null,
    sales_history: [{ month: 12, year: 2025, actual_sales: 500 }],
    monthly_data: [{ month: 1, year: 2026, base_forecast: 400, gross_forecast: 500,
        final_forecast: 200, trend: "STABLE", status: "ADJUSTED", is_actionable: true,
        additional_ratio: 0, safety_stock_ratio: 0, add_ss_ratio: 0, system_ratio: 0,
        model_used: "PERCENTAGE", mape: null, actual_sales: null }],
});
const ids = ["forecast-values", "total_forecast", "total_demand", "need_produce"] as const;
test("export query accepts explicit modes and keeps omission backward compatible", () => {
    for (const export_mode of ["PURE", "DISPLAY"] as const) expect(QueryForecastSchema.parse({ export_mode }).export_mode).toBe(export_mode);
    expect(QueryForecastSchema.parse({}).export_mode).toBeUndefined();
    expect(QueryForecastSchema.safeParse({ export_mode: "invalid" }).success).toBe(false);
});
test("Pure uses gross including adjustments, omits production and leaves display untouched", () => {
    const before = JSON.stringify(item);
    const columns = buildForecastReportColumns([item], ids, undefined, "PURE");
    expect(columns.map((column) => column.label)).toEqual(["FC Jan 2026", "TOTAL FORECAST", "JML FC"]);
    expect(columns.map((column) => column.value(item))).toEqual([500, 500, 510]);
    expect(buildForecastReportColumns([item], ids).map((column) => column.value(item))).toEqual([200, 200, 210, 200]);
    expect(JSON.stringify(item)).toBe(before);
});
test("Pure preserves zero gross, falls back only for missing gross, and matches sparse periods", () => {
    const zero = structuredClone(item);
    zero.monthly_data[0]!.gross_forecast = 0;
    expect(buildForecastReportColumns([zero], ids, undefined, "PURE")[0]!.value(zero)).toBe(0);
    zero.monthly_data[0]!.gross_forecast = null;
    const columns = buildForecastReportColumns([zero], ["forecast-values"], [{ month: 2, year: 2026 }, { month: 1, year: 2026 }], "PURE");
    expect(columns.map((column) => column.value(zero))).toEqual([null, 400]);
});

test("legacy Percentage rows do not export current master percentages as historical values", () => {
    const legacy = { ...item, percentage_snapshot_available: false };
    const columns = buildForecastReportColumns([legacy], ["distribution_percentage", "reference_distribution_percentage", "safety_percentage"]);
    expect(columns.map((column) => column.value(legacy))).toEqual([null, null, null]);
});


test("snapshot availability is optional and accepts only booleans", () => {
    expect(ResponseForecastSchema.parse(item).percentage_snapshot_available).toBeUndefined();
    for (const percentage_snapshot_available of [true, false]) {
        expect(ResponseForecastSchema.parse({ ...item, percentage_snapshot_available }).percentage_snapshot_available).toBe(percentage_snapshot_available);
    }
    expect(ResponseForecastSchema.safeParse({ ...item, percentage_snapshot_available: "false" }).success).toBe(false);
});


test("whole-period finalization metadata validates booleans and preserves old list responses", () => {
    const list = { items: [], total: 0, page: 1, take: 25, query: {} };
    expect(ResponseForecastListSchema.parse(list).period_finalized).toBeUndefined();
    expect(ResponseForecastListSchema.parse({ ...list, period_finalized: true }).period_finalized).toBe(true);
    expect(ResponseForecastListSchema.safeParse({ ...list, period_finalized: "true" }).success).toBe(false);
});


test("outlet and warehouse safety stock validate whole units and stay apart from FC Safety in reports", () => {
    const row = ResponseForecastSchema.parse({ ...item, safety_stock_outlet: 6 });
    expect(row).toHaveProperty("safety_stock_outlet", 6);
    expect(ResponseForecastSchema.safeParse({ ...item, safety_stock_outlet: -1 }).success).toBe(false);
    expect(ResponseForecastSchema.safeParse({ ...item, safety_stock_outlet: 1.5 }).success).toBe(false);
    const warehouseRow = ResponseForecastSchema.parse({ ...item, safety_stock_outlet: 6, safety_stock_warehouse: 160, safety_stock_warehouse_percentage: 20 });
    expect(ResponseForecastSchema.safeParse({ ...item, safety_stock_warehouse: -1 }).success).toBe(false);
    expect(ResponseForecastSchema.safeParse({ ...item, safety_stock_warehouse: 1.5 }).success).toBe(false);
    expect(ResponseForecastSchema.parse(item)).toMatchObject({ safety_stock_warehouse: 0, safety_stock_warehouse_percentage: 0 });
    const columns = buildForecastReportColumns([warehouseRow], ["safety_stock", "safety_stock_outlet", "safety_stock_warehouse"]);
    expect(columns.map(column => column.label)).toEqual(["SAFETY STOCK FC", "SS TOKO (PER BULAN)", "SS GUDANG (PER BULAN)"]);
    // FC Safety only: Toko and Gudang are inside Forecast M1 and never add to this column.
    expect(columns.map(column => column.value(warehouseRow))).toEqual([10, 6, 160]);
    expect(withSafetyAdditionColumns(["fg_code", "safety_stock", "safety_stock_outlet", "total_demand"])).toEqual(["fg_code", "safety_stock", "safety_stock_outlet", "safety_stock_warehouse", "total_demand"]);
    expect(withSafetyAdditionColumns(["fg_code", "total_demand"])).toEqual(["fg_code", "total_demand"]);
    const stockColumn = buildForecastReportColumns([row], ["current_stock"])[0]!;
    expect(stockColumn.label).toBe("STOK FISIK");
    expect(stockColumn.value(row)).toBe(300);
    expect(row.total_demand).toBe(210);
});

test("CSV target writes FC Safety as a plain number and labels FG size in ml with its type", () => {
    const row = ResponseForecastSchema.parse({ ...item, safety_stock_outlet: 6, size: 60, category_name: "EDP" });
    const csv = buildForecastReportColumns([row], ["fg_size", "fg_category", "safety_stock"], undefined, "DISPLAY", "CSV");
    expect(csv.map(column => column.label)).toEqual(["SIZE", "TYPE", "SAFETY STOCK FC"]);
    expect(csv.map(column => column.value(row))).toEqual(["60 ml", "EDP", 10]);
    const missing = ResponseForecastSchema.parse({ ...item, fg_size: null, fg_category: null });
    expect(csv.slice(0, 2).map(column => column.value(missing))).toEqual([null, null]);
    expect(buildForecastReportColumns([row], ["safety_stock"])[0]!.value(row)).toBe(10);
});

test("PURE Total Demand adds only the FC Safety that the response counts outside Total Fc", () => {
    const column = buildForecastReportColumns([item], ["total_demand"], undefined, "PURE")[0]!;
    // PERCENTAGE: total_demand = total_forecast + FC Safety, so PURE = gross + FC Safety.
    expect(column.value(item)).toBe(510);
    // MODEL: FC Safety is inside Forecast M1 and total_demand = total_forecast, so PURE = gross.
    const model = ResponseForecastSchema.parse({ ...item, total_demand: 200 });
    expect(column.value(model)).toBe(500);
});
test("identity columns read SKU and NAMA and keep the column ids", () => {
    const columns = buildForecastReportColumns([item], ["fg_code", "fg_name"]);
    expect(columns.map((column) => column.label)).toEqual(["SKU", "NAMA"]);
    expect(columns.map((column) => column.value(item))).toEqual(["FG", "Forecast"]);
});
