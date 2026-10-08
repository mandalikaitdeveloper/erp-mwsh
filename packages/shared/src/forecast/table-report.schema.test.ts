import { describe, expect, test } from "bun:test";
import { RequestForecastReportSchema, ResponseForecastReportSchema, RequestForecastOthersReportSchema, ResponseForecastOthersReportSchema } from "./forecast.schema.ts";
import { RequestForecastRmReportSchema, ResponseForecastRmReportSchema } from "./rm/rm-forecast.schema.ts";
import { RequestFGRecipeTableReportSchema, ResponseFGRecipeTableReportSchema } from "./recipe/recipe.schema.ts";
import { RequestRecipeMaterialReportSchema, ResponseRecipeMaterialReportSchema } from "./recipe/materials/materials.schema.ts";
import { RequestForecastGroupReportSchema, ResponseForecastGroupReportSchema } from "./settings/group.schema.ts";
import { RequestForecastHistoryReportSchema, ResponseForecastHistoryReportSchema } from "./settings/history.schema.ts";

const period = { year: 2026, month: 10 };
const materialQuery = { start_year: 2026, start_month: 10, horizon: 4 };
const materialMetadata = { material: { slug: "rm-one", barcode: "RM1", name: "Material", unit: "gram" }, period: materialQuery, stock: 10, total_requirement: 20, stock_gap: 10, complete: true, affected_fg_count: 1, totals: { history: [], monthly: [], safety_stock: { value: 2, complete: true } }, commercial_access: false };
const cases = [
    { name: "FG", request: RequestForecastReportSchema, response: ResponseForecastReportSchema, id: "fg-one", query: {}, key: "fg_name", metadata: { periods: [period], history_periods: [] } },
    { name: "Others", request: RequestForecastOthersReportSchema, response: ResponseForecastOthersReportSchema, id: "fg-one", query: {}, key: "fg_name", metadata: { periods: [period], history_periods: [] } },
    { name: "RM", request: RequestForecastRmReportSchema, response: ResponseForecastRmReportSchema, id: "rm-one", query: {}, key: "rm_name", metadata: { periods: [period], history_periods: [], po_periods: [] } },
    { name: "Recipe", request: RequestFGRecipeTableReportSchema, response: ResponseFGRecipeTableReportSchema, id: "fg-one", query: {}, key: "fg_name", metadata: {} },
    { name: "Materials", request: RequestRecipeMaterialReportSchema, response: ResponseRecipeMaterialReportSchema, id: "fg-one", query: materialQuery, key: "fg_name", metadata: materialMetadata },
    { name: "Groups", request: RequestForecastGroupReportSchema, response: ResponseForecastGroupReportSchema, id: "550e8400-e29b-41d4-a716-446655440000", query: {}, key: "name", metadata: {} },
    { name: "History", request: RequestForecastHistoryReportSchema, response: ResponseForecastHistoryReportSchema, id: 7, query: {}, key: "actor_email", metadata: {} },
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
        for (const selected_ids of [[], [entry.id, entry.id], [entry.id === 7 ? "7" : 7]]) expect(entry.request.safeParse({ ...body, selected_ids }).success).toBe(false);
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
test("recipe/material JSON periods normalize to four and reject invalid calendar ranges", () => {
    for (const schema of [RequestFGRecipeTableReportSchema, RequestRecipeMaterialReportSchema]) {
        expect(schema.parse({ scope: "ALL", query: { start_year: 2026, start_month: 10, horizon: 1 } }).query?.horizon).toBe(4);
        expect(schema.safeParse({ scope: "ALL", query: { start_year: 2100, start_month: 12, horizon: 1 } }).success).toBe(false);
        expect(schema.safeParse({ scope: "ALL", query: { start_year: 2026, start_month: 10, horizon: "4" } }).success).toBe(false);
    }
    expect(RequestRecipeMaterialReportSchema.safeParse({ scope: "ALL" }).success).toBe(false);
});
test("materials commercial-access union omits restricted supplier/price cells and metadata", () => {
    const publicReport = { title: "Material", columns: [{ key: "fg_name", label: "FG" }], rows: [{ fg_name: "FG" }], total: 1, ...materialMetadata };
    const commercial = { supplier: "Supplier", category: "Fragrance", source: "LOCAL", price: 100, currency: "IDR" };
    expect(ResponseRecipeMaterialReportSchema.safeParse({ ...publicReport, commercial }).success).toBe(false);
    expect(ResponseRecipeMaterialReportSchema.safeParse({ ...publicReport, columns: [{ key: "price", label: "Price" }], rows: [{ price: 100 }] }).success).toBe(false);
    expect(ResponseRecipeMaterialReportSchema.safeParse({ ...publicReport, commercial_access: true, commercial, columns: [{ key: "price", label: "Price" }], rows: [{ price: 100 }] }).success).toBe(true);
});
test("group GUID and history numeric identities and filter boundaries stay strict", () => {
    expect(RequestForecastGroupReportSchema.safeParse({ scope: "SELECTED", selected_ids: ["slug"] }).success).toBe(false);
    expect(RequestForecastHistoryReportSchema.safeParse({ scope: "SELECTED", selected_ids: [0] }).success).toBe(false);
    expect(RequestForecastHistoryReportSchema.safeParse({ scope: "ALL", query: { start_date: "2026-02-30" } }).success).toBe(false);
    expect(RequestForecastHistoryReportSchema.safeParse({ scope: "ALL", query: { start_date: "2026-10-10", end_date: "2026-10-01" } }).success).toBe(false);
    for (const columns of [["before"], ["after"], ["entity_id"]]) expect(RequestForecastHistoryReportSchema.safeParse({ scope: "ALL", columns }).success).toBe(false);
});

test("history at the earliest forecast anchor retains the preceding calendar year", () => {
    const report = { title: "FG", columns: [{ key: "sales-history:1999:12", label: "ACT Dec" }], rows: [{ "sales-history:1999:12": 20 }], total: 1, periods: [{ year: 2000, month: 1 }], history_periods: [{ year: 1999, month: 12 }] };
    expect(ResponseForecastReportSchema.safeParse(report).success).toBe(true);
    expect(RequestForecastReportSchema.safeParse({ scope: "ALL", columns: ["sales-history:1999:12"] }).success).toBe(true);
});
