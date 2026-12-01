import { describe, expect, test } from "bun:test";
import {
  ITEM_STOCK_REPORT_COLUMN_KEYS,
  ITEM_STOCK_SORT_KEYS,
  ITEM_STOCK_SUMMARY_REPORT_COLUMN_KEYS,
  ITEM_STOCK_SUMMARY_SORT_KEYS,
  QueryItemStockSchema,
  QueryItemStockSummarySchema,
  RequestAdjustItemStockFgSchema,
  RequestAdjustItemStockRmSchema,
  RequestItemStockReportSchema,
  RequestItemStockSummaryReportSchema,
  ResponseAdjustItemStockSchema,
  ResponseItemStockLocationsSchema,
  ResponseItemStockReportSchema,
  ResponseItemStockSchema,
  ResponseItemStockSummarySchema,
} from "./stock.schema.ts";

const KEY = "0b0e7c63-5b57-4f6c-9f8e-3a7a0a1f2b11";
const ITEM_ID = "5f4d1c2e-7a40-4d0b-8f6c-2b1f1b0a9c3d";

const adjust = (over: Record<string, unknown> = {}) => ({
  item_id: ITEM_ID,
  location_slug: "gfg-sby",
  period_month: "2026-11",
  mode: "IN",
  qty: 5,
  reason: "Adjust",
  idempotency_key: KEY,
  ...over,
});

describe("QueryItemStockSchema (Daftar)", () => {
  test("applies the defaults and leaves period_month to the service", () => {
    expect(QueryItemStockSchema.parse({})).toEqual({ page: 1, take: 25, sortBy: "sku", sortOrder: "asc" });
  });

  test("parses URL strings and trims the search", () => {
    expect(QueryItemStockSchema.parse({
      search: "  gor ", period_month: "2026-11", location_slug: "gfg-sby", stock_condition: "REJECT",
      page: "2", take: "100", sortBy: "total_qty", sortOrder: "desc",
    })).toEqual({
      search: "gor", period_month: "2026-11", location_slug: "gfg-sby", stock_condition: "REJECT",
      page: 2, take: 100, sortBy: "total_qty", sortOrder: "desc",
    });
  });

  test("takes the three sort keys of api.md and no other (D05)", () => {
    expect([...ITEM_STOCK_SORT_KEYS]).toEqual(["sku", "name", "total_qty"]);
    for (const sortBy of ITEM_STOCK_SORT_KEYS) expect(QueryItemStockSchema.safeParse({ sortBy }).success).toBe(true);
    expect(QueryItemStockSchema.safeParse({ sortBy: "updated_at" }).success).toBe(false);
    expect(QueryItemStockSchema.safeParse({ sortBy: "sku; DROP TABLE items" }).success).toBe(false);
  });

  test("refuses a bad month, condition, take, search length, and a window above 10,000 rows", () => {
    for (const bad of [
      { period_month: "2026-13" }, { period_month: "2026-1" }, { stock_condition: "BAD" }, { take: "101" }, { take: "0" },
      { page: "0" }, { search: "x".repeat(101) }, { page: "101", take: "100" },
    ]) {
      expect(QueryItemStockSchema.safeParse(bad).success).toBe(false);
    }
    expect(QueryItemStockSchema.safeParse({ page: "100", take: "100" }).success).toBe(true);
  });

  test("a blank search becomes undefined", () => {
    expect(QueryItemStockSchema.parse({ search: "   " }).search).toBeUndefined();
  });
});

describe("QueryItemStockSummarySchema (Ringkasan)", () => {
  test("applies the defaults", () => {
    expect(QueryItemStockSummarySchema.parse({})).toEqual({ page: 1, take: 25, sortBy: "sku", sortOrder: "asc" });
    expect([...ITEM_STOCK_SUMMARY_SORT_KEYS]).toEqual(["sku", "name"]);
  });

  test("accepts a range of 1 to 12 months", () => {
    expect(QueryItemStockSummarySchema.safeParse({ period_month: "2026-11", period_month_to: "2026-11" }).success).toBe(true);
    expect(QueryItemStockSummarySchema.safeParse({ period_month: "2026-01", period_month_to: "2026-12" }).success).toBe(true);
    expect(QueryItemStockSummarySchema.safeParse({ period_month: "2025-12", period_month_to: "2026-11" }).success).toBe(true);
  });

  test("refuses a range above 12 months and an end before the start", () => {
    expect(QueryItemStockSummarySchema.safeParse({ period_month: "2025-11", period_month_to: "2026-11" }).success).toBe(false);
    expect(QueryItemStockSummarySchema.safeParse({ period_month: "2026-11", period_month_to: "2026-10" }).success).toBe(false);
  });
});

// AC3, AC27: an RM quantity of 2.50 passes and an FG quantity of 2.5 fails.
describe("RequestAdjustItemStockFgSchema and RequestAdjustItemStockRmSchema (BR3, BR14)", () => {
  test("AC3: RM accepts 2.50 and FG refuses 2.5", () => {
    expect(RequestAdjustItemStockRmSchema.safeParse(adjust({ qty: 2.5 })).success).toBe(true);
    expect(RequestAdjustItemStockFgSchema.safeParse(adjust({ qty: 2.5 })).success).toBe(false);
  });

  test("FG accepts a whole quantity; RM accepts a whole quantity and two decimals", () => {
    expect(RequestAdjustItemStockFgSchema.safeParse(adjust({ qty: 12 })).success).toBe(true);
    expect(RequestAdjustItemStockRmSchema.safeParse(adjust({ qty: 12 })).success).toBe(true);
    expect(RequestAdjustItemStockRmSchema.safeParse(adjust({ qty: 0.01 })).success).toBe(true);
  });

  test("AB3: a quantity of 0, a negative one, NaN, and Infinity are refused for both types", () => {
    for (const qty of [0, -1, -0.5, Number.NaN, Number.POSITIVE_INFINITY, "5", null]) {
      expect(RequestAdjustItemStockFgSchema.safeParse(adjust({ qty })).success).toBe(false);
      expect(RequestAdjustItemStockRmSchema.safeParse(adjust({ qty })).success).toBe(false);
    }
  });

  test("AB3: three decimals on an RM are refused", () => {
    for (const qty of [1.005, 0.001, 2.555]) {
      expect(RequestAdjustItemStockRmSchema.safeParse(adjust({ qty })).success).toBe(false);
    }
  });

  test("AB3: a huge number is refused for FG and RM", () => {
    expect(RequestAdjustItemStockFgSchema.safeParse(adjust({ qty: 1_000_000_001 })).success).toBe(false);
    expect(RequestAdjustItemStockFgSchema.safeParse(adjust({ qty: 1_000_000_000 })).success).toBe(true);
    expect(RequestAdjustItemStockRmSchema.safeParse(adjust({ qty: 1_000_000_000_000 })).success).toBe(false);
    expect(RequestAdjustItemStockRmSchema.safeParse(adjust({ qty: 1_000_000_000 })).success).toBe(true);
  });

  test("AB8: a body with stock_condition is refused as an unknown field, even with HOLD", () => {
    for (const schema of [RequestAdjustItemStockFgSchema, RequestAdjustItemStockRmSchema]) {
      for (const stock_condition of ["HOLD", "GOOD", "REJECT"]) {
        const result = schema.safeParse(adjust({ stock_condition }));
        expect(result.success).toBe(false);
        if (!result.success) expect(result.error.issues.some((issue) => issue.code === "unrecognized_keys")).toBe(true);
      }
    }
  });

  test("an unknown field and a missing required field are refused", () => {
    expect(RequestAdjustItemStockRmSchema.safeParse(adjust({ actor: "x@test.local" })).success).toBe(false);
    for (const field of ["item_id", "location_slug", "period_month", "mode", "qty", "reason", "idempotency_key"]) {
      const body: Record<string, unknown> = adjust();
      delete body[field];
      expect(RequestAdjustItemStockFgSchema.safeParse(body).success).toBe(false);
    }
  });

  test("mode is IN or OUT", () => {
    expect(RequestAdjustItemStockFgSchema.safeParse(adjust({ mode: "OUT" })).success).toBe(true);
    for (const mode of ["CORRECTION", "in", "", null]) {
      expect(RequestAdjustItemStockFgSchema.safeParse(adjust({ mode })).success).toBe(false);
    }
  });

  test("reason is trimmed and has 1 to 500 characters (S10)", () => {
    expect(RequestAdjustItemStockRmSchema.parse(adjust({ reason: "  Adjust  " })).reason).toBe("Adjust");
    expect(RequestAdjustItemStockRmSchema.safeParse(adjust({ reason: "x".repeat(500) })).success).toBe(true);
    expect(RequestAdjustItemStockRmSchema.safeParse(adjust({ reason: "x".repeat(501) })).success).toBe(false);
    expect(RequestAdjustItemStockRmSchema.safeParse(adjust({ reason: "   " })).success).toBe(false);
    expect(RequestAdjustItemStockRmSchema.safeParse(adjust({ reason: "" })).success).toBe(false);
  });

  test("idempotency_key must be a UUID (S11), period_month must be YYYY-MM", () => {
    expect(RequestAdjustItemStockFgSchema.safeParse(adjust({ idempotency_key: "not-a-uuid" })).success).toBe(false);
    expect(RequestAdjustItemStockFgSchema.safeParse(adjust({ period_month: "2026-11-01" })).success).toBe(false);
    expect(RequestAdjustItemStockFgSchema.safeParse(adjust({ location_slug: "" })).success).toBe(false);
    expect(RequestAdjustItemStockFgSchema.safeParse(adjust({ item_id: "" })).success).toBe(false);
  });
});

describe("report requests (BR36, AB13)", () => {
  test("accepts an empty body, a query, and a unique column list", () => {
    expect(RequestItemStockReportSchema.safeParse({}).success).toBe(true);
    expect(RequestItemStockReportSchema.safeParse({
      query: { search: "gor", period_month: "2026-11", location_slug: "gfg-sby", stock_condition: "GOOD", sortBy: "name", sortOrder: "desc" },
      columns: ["sku", "name", "total_qty"],
    }).success).toBe(true);
  });

  test("AB13: selected_ids and scope are refused as unknown fields", () => {
    for (const schema of [RequestItemStockReportSchema, RequestItemStockSummaryReportSchema]) {
      expect(schema.safeParse({ selected_ids: [ITEM_ID] }).success).toBe(false);
      expect(schema.safeParse({ scope: "ALL" }).success).toBe(false);
      expect(schema.safeParse({ scope: "SELECTED", selected_ids: [ITEM_ID] }).success).toBe(false);
    }
  });

  test("AB13: an unknown column and a duplicate column are refused", () => {
    expect(RequestItemStockReportSchema.safeParse({ columns: ["sku", "fg_id"] }).success).toBe(false);
    expect(RequestItemStockReportSchema.safeParse({ columns: ["sku", "sku"] }).success).toBe(false);
    expect(RequestItemStockReportSchema.safeParse({ columns: [] }).success).toBe(false);
    expect(RequestItemStockSummaryReportSchema.safeParse({ columns: ["sku", "location_gfg-sby"] }).success).toBe(false);
  });

  test("a Warehouse column of Daftar and a month column of Ringkasan are accepted", () => {
    expect(RequestItemStockReportSchema.safeParse({ columns: ["sku", "location_gfg-sby", "total_qty"] }).success).toBe(true);
    expect(RequestItemStockSummaryReportSchema.safeParse({ columns: ["sku", "period_2026-11_total", "period_2026-11_reject"] }).success).toBe(true);
    expect(RequestItemStockSummaryReportSchema.safeParse({ columns: ["period_2026-13_total"] }).success).toBe(false);
    expect(RequestItemStockSummaryReportSchema.safeParse({ columns: ["period_2026-11_bogus"] }).success).toBe(false);
  });

  test("the query refuses paging fields and unknown filters", () => {
    for (const query of [{ page: 1 }, { take: 25 }, { visibleColumns: ["sku"] }, { item_id: ITEM_ID }, { sortBy: "updated_at" }]) {
      expect(RequestItemStockReportSchema.safeParse({ query }).success).toBe(false);
    }
  });

  test("the Ringkasan query keeps the month range rules", () => {
    expect(RequestItemStockSummaryReportSchema.safeParse({ query: { period_month: "2026-01", period_month_to: "2026-12" } }).success).toBe(true);
    expect(RequestItemStockSummaryReportSchema.safeParse({ query: { period_month: "2025-11", period_month_to: "2026-11" } }).success).toBe(false);
    expect(RequestItemStockSummaryReportSchema.safeParse({ query: { period_month: "2026-11", period_month_to: "2026-10" } }).success).toBe(false);
  });

  test("the fixed column keys match api.md", () => {
    expect([...ITEM_STOCK_REPORT_COLUMN_KEYS]).toEqual(["sku", "name", "good_qty", "hold_qty", "reject_qty", "total_qty"]);
    expect([...ITEM_STOCK_SUMMARY_REPORT_COLUMN_KEYS]).toEqual(["sku", "name"]);
  });

  test("the response is the table report: total equals the row count", () => {
    const columns = [{ key: "sku", label: "SKU" }, { key: "total_qty", label: "Total" }];
    expect(ResponseItemStockReportSchema.safeParse({ title: "Stok FG Item", columns, rows: [{ sku: "A", total_qty: 1 }], total: 1 }).success).toBe(true);
    expect(ResponseItemStockReportSchema.safeParse({ title: "Stok FG Item", columns, rows: [{ sku: "A", total_qty: 1 }], total: 2 }).success).toBe(false);
  });
});

describe("response schemas", () => {
  test("Daftar response", () => {
    const parsed = ResponseItemStockSchema.safeParse({
      items: [{
        item_id: ITEM_ID, sku: "GOR-30", name: "Gordon 30",
        balances: [{ location_slug: "gfg-sby", good_qty: 10, hold_qty: 0, reject_qty: 2, total_qty: 12 }],
        good_qty: 10, hold_qty: 0, reject_qty: 2, total_qty: 12, last_balance: null,
      }],
      locations: [{ slug: "gfg-sby", name: "Gudang FG Surabaya" }],
      period_month: "2026-11", total: 1, page: 1, take: 25,
    });
    expect(parsed.success).toBe(true);
  });

  test("Daftar response with the last balance of an earlier month (BR8)", () => {
    const parsed = ResponseItemStockSchema.safeParse({
      items: [{
        item_id: ITEM_ID, sku: "A", name: "A", balances: [], good_qty: 0, hold_qty: 0, reject_qty: 0, total_qty: 0,
        last_balance: { period_month: "2026-10", total_qty: 4 },
      }],
      locations: [], period_month: "2026-11", total: 1, page: 1, take: 25,
    });
    expect(parsed.success).toBe(true);
  });

  test("Daftar response refuses a negative page and a take above 100", () => {
    const base = { items: [], locations: [], period_month: "2026-11", total: 0 };
    expect(ResponseItemStockSchema.safeParse({ ...base, page: 0, take: 25 }).success).toBe(false);
    expect(ResponseItemStockSchema.safeParse({ ...base, page: 1, take: 101 }).success).toBe(false);
  });

  test("Ringkasan response", () => {
    const parsed = ResponseItemStockSummarySchema.safeParse({
      items: [{
        item_id: ITEM_ID, sku: "GOR-30", name: "Gordon 30",
        months: [{ period_month: "2026-11", total_qty: 12, available_qty: 10, good_qty: 10, hold_qty: 0, reject_qty: 2 }],
      }],
      period_month: "2026-11", period_month_to: "2026-11", total: 1, page: 1, take: 25,
    });
    expect(parsed.success).toBe(true);
  });

  test("locations response", () => {
    expect(ResponseItemStockLocationsSchema.safeParse({ locations: [{ slug: "gfg-sby", name: "Gudang FG Surabaya" }] }).success).toBe(true);
    expect(ResponseItemStockLocationsSchema.safeParse({ locations: [{ slug: "gfg-sby" }] }).success).toBe(false);
  });

  test("adjust response carries the movement and replayed", () => {
    const movement = { id: 7, item_id: ITEM_ID, location_slug: "gfg-sby", period_month: "2026-11", movement_type: "IN", qty: 5, qty_before: 10, qty_after: 15 };
    expect(ResponseAdjustItemStockSchema.safeParse({ movement, replayed: false }).success).toBe(true);
    expect(ResponseAdjustItemStockSchema.safeParse({ movement: { ...movement, movement_type: "CORRECTION" }, replayed: false }).success).toBe(false);
    expect(ResponseAdjustItemStockSchema.safeParse({ movement }).success).toBe(false);
  });

  test("no response names an old stock field (BR21)", () => {
    const text = JSON.stringify([
      ResponseItemStockSchema.shape, ResponseItemStockSummarySchema.shape, ResponseAdjustItemStockSchema.shape,
    ], (_key, value) => (typeof value === "function" ? undefined : value));
    for (const old of ["fg_id", "rm_id", "location_id", "entity_id"]) expect(text).not.toContain(old);
  });
});
