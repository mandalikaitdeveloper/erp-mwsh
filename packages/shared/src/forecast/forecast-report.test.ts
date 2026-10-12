import { expect, test } from "bun:test";
import { QueryForecastSchema, ResponseForecastSchema, ResponseForecastListSchema } from "./forecast.schema.js";
import { buildForecastReportColumns } from "./forecast-report.js";

const item = ResponseForecastSchema.parse({
    fg_slug: "fg", fg_code: "FG", fg_name: "Forecast", fg_category: null,
    fg_size: null, fg_unit: null, forecast_group: null, z_value: 0, lead_time: 0,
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


test("outlet safety stock validates whole units and combines with forecast safety in reports", () => {
    const row = ResponseForecastSchema.parse({ ...item, safety_stock_outlet: 6 });
    expect(row).toHaveProperty("safety_stock_outlet", 6);
    expect(ResponseForecastSchema.safeParse({ ...item, safety_stock_outlet: -1 }).success).toBe(false);
    expect(ResponseForecastSchema.safeParse({ ...item, safety_stock_outlet: 1.5 }).success).toBe(false);
    const columns = buildForecastReportColumns([row], ["safety_stock"]);
    expect(columns.map(column => column.label)).toEqual(["TOTAL SAFETY STOCK"]);
    expect(columns[0]!.value(row)).toBe("16 (FC 10 + Toko 6)");
    expect(buildForecastReportColumns([row], ["safety_stock_outlet"])).toHaveLength(0);
    const stockColumn = buildForecastReportColumns([row], ["current_stock"])[0]!;
    expect(stockColumn.label).toBe("STOK FISIK");
    expect(stockColumn.value(row)).toBe(300);
    expect(row.total_demand).toBe(210);
});

test("CSV target writes safety stock as a plain total and labels FG size in ml with its type", () => {
    const row = ResponseForecastSchema.parse({ ...item, safety_stock_outlet: 6, fg_size: 60, fg_category: "EDP" });
    const csv = buildForecastReportColumns([row], ["fg_size", "fg_category", "safety_stock"], undefined, "DISPLAY", "CSV");
    expect(csv.map(column => column.label)).toEqual(["SIZE", "TYPE", "TOTAL SAFETY STOCK"]);
    expect(csv.map(column => column.value(row))).toEqual(["60 ml", "EDP", 16]);
    const missing = ResponseForecastSchema.parse({ ...item, fg_size: null, fg_category: null });
    expect(csv.slice(0, 2).map(column => column.value(missing))).toEqual([null, null]);
    expect(buildForecastReportColumns([row], ["safety_stock"])[0]!.value(row)).toBe("16 (FC 10 + Toko 6)");
});
