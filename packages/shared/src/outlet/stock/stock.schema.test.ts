import { expect, test } from "bun:test";
import {
    QueryOutletStockSchema,
    QueryOutletStockDetailSchema,
    ParamOutletStockSchema,
    ResponseOutletStockSchema,
    ResponseOutletStockDetailSchema,
} from "./stock.schema.js";

test("summary query applies defaults and normalizes blank search", () => {
    expect(QueryOutletStockSchema.parse({})).toEqual({ page: 1, take: 25, sortBy: "code", sortOrder: "asc" });
    expect(QueryOutletStockSchema.parse({ search: "   " }).search).toBeUndefined();
    expect(QueryOutletStockSchema.parse({ page: "2", take: "100", type: "ONLINE", period_month: "2026-10" }))
        .toMatchObject({ page: 2, take: 100, type: "ONLINE", period_month: "2026-10" });
});

test("summary query rejects bad period, take, type and sort", () => {
    for (const bad of [
        { period_month: "2026-13" }, { period_month: "2026-1" }, { period_month: "" },
        { take: "101" }, { take: "0" }, { page: "0" },
        { type: "WAREHOUSE" }, { sortBy: "qty" }, { sortOrder: "up" }, { search: "x".repeat(101) },
    ]) {
        expect(QueryOutletStockSchema.safeParse(bad).success).toBe(false);
    }
});

test("detail query parses include_zero from URL strings and defaults to false", () => {
    expect(QueryOutletStockDetailSchema.parse({})).toEqual({ include_zero: false, page: 1, take: 25, sortBy: "code", sortOrder: "asc" });
    expect(QueryOutletStockDetailSchema.parse({ include_zero: "true" }).include_zero).toBe(true);
    expect(QueryOutletStockDetailSchema.parse({ include_zero: "false" }).include_zero).toBe(false);
    expect(QueryOutletStockDetailSchema.parse({ include_zero: true }).include_zero).toBe(true);
    expect(QueryOutletStockDetailSchema.safeParse({ include_zero: "yes" }).success).toBe(false);
    expect(QueryOutletStockDetailSchema.safeParse({ sortBy: "sku_count" }).success).toBe(false);
});

test("param requires a non-empty slug", () => {
    expect(ParamOutletStockSchema.parse({ slug: " toko-a " }).slug).toBe("toko-a");
    expect(ParamOutletStockSchema.safeParse({ slug: "  " }).success).toBe(false);
});

test("summary row accepts null last_updated_at and converts ISO strings to Date", () => {
    const row = { slug: "toko-a", code: "OUT-A", name: "Toko A", type: "RETAIL", sku_count: 0, total_qty: 0, good_qty: 0, reject_qty: 0, physical_qty: 0, available_qty: 0, last_updated_at: null };
    expect(ResponseOutletStockSchema.parse(row).last_updated_at).toBeNull();
    const parsed = ResponseOutletStockSchema.parse({ ...row, last_updated_at: "2026-10-12T03:00:00.000Z" });
    expect(parsed.last_updated_at).toBeInstanceOf(Date);
    expect(ResponseOutletStockSchema.safeParse({ ...row, sku_count: -1 }).success).toBe(false);
});

test("detail response keeps negative qty in items and validates period", () => {
    const valid = {
        outlet: { slug: "toko-a", code: "OUT-A", name: "Toko A", type: "RETAIL" },
        period_month: "2026-10",
        summary: { sku_count: 1, total_qty: 7, good_qty: 7, reject_qty: 0, physical_qty: 7, available_qty: 7, last_updated_at: "2026-10-12T03:00:00.000Z" },
        items: [{ fg_slug: "fg-1", fg_code: "FG-1", fg_name: "FG 1", category_name: null, size: 50, unit_name: "ml", qty: -3, good_qty: 0, reject_qty: 0, physical_qty: 0, available_qty: 0, updated_at: "2026-10-12T03:00:00.000Z" }],
        total: 1, page: 1, take: 25,
    };
    expect(ResponseOutletStockDetailSchema.parse(valid).items[0]?.qty).toBe(-3);
    expect(ResponseOutletStockDetailSchema.safeParse({ ...valid, period_month: "2026-1" }).success).toBe(false);
    expect(ResponseOutletStockDetailSchema.safeParse({ ...valid, take: 101 }).success).toBe(false);
});

test("summary row adds GOOD/REJECT, physical, and available balances next to total_qty", () => {
    const row = {
        slug: "toko-a", code: "OUT-A", name: "Toko A", type: "RETAIL", sku_count: 1, total_qty: 25,
        good_qty: 20, reject_qty: 5, physical_qty: 25, available_qty: 20, last_updated_at: null,
    };
    expect(ResponseOutletStockSchema.parse(row)).toMatchObject({ total_qty: 25, good_qty: 20, reject_qty: 5, available_qty: 20 });
    const { reject_qty: _reject, ...withoutReject } = row;
    expect(ResponseOutletStockSchema.safeParse(withoutReject).success).toBe(false);
    expect(ResponseOutletStockSchema.safeParse({ ...row, reject_qty: -1 }).success).toBe(false);
    expect("hold_qty" in ResponseOutletStockSchema.parse({ ...row, hold_qty: 1 })).toBe(false);
});

test("detail items and summary separate GOOD and REJECT; qty stays the physical total", () => {
    const item = {
        fg_slug: "fg-1", fg_code: "FG-1", fg_name: "FG 1", category_name: null, size: 50, unit_name: "ml",
        qty: 25, good_qty: 20, reject_qty: 5, physical_qty: 25, available_qty: 20, updated_at: "2026-10-12T03:00:00.000Z",
    };
    const detail = {
        outlet: { slug: "toko-a", code: "OUT-A", name: "Toko A", type: "RETAIL" },
        period_month: "2026-10",
        summary: { sku_count: 1, total_qty: 25, good_qty: 20, reject_qty: 5, physical_qty: 25, available_qty: 20, last_updated_at: null },
        items: [item],
        total: 1, page: 1, take: 25,
    };
    expect(ResponseOutletStockDetailSchema.parse(detail).items[0]).toMatchObject({ qty: 25, good_qty: 20, reject_qty: 5 });
    const { good_qty: _good, ...itemWithoutGood } = item;
    expect(ResponseOutletStockDetailSchema.safeParse({ ...detail, items: [itemWithoutGood] }).success).toBe(false);
    const { available_qty: _available, ...summaryWithoutAvailable } = detail.summary;
    expect(ResponseOutletStockDetailSchema.safeParse({ ...detail, summary: summaryWithoutAvailable }).success).toBe(false);
    expect(ResponseOutletStockDetailSchema.safeParse({ ...detail, items: [{ ...item, reject_qty: 1.5 }] }).success).toBe(false);
});

test("summary and detail balances above the command cap parse (aggregates have no 1,000,000,000 cap)", () => {
    const big = { total_qty: 1_200_000_000, good_qty: 1_200_000_000, reject_qty: 0, physical_qty: 1_200_000_000, available_qty: 1_200_000_000 };
    const row = { slug: "toko-a", code: "OUT-A", name: "Toko A", type: "RETAIL", sku_count: 2, ...big, last_updated_at: null };
    expect(ResponseOutletStockSchema.parse(row).physical_qty).toBe(1_200_000_000);
    expect(ResponseOutletStockSchema.safeParse({ ...row, good_qty: 0.5 }).success).toBe(false);
    const detail = {
        outlet: { slug: "toko-a", code: "OUT-A", name: "Toko A", type: "RETAIL" },
        period_month: "2026-10",
        summary: { sku_count: 2, ...big, last_updated_at: null },
        items: [],
        total: 2, page: 1, take: 25,
    };
    expect(ResponseOutletStockDetailSchema.parse(detail).summary.available_qty).toBe(1_200_000_000);
});

test("a negative GOOD balance from a stock document parses in summary and detail; REJECT stays nonnegative (BR19)", () => {
    const negative = { good_qty: -1, reject_qty: 0, physical_qty: -1, available_qty: -1 };
    const row = { slug: "toko-a", code: "OUT-A", name: "Toko A", type: "RETAIL", sku_count: 0, total_qty: -1, ...negative, last_updated_at: null };
    expect(ResponseOutletStockSchema.safeParse(row).success).toBe(true);
    const item = { fg_slug: "fg-1", fg_code: "FG-1", fg_name: "FG 1", category_name: null, size: 50, unit_name: "ml", qty: -1, ...negative, updated_at: "2026-11-02T03:00:00.000Z" };
    const detail = {
        outlet: { slug: "toko-a", code: "OUT-A", name: "Toko A", type: "RETAIL" }, period_month: "2026-11",
        summary: { sku_count: 0, total_qty: -1, ...negative, last_updated_at: null },
        items: [item], total: 1, page: 1, take: 25,
    };
    expect(ResponseOutletStockDetailSchema.safeParse(detail).success).toBe(true);
    expect(ResponseOutletStockDetailSchema.safeParse({ ...detail, items: [{ ...item, reject_qty: -1 }] }).success).toBe(false);
});
