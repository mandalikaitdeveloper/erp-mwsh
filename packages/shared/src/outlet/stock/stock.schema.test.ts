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
    const row = { slug: "toko-a", code: "OUT-A", name: "Toko A", type: "RETAIL", sku_count: 0, total_qty: 0, last_updated_at: null };
    expect(ResponseOutletStockSchema.parse(row).last_updated_at).toBeNull();
    const parsed = ResponseOutletStockSchema.parse({ ...row, last_updated_at: "2026-10-12T03:00:00.000Z" });
    expect(parsed.last_updated_at).toBeInstanceOf(Date);
    expect(ResponseOutletStockSchema.safeParse({ ...row, sku_count: -1 }).success).toBe(false);
});

test("detail response keeps negative qty in items and validates period", () => {
    const valid = {
        outlet: { slug: "toko-a", code: "OUT-A", name: "Toko A", type: "RETAIL" },
        period_month: "2026-10",
        summary: { sku_count: 1, total_qty: 7, last_updated_at: "2026-10-12T03:00:00.000Z" },
        items: [{ fg_slug: "fg-1", fg_code: "FG-1", fg_name: "FG 1", category_name: null, size: 50, unit_name: "ml", qty: -3, updated_at: "2026-10-12T03:00:00.000Z" }],
        total: 1, page: 1, take: 25,
    };
    expect(ResponseOutletStockDetailSchema.parse(valid).items[0]?.qty).toBe(-3);
    expect(ResponseOutletStockDetailSchema.safeParse({ ...valid, period_month: "2026-1" }).success).toBe(false);
    expect(ResponseOutletStockDetailSchema.safeParse({ ...valid, take: 101 }).success).toBe(false);
});
