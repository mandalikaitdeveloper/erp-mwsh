import { expect, test } from "bun:test";
import {
    QueryOutletSafetyStockSchema,
    ResponseOutletSafetyStockSchema,
    ResponseOutletSafetyStockSummarySchema,
    SAFETY_STOCK_SERVICE_LEVELS,
    SAFETY_STOCK_Z_BY_LEVEL,
} from "./safety-stock.schema.js";

const hex = "a".repeat(64);
const week = (start: string, end: string, incomplete = false) => ({ start, end, incomplete });
const weeks4 = [
    week("2026-04-02", "2026-04-08"), week("2026-04-09", "2026-04-15"),
    week("2026-04-16", "2026-04-22"), week("2026-04-23", "2026-04-29"),
];
const detailRow = () => ({
    outlet_code: "OUT", outlet_name: null, product_code: "FG", product_name: null, product_status: "ACTIVE",
    weeks: [11, 9, 15, 10], total_sales: 45, weekly_average: 11.25, standard_deviation: 2.63,
    safety_stock: 3, buffer_weeks: 0.2667, insufficient_history: false,
});
const detailValid = () => ({
    month: 4, year: 2026, service_level: 80, z_value: 0.8416212335729143,
    weeks: weeks4, revisions: [{ period: "2026-04", revision: hex }],
    has_data: true, data: [detailRow()], total: 1, page: 1, take: 50,
    reconciliation: { calendar_month_sales: 45, counted_week_sales: 45, delta: 0 },
    excluded_unknown_products: 0, excluded_unknown_outlets: 0,
    query: { month: 4, year: 2026, service_level: 80, status: ["ACTIVE"], include_others: true, page: 1, take: 50, order: "asc" },
});
const summaryRow = () => ({
    product_code: "FG", product_name: null, product_status: "ACTIVE", total_sales: 90,
    safety_stock: 6, outlet_count: 2, sales_to_stock_ratio: 15, buffer_percentage: 6.6667,
});
const summaryValid = () => ({
    month: 4, year: 2026, service_level: 80, z_value: 0.8416212335729143,
    weeks: weeks4, revisions: [{ period: "2026-04", revision: hex }],
    has_data: true, data: [summaryRow()], total: 1, page: 1, take: 50,
    reconciliation: { calendar_month_sales: 90, counted_week_sales: 90, delta: 0 },
    excluded_unknown_products: 0,
    query: { month: 4, year: 2026, service_level: 80, status: ["ACTIVE"], include_others: true, page: 1, take: 50, order: "asc" },
});

test("query applies defaults and accepts URL strings without z.coerce", () => {
    const parsed = QueryOutletSafetyStockSchema.parse({ month: "4", year: "2026" });
    expect(parsed).toEqual({
        month: 4, year: 2026, service_level: 80, status: ["ACTIVE"],
        include_others: true, page: 1, take: 50, order: "asc",
    });
});

test("query status accepts only item statuses, 1 to 3 values, no duplicate (BR5, AC8)", () => {
    const base = { month: "4", year: "2026" };
    const parse = (status: string) => QueryOutletSafetyStockSchema.safeParse({ ...base, status });
    expect(QueryOutletSafetyStockSchema.parse(base).status).toEqual(["ACTIVE"]);
    expect(parse("ACTIVE,NEW_LAUNCHING,DISCONTINUE").success).toBe(true);
    for (const bad of ["FAVOURITE", "PENDING", "ACTIVE,FAVOURITE", "ACTIVE,ACTIVE", "ACTIVE,NEW_LAUNCHING,DISCONTINUE,ACTIVE", ""]) {
        expect(parse(bad).success).toBe(false);
    }
    const invalid = parse("FAVOURITE");
    expect(invalid.success ? "" : invalid.error.issues.map((issue) => issue.message).join("|")).toContain("Status item tidak valid");
    const duplicate = parse("ACTIVE,ACTIVE");
    expect(duplicate.success ? "" : duplicate.error.issues.map((issue) => issue.message).join("|")).toContain("Status item tidak boleh duplikat");
});

test("responses carry item statuses for product_status and the query echo (AC8)", () => {
    const detail = detailValid();
    expect(ResponseOutletSafetyStockSchema.safeParse({ ...detail, data: [{ ...detailRow(), product_status: "NEW_LAUNCHING" }] }).success).toBe(true);
    for (const status of ["FAVOURITE", "PENDING"]) {
        expect(ResponseOutletSafetyStockSchema.safeParse({ ...detail, data: [{ ...detailRow(), product_status: status }] }).success).toBe(false);
        expect(ResponseOutletSafetyStockSummarySchema.safeParse({ ...summaryValid(), data: [{ ...summaryRow(), product_status: status }] }).success).toBe(false);
    }
    expect(ResponseOutletSafetyStockSchema.safeParse({ ...detail, query: { ...detail.query, status: ["FAVOURITE"] } }).success).toBe(false);
});

test("query rejects service levels outside the fixed table and impossible periods", () => {
    const base = { month: "4", year: "2026" };
    for (const bad of [
        { ...base, service_level: "82" },
        { ...base, service_level: "100" },
        { month: "13", year: "2026" },
        { month: "4", year: "1999" },
        { ...base, take: "501" },
        { ...base, take: "0" },
        { ...base, page: "0" },
    ]) {
        expect(QueryOutletSafetyStockSchema.safeParse(bad).success).toBe(false);
    }
});

test("BR4: take 500 is accepted, the default stays 50, and the responses echo take 500", () => {
    const base = { month: "4", year: "2026" };
    expect(QueryOutletSafetyStockSchema.parse({ ...base, take: "500" }).take).toBe(500);
    expect(QueryOutletSafetyStockSchema.parse(base).take).toBe(50);
    const detail = detailValid();
    expect(ResponseOutletSafetyStockSchema.safeParse({ ...detail, take: 500, query: { ...detail.query, take: 500 } }).success).toBe(true);
    expect(ResponseOutletSafetyStockSchema.safeParse({ ...detail, take: 501, query: { ...detail.query, take: 501 } }).success).toBe(false);
    const summary = summaryValid();
    expect(ResponseOutletSafetyStockSummarySchema.safeParse({ ...summary, take: 500, query: { ...summary.query, take: 500 } }).success).toBe(true);
    expect(ResponseOutletSafetyStockSummarySchema.safeParse({ ...summary, take: 501, query: { ...summary.query, take: 501 } }).success).toBe(false);
});

test("query parses comma-separated status and category lists strictly", () => {
    const base = { month: "4", year: "2026" };
    expect(QueryOutletSafetyStockSchema.parse({ ...base, status: "NEW_LAUNCHING,DISCONTINUE" }).status)
        .toEqual(["NEW_LAUNCHING", "DISCONTINUE"]);
    expect(QueryOutletSafetyStockSchema.parse({ ...base, category_slug: "food,drink" }).category_slug).toEqual(["food", "drink"]);
    for (const bad of [
        { ...base, status: "" },
        { ...base, status: "PENDING,BOGUS" },
        { ...base, category_slug: "a,,b" },
        { ...base, category_slug: "" },
        { ...base, category_slug: "a,a" },
    ]) {
        expect(QueryOutletSafetyStockSchema.safeParse(bad).success).toBe(false);
    }
});

test("query treats blank filters as absent and only accepts boolean literals for include_others", () => {
    const parsed = QueryOutletSafetyStockSchema.parse({ month: "4", year: "2026", outlet_code: "  ", search: "" });
    expect(parsed.outlet_code).toBeUndefined();
    expect(parsed.search).toBeUndefined();
    expect(QueryOutletSafetyStockSchema.parse({ month: "4", year: "2026", include_others: "false" }).include_others).toBe(false);
    expect(QueryOutletSafetyStockSchema.safeParse({ month: "4", year: "2026", include_others: "yes" }).success).toBe(false);
});

test("service-level table is fixed to nine levels with the legacy Z values", () => {
    expect(SAFETY_STOCK_SERVICE_LEVELS).toEqual([80, 85, 90, 95, 97.5, 98, 99, 99.5, 99.9]);
    expect(SAFETY_STOCK_Z_BY_LEVEL[80]).toBe(0.8416212335729143);
    expect(SAFETY_STOCK_Z_BY_LEVEL[97.5]).toBe(1.959963984540054);
    expect(SAFETY_STOCK_Z_BY_LEVEL[99.9]).toBe(3.090232306167813);
    expect(Object.keys(SAFETY_STOCK_Z_BY_LEVEL)).toHaveLength(9);
});

test("detail response accepts a consistent payload", () => {
    expect(ResponseOutletSafetyStockSchema.parse(detailValid()).data[0]?.safety_stock).toBe(3);
});

test("detail response rejects inconsistent weeks, revisions, pagination and reconciliation", () => {
    const valid = detailValid();
    const bad = [
        { ...valid, weeks: weeks4.slice(0, 3) },
        { ...valid, data: [{ ...detailRow(), weeks: [1, 2, 3] }] },
        { ...valid, data: [{ ...detailRow(), safety_stock: 2.5 }] },
        { ...valid, data: [{ ...detailRow(), standard_deviation: -1 }] },
        { ...valid, has_data: true, revisions: [{ period: "2026-04", revision: null }] },
        { ...valid, has_data: false, revisions: [{ period: "2026-04", revision: null }] },
        { ...valid, data: [detailRow(), detailRow()], take: 1, total: 2 },
        { ...valid, reconciliation: { calendar_month_sales: 45, counted_week_sales: 50, delta: 0 } },
    ];
    for (const payload of bad) {
        expect(ResponseOutletSafetyStockSchema.safeParse(payload).success).toBe(false);
    }
});

test("detail response accepts an absent period as empty with null revisions", () => {
    const absent = { ...detailValid(), has_data: false, data: [], total: 0, revisions: [{ period: "2026-04", revision: null }] };
    expect(ResponseOutletSafetyStockSchema.safeParse(absent).success).toBe(true);
});

test("summary response accepts nullable ratios and rejects negative totals", () => {
    const nullable = { ...summaryValid(), data: [{ ...summaryRow(), sales_to_stock_ratio: null, buffer_percentage: null, safety_stock: 0 }] };
    expect(ResponseOutletSafetyStockSummarySchema.safeParse(nullable).success).toBe(true);
    expect(ResponseOutletSafetyStockSummarySchema.safeParse({ ...summaryValid(), data: [{ ...summaryRow(), total_sales: -1 }] }).success).toBe(false);
    expect(ResponseOutletSafetyStockSummarySchema.safeParse({ ...summaryValid(), data: [{ ...summaryRow(), outlet_count: 0.5 }] }).success).toBe(false);
});
