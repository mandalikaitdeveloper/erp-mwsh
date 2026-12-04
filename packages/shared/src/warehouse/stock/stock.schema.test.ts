import { describe, expect, test } from "bun:test";
import {
  ParamWarehouseStockSchema,
  QueryWarehouseStockSchema,
  ResponseWarehouseStockSchema,
  WAREHOUSE_STOCK_ITEM_TYPE,
  WAREHOUSE_STOCK_SORT_KEYS,
} from "./stock.schema.ts";

describe("QueryWarehouseStockSchema", () => {
  test("applies defaults and leaves item_type and period_month to the service", () => {
    expect(QueryWarehouseStockSchema.parse({})).toEqual({
      include_zero: false,
      page: 1,
      take: 25,
      sortBy: "code",
      sortOrder: "asc",
    });
  });

  test("parses URL strings", () => {
    expect(
      QueryWarehouseStockSchema.parse({
        item_type: "RM",
        period_month: "2026-10",
        search: "  abc ",
        include_zero: "true",
        page: "2",
        take: "100",
        sortBy: "total_qty",
        sortOrder: "desc",
      }),
    ).toEqual({
      item_type: "RM",
      period_month: "2026-10",
      search: "abc",
      include_zero: true,
      page: 2,
      take: 100,
      sortBy: "total_qty",
      sortOrder: "desc",
    });
    expect(QueryWarehouseStockSchema.parse({ include_zero: "false" }).include_zero).toBe(false);
  });

  test("normalizes a blank search to undefined", () => {
    expect(QueryWarehouseStockSchema.parse({ search: "   " }).search).toBeUndefined();
  });

  test("takes the 7 sort keys of api.md", () => {
    expect([...WAREHOUSE_STOCK_SORT_KEYS]).toEqual(["code", "name", "good_qty", "hold_qty", "reject_qty", "total_qty", "updated_at"]);
    for (const sortBy of WAREHOUSE_STOCK_SORT_KEYS) {
      expect(QueryWarehouseStockSchema.safeParse({ sortBy }).success).toBe(true);
    }
  });

  test("accepts the limits: search 100, take 1 and 100, page 1", () => {
    for (const ok of [{ search: "x".repeat(100) }, { take: "1" }, { take: "100" }, { page: "1" }]) {
      expect(QueryWarehouseStockSchema.safeParse(ok).success).toBe(true);
    }
  });

  test("rejects values over the limits and values outside the whitelists", () => {
    for (const bad of [
      { search: "x".repeat(101) },
      { take: "0" },
      { take: "501" },
      { page: "0" },
      { page: "1.5" },
      { item_type: "FINISH_GOODS" },
      { item_type: "fg" },
      { period_month: "2026-13" },
      { period_month: "2026-1" },
      { period_month: "" },
      { include_zero: "yes" },
      { sortBy: "id; drop table" },
      { sortBy: "sku_count" },
      { sortOrder: "up" },
    ]) {
      expect(QueryWarehouseStockSchema.safeParse(bad).success).toBe(false);
    }
  });

  test("item_type values are FG and RM", () => {
    expect([...WAREHOUSE_STOCK_ITEM_TYPE]).toEqual(["FG", "RM"]);
  });
});

describe("ParamWarehouseStockSchema", () => {
  test("requires a non-empty slug and trims it", () => {
    expect(ParamWarehouseStockSchema.parse({ slug: " gfg-sby " }).slug).toBe("gfg-sby");
    expect(ParamWarehouseStockSchema.safeParse({ slug: "  " }).success).toBe(false);
    expect(ParamWarehouseStockSchema.safeParse({}).success).toBe(false);
  });
});

describe("ResponseWarehouseStockSchema", () => {
  const row = {
    code: "RM-001",
    name: "Alkohol",
    good_qty: 10.5,
    hold_qty: 2,
    reject_qty: 0,
    total_qty: 12.5,
    updated_at: "2026-10-12T03:00:00.000Z",
  };
  const valid = {
    warehouse: { slug: "grm-prd", name: "Gudang RM", type: ["RAW_MATERIAL"] },
    item_type: "RM",
    period_month: "2026-10",
    totals: { total_good: 10.5, total_hold: 2, total_reject: 0 },
    items: [row],
    total: 1,
    page: 1,
    take: 25,
  };

  test("parses an RM response and converts ISO strings to Date", () => {
    const parsed = ResponseWarehouseStockSchema.parse(valid);
    expect(parsed.items[0]?.updated_at).toBeInstanceOf(Date);
    expect(parsed.items[0]?.hold_qty).toBe(2);
    expect(parsed.warehouse.slug).toBe("grm-prd");
  });

  test("an FG response has null hold_qty and null total_hold", () => {
    const fg = {
      ...valid,
      item_type: "FG",
      warehouse: { ...valid.warehouse, type: ["FINISH_GOODS"] },
      totals: { total_good: 7, total_hold: null, total_reject: 1 },
      items: [{ ...row, code: "FG-1", good_qty: 7, hold_qty: null, reject_qty: 1, total_qty: 8 }],
    };
    const parsed = ResponseWarehouseStockSchema.parse(fg);
    expect(parsed.items[0]?.hold_qty).toBeNull();
    expect(parsed.totals.total_hold).toBeNull();
  });

  test("rejects a bad item_type, a bad period, take over 500, and a missing field", () => {
    expect(ResponseWarehouseStockSchema.safeParse({ ...valid, item_type: "XX" }).success).toBe(false);
    expect(ResponseWarehouseStockSchema.safeParse({ ...valid, period_month: "2026-1" }).success).toBe(false);
    expect(ResponseWarehouseStockSchema.safeParse({ ...valid, take: 501 }).success).toBe(false);
    expect(ResponseWarehouseStockSchema.safeParse({ ...valid, total: -1 }).success).toBe(false);
    const { totals: _totals, ...withoutTotals } = valid;
    expect(ResponseWarehouseStockSchema.safeParse(withoutTotals).success).toBe(false);
    const { code: _code, ...rowWithoutCode } = row;
    expect(ResponseWarehouseStockSchema.safeParse({ ...valid, items: [rowWithoutCode] }).success).toBe(false);
  });
});
