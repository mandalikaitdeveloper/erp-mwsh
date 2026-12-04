import { describe, expect, test } from "bun:test";
import {
  ITEM_STOCK_TAB_SORT_KEYS,
  ParamItemStockTabSchema,
  QueryItemStockTabSchema,
  ResponseItemStockTabSchema,
} from "./tab.schema.ts";

const ITEM_ID = "5f4d1c2e-7a40-4d0b-8f6c-2b1f1b0a9c3d";

describe("QueryItemStockTabSchema (Detail Gudang tab, BR20)", () => {
  test("applies the defaults and leaves item_type to the service", () => {
    expect(QueryItemStockTabSchema.parse({})).toEqual({ include_zero: false, page: 1, take: 25, sortBy: "group", sortOrder: "asc" });
  });

  // api.md → Request rules: a query ignores an unknown key, so an old link with period_month still loads.
  test("BR1: the query has no period_month key, and an old link with one still parses", () => {
    expect("period_month" in QueryItemStockTabSchema.shape).toBe(false);
    expect("period_month" in QueryItemStockTabSchema.parse({ period_month: "2026-11" })).toBe(false);
  });

  test("parses URL strings; both item types show when item_type is omitted", () => {
    expect(QueryItemStockTabSchema.parse({
      item_type: "RM", search: "  abc ", include_zero: "true", page: "2", take: "100", sortBy: "total_qty", sortOrder: "desc",
    })).toEqual({
      item_type: "RM", search: "abc", include_zero: true, page: 2, take: 100, sortBy: "total_qty", sortOrder: "desc",
    });
    expect(QueryItemStockTabSchema.parse({ include_zero: "false" }).include_zero).toBe(false);
    expect(QueryItemStockTabSchema.parse({}).item_type).toBeUndefined();
  });

  test("takes the sort keys of the tab and no other (D05)", () => {
    expect([...ITEM_STOCK_TAB_SORT_KEYS]).toEqual(["group", "sku", "name", "good_qty", "hold_qty", "reject_qty", "total_qty", "updated_at"]);
    for (const sortBy of ITEM_STOCK_TAB_SORT_KEYS) expect(QueryItemStockTabSchema.safeParse({ sortBy }).success).toBe(true);
    expect(QueryItemStockTabSchema.safeParse({ sortBy: "code" }).success).toBe(false);
  });

  test("refuses a bad item type, take, and a window above 10,000 rows", () => {
    for (const bad of [{ item_type: "fg" }, { item_type: "XX" }, { take: "501" }, { take: "0" }, { page: "0" }, { page: "101", take: "100" }, { search: "x".repeat(101) }]) {
      expect(QueryItemStockTabSchema.safeParse(bad).success).toBe(false);
    }
  });

  test("ADR 0026: take 1 to 500 is accepted, 501 is refused, and the default is 25", () => {
    expect(QueryItemStockTabSchema.parse({ take: "500" }).take).toBe(500);
    expect(QueryItemStockTabSchema.parse({ take: 250 }).take).toBe(250);
    expect(QueryItemStockTabSchema.parse({}).take).toBe(25);
    expect(QueryItemStockTabSchema.safeParse({ take: "501" }).success).toBe(false);
    expect(QueryItemStockTabSchema.safeParse({ page: "20", take: "500" }).success).toBe(true);
    expect(QueryItemStockTabSchema.safeParse({ page: "21", take: "500" }).success).toBe(false);
  });
});

describe("ParamItemStockTabSchema", () => {
  test("needs a non-empty slug", () => {
    expect(ParamItemStockTabSchema.parse({ slug: " gfg-sby " })).toEqual({ slug: "gfg-sby" });
    expect(ParamItemStockTabSchema.safeParse({ slug: "  " }).success).toBe(false);
  });
});

describe("ResponseItemStockTabSchema", () => {
  const row = (over: Record<string, unknown> = {}) => ({
    item_id: ITEM_ID, sku: "GOR-30", name: "Gordon 30", item_type: "FG",
    good_qty: 10, hold_qty: 0, reject_qty: 2, total_qty: 12, updated_at: "2026-11-30T03:00:00.000Z", ...over,
  });
  const page = (items: unknown[]) => ({
    items,
    warehouse: { slug: "gfg-sby", name: "Gudang FG Surabaya" },
    totals: { total_good: 10, total_hold: 0, total_reject: 2 },
    total: items.length, page: 1, take: 25,
  });

  test("the response has no period_month", () => {
    expect("period_month" in ResponseItemStockTabSchema.shape).toBe(false);
  });

  test("holds items of both types with their item_type (AC36)", () => {
    expect(ResponseItemStockTabSchema.safeParse(page([row(), row({ item_id: "a", item_type: "RM", good_qty: 2.5, total_qty: 4.5, hold_qty: 0 })])).success).toBe(true);
  });

  // L212: the three GOOD fields are optional in the lock, so the tab accepts a row written before S7c1.
  test("BR55: a row holds Dipesan, Tersedia, and Kurang of GOOD as optional fields", () => {
    const reserved = { good_reserved_qty: 4, good_available_qty: 6, good_shortage_qty: 0 };
    const parsed = ResponseItemStockTabSchema.parse(page([row(reserved)]));
    expect(parsed.items[0]).toMatchObject(reserved);
    expect(ResponseItemStockTabSchema.parse(page([row()])).items[0]?.good_reserved_qty).toBeUndefined();
    expect(ResponseItemStockTabSchema.safeParse(page([row({ item_type: "RM", good_qty: 2.5, good_reserved_qty: 1.25, good_available_qty: 1.25, good_shortage_qty: 0 })])).success).toBe(true);
    for (const key of ["good_reserved_qty", "good_available_qty", "good_shortage_qty"]) {
      expect(ResponseItemStockTabSchema.safeParse(page([row({ [key]: -1 })])).success).toBe(false);
    }
  });

  test("refuses an item_type outside FG and RM and a missing item_id", () => {
    expect(ResponseItemStockTabSchema.safeParse(page([row({ item_type: "OTHER" })])).success).toBe(false);
    const { item_id: _omitted, ...withoutId } = row();
    expect(ResponseItemStockTabSchema.safeParse(page([withoutId])).success).toBe(false);
  });

  test("an empty page is valid and the take stays within 1 to 500 (ADR 0026)", () => {
    expect(ResponseItemStockTabSchema.safeParse(page([])).success).toBe(true);
    expect(ResponseItemStockTabSchema.safeParse({ ...page([]), take: 500 }).success).toBe(true);
    expect(ResponseItemStockTabSchema.safeParse({ ...page([]), take: 501 }).success).toBe(false);
    expect(ResponseItemStockTabSchema.safeParse({ ...page([]), take: 0 }).success).toBe(false);
  });

  test("a row never carries an old stock field (BR21)", () => {
    const text = Object.keys(ResponseItemStockTabSchema.shape).join(",");
    for (const old of ["code", "fg_id", "rm_id"]) expect(text).not.toContain(old);
  });
});
