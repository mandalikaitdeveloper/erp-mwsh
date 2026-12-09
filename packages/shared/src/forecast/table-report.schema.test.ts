import { describe, expect, test } from "bun:test";
import { RequestForecastReportSchema, ResponseForecastReportSchema, RequestForecastPrintReportSchema, ResponseForecastPrintReportSchema, RequestForecastOthersReportSchema, ResponseForecastOthersReportSchema } from "./forecast.schema.ts";
import { RequestForecastRmReportSchema, ResponseForecastRmReportSchema, RequestForecastRmPrintReportSchema, ResponseForecastRmPrintReportSchema } from "./rm/rm-forecast.schema.ts";
import { RequestFGRecipeTableReportSchema, ResponseFGRecipeTableReportSchema } from "./recipe/recipe.schema.ts";

const period = { year: 2026, month: 10 };
const cases = [
    { name: "FG", request: RequestForecastReportSchema, response: ResponseForecastReportSchema, id: "3f2c8a14-7b6d-4e0a-9c55-1d2e3f4a5b6c", query: {}, key: "fg_name", metadata: { periods: [period], history_periods: [] } },
    { name: "Others", request: RequestForecastOthersReportSchema, response: ResponseForecastOthersReportSchema, id: "3f2c8a14-7b6d-4e0a-9c55-1d2e3f4a5b6c", query: {}, key: "fg_name", metadata: { periods: [period], history_periods: [] } },
    { name: "RM", request: RequestForecastRmReportSchema, response: ResponseForecastRmReportSchema, id: "0f6a5c2e-8b1d-4c3a-9e7f-1a2b3c4d5e6f", query: {}, key: "name", metadata: { periods: [period], history_periods: [], po_periods: [] } },
    { name: "Recipe", request: RequestFGRecipeTableReportSchema, response: ResponseFGRecipeTableReportSchema, id: "fg-one", query: {}, key: "fg_name", metadata: {} },
];
for (const entry of cases) describe(`${entry.name} table report`, () => {
    const body = { scope: "SELECTED", selected_ids: [entry.id], query: entry.query, columns: [entry.key] };
    const response = { title: entry.name, columns: [{ key: entry.key, label: "Name" }], rows: [{ [entry.key]: "Example" }], total: 1, ...entry.metadata };
    test("validates typed selected and ALL contracts", () => {
        expect(entry.request.safeParse(body).success).toBe(true);
        expect(entry.request.safeParse({ scope: "ALL", query: entry.query, columns: [entry.key] }).success).toBe(true);
        expect(entry.request.safeParse({ ...body, scope: "ALL" }).success).toBe(false);
        expect(entry.response.safeParse(response).success).toBe(true);
    });
    test("rejects empty/duplicate/wrong IDs, invalid columns and legacy query fields", () => {
        for (const selected_ids of [[], [entry.id, entry.id], [7]]) expect(entry.request.safeParse({ ...body, selected_ids }).success).toBe(false);
        for (const columns of [["actions"], [entry.key, entry.key], []]) expect(entry.request.safeParse({ ...body, columns }).success).toBe(false);
        for (const query of [{ ...entry.query, page: 2 }, { ...entry.query, take: 25 }, { ...entry.query, selected_rm_slugs: "old" }, { ...entry.query, visibleColumns: "name" }]) expect(entry.request.safeParse({ ...body, query }).success).toBe(false);
    });
    test("rejects inconsistent totals, extra row cells, nonfinite values and unknown response columns", () => {
        expect(entry.response.safeParse({ ...response, total: 2 }).success).toBe(false);
        expect(entry.response.safeParse({ ...response, rows: [{ [entry.key]: "Example", hidden: "secret" }] }).success).toBe(false);
        expect(entry.response.safeParse({ ...response, rows: [{ [entry.key]: Infinity }] }).success).toBe(false);
        expect(entry.response.safeParse({ ...response, columns: [{ key: "unknown", label: "Unknown" }], rows: [{ unknown: "Example" }] }).success).toBe(false);
    });
});

test("RM report query carries the Status WO filter and rejects unknown values", () => {
    for (const value of ["EMPTY", "PENDING", "CORRECTION", "APPROVED"] as const) {
        expect(RequestForecastRmReportSchema.parse({ scope: "ALL", query: { group: "FFO", work_order_review: value } }).query?.work_order_review).toBe(value);
    }
    expect(RequestForecastRmReportSchema.safeParse({ scope: "ALL", query: { work_order_review: "DRAFT" } }).success).toBe(false);
});

test("forecast JSON period/boolean fields are strict and reject horizons beyond 2100", () => {
    for (const schema of [RequestForecastReportSchema, RequestForecastOthersReportSchema, RequestForecastRmReportSchema]) {
        for (const query of [{ horizon: "4" }, { start_month: "10" }, { is_others: "true" }, { horizon: 13 }, { start_year: 2100, start_month: 12, horizon: 2 }]) expect(schema.safeParse({ scope: "ALL", query }).success).toBe(false);
        expect(schema.safeParse({ scope: "ALL", query: { start_year: 2100, start_month: 12, horizon: 1 } }).success).toBe(true);
    }
});
test("forecast dynamic columns preserve order and must reference declared periods", () => {
    const columns = [{ key: "forecast-values:2026:10" as const, label: "FC Oct" }, { key: "fg_name" as const, label: "Name" }];
    const report = { title: "FG", columns, rows: [{ "forecast-values:2026:10": 20, fg_name: "FG1" }], total: 1, periods: [period], history_periods: [] };
    expect(RequestForecastReportSchema.safeParse({ scope: "ALL", columns: columns.map(column => column.key) }).success).toBe(true);
    expect(ResponseForecastReportSchema.parse(report).columns).toEqual(columns);
    expect(ResponseForecastReportSchema.safeParse({ ...report, periods: [] }).success).toBe(false);
    expect(ResponseForecastReportSchema.safeParse({ ...report, periods: [period, period] }).success).toBe(false);
});
test("recipe JSON periods normalize to four and reject invalid calendar ranges", () => {
    for (const schema of [RequestFGRecipeTableReportSchema]) {
        expect(schema.parse({ scope: "ALL", query: { start_year: 2026, start_month: 10, horizon: 1 } }).query?.horizon).toBe(4);
        expect(schema.safeParse({ scope: "ALL", query: { start_year: 2100, start_month: 12, horizon: 1 } }).success).toBe(false);
        expect(schema.safeParse({ scope: "ALL", query: { start_year: 2026, start_month: 10, horizon: "4" } }).success).toBe(false);
    }
});
test("history at the earliest forecast anchor retains the preceding calendar year", () => {
    const report = { title: "FG", columns: [{ key: "sales-history:1999:12", label: "ACT Dec" }], rows: [{ "sales-history:1999:12": 20 }], total: 1, periods: [{ year: 2000, month: 1 }], history_periods: [{ year: 1999, month: 12 }] };
    expect(ResponseForecastReportSchema.safeParse(report).success).toBe(true);
    expect(RequestForecastReportSchema.safeParse({ scope: "ALL", columns: ["sales-history:1999:12"] }).success).toBe(true);
});

test("validates RM presentation metadata and aligns it with report rows", () => {
    const presentation = { sku: "RM001", effective_horizon: 4, need_purchase_sign: "positive", forecast_cells: [{ month: 10, year: 2026, in_horizon: true, manual_override: true, allocation_shortage: false }] };
    const report = { title: "RM", columns: [{ key: "name", label: "Material" }], rows: [{ name: "Material" }], total: 1, periods: [{ month: 10, year: 2026 }], history_periods: [], po_periods: [], presentation: [presentation], visibility: "VISIBLE", source_modes: ["FG_BOM"] };
    expect(ResponseForecastRmReportSchema.parse(report)).toHaveProperty("presentation", [presentation]);
    expect(ResponseForecastRmReportSchema.safeParse({ ...report, presentation: [] }).success).toBe(false);
    expect(ResponseForecastRmReportSchema.safeParse({ ...report, presentation: [{ ...presentation, forecast_cells: [{ ...presentation.forecast_cells[0], month: 11 }] }] }).success).toBe(false);
    expect(ResponseForecastRmReportSchema.safeParse({ ...report, source_modes: ["unknown"] }).success).toBe(false);
});

test("only FG and RM print requests accept the model selector beside the name", () => {
    const sets = [
        { schema: RequestForecastPrintReportSchema, key: "fg_name" },
        { schema: RequestForecastRmPrintReportSchema, key: "name" },
    ] as const;
    for (const { schema, key } of sets) {
        expect(schema.safeParse({ scope: "ALL", columns: [key, "model_used"] }).success).toBe(true);
        expect(schema.safeParse({ scope: "ALL", columns: ["model_used"] }).success).toBe(false);
        expect(schema.safeParse({ scope: "ALL", columns: [key] }).success).toBe(true);
    }
    for (const schema of [RequestForecastReportSchema, RequestForecastOthersReportSchema, RequestForecastRmReportSchema]) {
        expect(schema.safeParse({ scope: "ALL", columns: ["model_used"] }).success).toBe(false);
    }
});

test("print projections accept actual models and preserve old strict report payloads", () => {
    const sets = [
        { key: "fg_name", print: ResponseForecastPrintReportSchema, legacy: ResponseForecastReportSchema, extra: {} },
        { key: "name", print: ResponseForecastRmPrintReportSchema, legacy: ResponseForecastRmReportSchema, extra: { po_periods: [] } },
    ] as const;
    for (const { key, print, legacy, extra } of sets) {
        const columns = [{ key, label: "Name" }];
        const report = { title: "Forecast", columns, rows: [{ [key]: "Item" }], total: 1, periods: [period], history_periods: [], ...extra };
        expect(print.safeParse(report).success).toBe(true);
        expect(legacy.safeParse(report).success).toBe(true);
        for (const model_used of ["HOLT_WINTERS", null, "AUTO", "PERCENTAGE", 42] as const) {
            const projected = { ...report, columns: [...columns, { key: "model_used", label: "Model" }], rows: [{ [key]: "Item", model_used }] };
            expect(print.safeParse(projected).success).toBe(model_used === "HOLT_WINTERS" || model_used === null);
            expect(legacy.safeParse(projected).success).toBe(false);
        }
    }
});

test("forecast group print columns need the name column and stay out of CSV and Others", () => {
    const groupKeys = ["forecast_group_id", "forecast_group_name", "forecast_group_rank"] as const;
    expect(RequestForecastPrintReportSchema.safeParse({ scope: "ALL", columns: ["fg_name", ...groupKeys] }).success).toBe(true);
    expect(RequestForecastPrintReportSchema.safeParse({ scope: "ALL", columns: ["forecast_group_rank"] }).success).toBe(false);
    for (const schema of [RequestForecastReportSchema, RequestForecastOthersReportSchema]) {
        expect(schema.safeParse({ scope: "ALL", columns: ["fg_name", "forecast_group_rank"] }).success).toBe(false);
    }
});

test("forecast group print response validates projected values only when their columns exist", () => {
    const columns = [
        { key: "fg_name", label: "Name" },
        { key: "forecast_group_id", label: "Group ID" },
        { key: "forecast_group_name", label: "Group" },
        { key: "forecast_group_rank", label: "Rank" },
    ];
    const report = { title: "Forecast", columns, rows: [{ fg_name: "Item", forecast_group_id: "g1", forecast_group_name: "Group A", forecast_group_rank: 3 }], total: 1, periods: [period], history_periods: [] };
    expect(ResponseForecastPrintReportSchema.safeParse(report).success).toBe(true);
    expect(ResponseForecastPrintReportSchema.safeParse({ ...report, rows: [{ fg_name: "Item", forecast_group_id: null, forecast_group_name: null, forecast_group_rank: null }] }).success).toBe(true);
    for (const forecast_group_rank of [0, 2.5, "3"]) {
        expect(ResponseForecastPrintReportSchema.safeParse({ ...report, rows: [{ ...report.rows[0], forecast_group_rank }] }).success).toBe(false);
    }
    expect(ResponseForecastPrintReportSchema.safeParse({ ...report, rows: [{ ...report.rows[0], forecast_group_id: 5 }] }).success).toBe(false);
    expect(ResponseForecastReportSchema.safeParse(report).success).toBe(false);
    const legacy = { title: "Forecast", columns: [{ key: "fg_name", label: "Name" }], rows: [{ fg_name: "Item" }], total: 1, periods: [period], history_periods: [] };
    expect(ResponseForecastPrintReportSchema.safeParse(legacy).success).toBe(true);
    expect(ResponseForecastReportSchema.safeParse(legacy).success).toBe(true);
});
