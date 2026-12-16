import { describe, expect, test } from "bun:test";
import { addPeriodMonths, currentPeriodMonth } from "../../../lib/period-month.ts";
import {
  ITEM_STOCK_LOCATION_PURPOSES,
  ITEM_STOCK_REPORT_COLUMN_KEYS,
  ITEM_STOCK_SORT_KEYS,
  ITEM_STOCK_SUMMARY_MAX_MONTHS,
  ITEM_STOCK_SUMMARY_REPORT_COLUMN_KEYS,
  ITEM_STOCK_SUMMARY_SORT_KEYS,
  ParamItemStockCardSchema,
  QueryItemStockCardSchema,
  QueryItemStockLocationsSchema,
  QueryItemStockSchema,
  QueryItemStockSummarySchema,
  RequestAdjustItemStockFgSchema,
  RequestAdjustItemStockRmSchema,
  RequestItemStockReportSchema,
  RequestItemStockSummaryReportSchema,
  ResponseAdjustItemStockSchema,
  ResponseItemStockCardSchema,
  ResponseItemStockLocationsSchema,
  ResponseItemStockReportSchema,
  ResponseItemStockSchema,
  ResponseItemStockSummarySchema,
} from "./stock.schema.ts";

const KEY = "0b0e7c63-5b57-4f6c-9f8e-3a7a0a1f2b11";
const ITEM_ID = "5f4d1c2e-7a40-4d0b-8f6c-2b1f1b0a9c3d";

// The range rules depend on the current Asia/Jakarta month, so the months of these tests are relative to it.
const NOW = currentPeriodMonth();
const monthsAgo = (months: number): string => addPeriodMonths(NOW, -months);
const nextMonth = addPeriodMonths(NOW, 1);

const adjust = (over: Record<string, unknown> = {}) => ({
  item_id: ITEM_ID,
  location_slug: "gfg-sby",
  mode: "IN",
  qty: 5,
  reason: "Adjust",
  idempotency_key: KEY,
  ...over,
});

describe("QueryItemStockSchema (Daftar)", () => {
  test("applies the defaults", () => {
    expect(QueryItemStockSchema.parse({})).toEqual({ page: 1, take: 25, sortBy: "group", sortOrder: "asc" });
  });

  // api.md → Request rules: a query ignores an unknown key, so an old link with period_month still loads.
  test("BR1: the query has no period_month key, and an old link with one still parses", () => {
    expect("period_month" in QueryItemStockSchema.shape).toBe(false);
    const parsed = QueryItemStockSchema.parse({ period_month: "2026-11" });
    expect("period_month" in parsed).toBe(false);
  });

  test("parses URL strings and trims the search", () => {
    expect(QueryItemStockSchema.parse({
      search: "  gor ", location_slug: "gfg-sby", stock_condition: "REJECT",
      page: "2", take: "100", sortBy: "total_qty", sortOrder: "desc",
    })).toEqual({
      search: "gor", location_slug: "gfg-sby", stock_condition: "REJECT",
      page: 2, take: 100, sortBy: "total_qty", sortOrder: "desc",
    });
  });

  test("takes the four sort keys of api.md and no other (D05); group is the default (decision k)", () => {
    expect([...ITEM_STOCK_SORT_KEYS]).toEqual(["group", "sku", "name", "total_qty"]);
    for (const sortBy of ITEM_STOCK_SORT_KEYS) expect(QueryItemStockSchema.safeParse({ sortBy }).success).toBe(true);
    expect(QueryItemStockSchema.safeParse({ sortBy: "updated_at" }).success).toBe(false);
    expect(QueryItemStockSchema.safeParse({ sortBy: "sku; DROP TABLE items" }).success).toBe(false);
  });

  test("refuses a bad condition, take, search length, and a window above 10,000 rows", () => {
    for (const bad of [
      { stock_condition: "BAD" }, { take: "501" }, { take: "0" },
      { page: "0" }, { search: "x".repeat(101) }, { page: "101", take: "100" },
    ]) {
      expect(QueryItemStockSchema.safeParse(bad).success).toBe(false);
    }
    expect(QueryItemStockSchema.safeParse({ page: "100", take: "100" }).success).toBe(true);
  });

  test("ADR 0026: take 1 to 500 is accepted, 501 is refused, and the default is 25", () => {
    expect(QueryItemStockSchema.parse({ take: "500" }).take).toBe(500);
    expect(QueryItemStockSchema.parse({ take: 250 }).take).toBe(250);
    expect(QueryItemStockSchema.parse({}).take).toBe(25);
    expect(QueryItemStockSchema.safeParse({ take: "501" }).success).toBe(false);
    expect(QueryItemStockSchema.safeParse({ page: "20", take: "500" }).success).toBe(true);
    expect(QueryItemStockSchema.safeParse({ page: "21", take: "500" }).success).toBe(false);
  });

  test("a blank search becomes undefined", () => {
    expect(QueryItemStockSchema.parse({ search: "   " }).search).toBeUndefined();
  });
});

describe("QueryItemStockSummarySchema (Ringkasan)", () => {
  test("BR7: both months default to the current Asia/Jakarta month", () => {
    expect(QueryItemStockSummarySchema.parse({})).toEqual({
      period_month: NOW, period_month_to: NOW, page: 1, take: 25, sortBy: "group", sortOrder: "asc",
    });
    expect([...ITEM_STOCK_SUMMARY_SORT_KEYS]).toEqual(["group", "sku", "name"]);
  });

  test("a start month alone ends at the current month", () => {
    expect(QueryItemStockSummarySchema.parse({ period_month: monthsAgo(2) }).period_month_to).toBe(NOW);
  });

  test("accepts a range of 1 to 12 months", () => {
    expect(ITEM_STOCK_SUMMARY_MAX_MONTHS).toBe(12);
    expect(QueryItemStockSummarySchema.safeParse({ period_month: NOW, period_month_to: NOW }).success).toBe(true);
    expect(QueryItemStockSummarySchema.safeParse({ period_month: monthsAgo(11), period_month_to: NOW }).success).toBe(true);
    expect(QueryItemStockSummarySchema.safeParse({ period_month: monthsAgo(12), period_month_to: monthsAgo(1) }).success).toBe(true);
  });

  test("refuses a range above 12 months and an end before the start", () => {
    expect(QueryItemStockSummarySchema.safeParse({ period_month: monthsAgo(12), period_month_to: NOW }).success).toBe(false);
    expect(QueryItemStockSummarySchema.safeParse({ period_month: monthsAgo(1), period_month_to: monthsAgo(2) }).success).toBe(false);
  });

  test("a month after the current month is refused with the api.md message", () => {
    for (const query of [{ period_month: nextMonth }, { period_month: NOW, period_month_to: nextMonth }]) {
      const result = QueryItemStockSummarySchema.safeParse(query);
      expect(result.success).toBe(false);
      if (!result.success) expect(result.error.issues.map((issue) => issue.message)).toContain("Bulan tidak boleh melewati bulan ini");
    }
  });

  test("refuses a bad month format", () => {
    for (const bad of [{ period_month: "2026-13" }, { period_month: "2026-1" }, { period_month_to: "2026-11-01" }]) {
      expect(QueryItemStockSummarySchema.safeParse(bad).success).toBe(false);
    }
  });

  test("refuses a window above 10,000 rows", () => {
    expect(QueryItemStockSummarySchema.safeParse({ page: "101", take: "100" }).success).toBe(false);
  });

  test("ADR 0026: take 1 to 500 is accepted, 501 is refused, and the default is 25", () => {
    expect(QueryItemStockSummarySchema.parse({ take: "500" }).take).toBe(500);
    expect(QueryItemStockSummarySchema.parse({}).take).toBe(25);
    expect(QueryItemStockSummarySchema.safeParse({ take: "501" }).success).toBe(false);
    expect(QueryItemStockSummarySchema.safeParse({ take: "0" }).success).toBe(false);
    expect(QueryItemStockSummarySchema.safeParse({ page: "21", take: "500" }).success).toBe(false);
  });
});

// AC21, BR16, BR17: the Kartu Stok of one item, in the list window of ADR 0013.
describe("QueryItemStockCardSchema (Kartu Stok)", () => {
  test("applies the defaults: GOOD, the current month, page 1, take 25", () => {
    expect(QueryItemStockCardSchema.parse({})).toEqual({
      stock_condition: "GOOD", period_month: NOW, period_month_to: NOW, page: 1, take: 25,
    });
  });

  test("parses URL strings", () => {
    expect(QueryItemStockCardSchema.parse({
      location_slug: "gfg-sby", stock_condition: "HOLD", period_month: monthsAgo(1), period_month_to: NOW, page: "2", take: "100",
    })).toEqual({
      location_slug: "gfg-sby", stock_condition: "HOLD", period_month: monthsAgo(1), period_month_to: NOW, page: 2, take: 100,
    });
  });

  test("AC21: a range of 13 months is refused; 12 months passes", () => {
    expect(QueryItemStockCardSchema.safeParse({ period_month: monthsAgo(12), period_month_to: NOW }).success).toBe(false);
    expect(QueryItemStockCardSchema.safeParse({ period_month: monthsAgo(11), period_month_to: NOW }).success).toBe(true);
  });

  test("an end before the start and a month after the current month are refused", () => {
    expect(QueryItemStockCardSchema.safeParse({ period_month: monthsAgo(1), period_month_to: monthsAgo(2) }).success).toBe(false);
    expect(QueryItemStockCardSchema.safeParse({ period_month: nextMonth }).success).toBe(false);
  });

  test("refuses a bad condition, take, slug, and a window above 10,000 rows", () => {
    for (const bad of [{ stock_condition: "BAD" }, { take: "101" }, { take: "0" }, { page: "0" }, { location_slug: "" }, { page: "101", take: "100" }]) {
      expect(QueryItemStockCardSchema.safeParse(bad).success).toBe(false);
    }
    expect(QueryItemStockCardSchema.safeParse({ page: "100", take: "100" }).success).toBe(true);
  });

  test("the :itemId param is a GUID", () => {
    expect(ParamItemStockCardSchema.safeParse({ itemId: ITEM_ID }).success).toBe(true);
    expect(ParamItemStockCardSchema.safeParse({ itemId: "summary" }).success).toBe(false);
    expect(ParamItemStockCardSchema.safeParse({ itemId: "" }).success).toBe(false);
  });
});

// AC3, AC27: an RM quantity of 2.50 passes and an FG quantity of 2.5 fails.
describe("RequestAdjustItemStockFgSchema and RequestAdjustItemStockRmSchema (BR3, BR4)", () => {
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

  test("AC4: a body with period_month is refused as an unknown field, for both types", () => {
    for (const schema of [RequestAdjustItemStockFgSchema, RequestAdjustItemStockRmSchema]) {
      for (const period_month of [NOW, "2026-11", "2026-11-01"]) {
        const result = schema.safeParse(adjust({ period_month }));
        expect(result.success).toBe(false);
        if (!result.success) expect(result.error.issues.some((issue) => issue.code === "unrecognized_keys")).toBe(true);
      }
    }
  });

  test("an unknown field and a missing required field are refused", () => {
    expect(RequestAdjustItemStockRmSchema.safeParse(adjust({ actor: "x@test.local" })).success).toBe(false);
    for (const field of ["item_id", "location_slug", "mode", "qty", "reason", "idempotency_key"]) {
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

  test("idempotency_key must be a UUID (S11)", () => {
    expect(RequestAdjustItemStockFgSchema.safeParse(adjust({ idempotency_key: "not-a-uuid" })).success).toBe(false);
    expect(RequestAdjustItemStockFgSchema.safeParse(adjust({ location_slug: "" })).success).toBe(false);
    expect(RequestAdjustItemStockFgSchema.safeParse(adjust({ item_id: "" })).success).toBe(false);
  });
});

describe("report requests (BR36, AB13)", () => {
  test("accepts an empty body, a query, and a unique column list", () => {
    expect(RequestItemStockReportSchema.safeParse({}).success).toBe(true);
    expect(RequestItemStockReportSchema.safeParse({
      query: { search: "gor", location_slug: "gfg-sby", stock_condition: "GOOD", sortBy: "name", sortOrder: "desc" },
      columns: ["sku", "name", "total_qty"],
    }).success).toBe(true);
  });

  test("decision k: both report queries take the group sort key", () => {
    expect(RequestItemStockReportSchema.safeParse({ query: { sortBy: "group", sortOrder: "desc" } }).success).toBe(true);
    expect(RequestItemStockSummaryReportSchema.safeParse({ query: { sortBy: "group" } }).success).toBe(true);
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

  test("BR55: the Daftar report accepts the three GOOD reservation columns; the Ringkasan report does not", () => {
    expect(RequestItemStockReportSchema.safeParse({
      columns: ["sku", "name", "good_qty", "good_reserved_qty", "good_available_qty", "good_shortage_qty"],
    }).success).toBe(true);
    for (const column of ["good_reserved_qty", "good_available_qty", "good_shortage_qty"]) {
      expect(RequestItemStockSummaryReportSchema.safeParse({ columns: [column] }).success).toBe(false);
    }
    expect(RequestItemStockReportSchema.safeParse({ columns: ["good_reserved_qty", "good_reserved_qty"] }).success).toBe(false);
  });

  test("a Warehouse column of Daftar and the movement columns of Ringkasan are accepted", () => {
    expect(RequestItemStockReportSchema.safeParse({ columns: ["sku", "location_gfg-sby", "total_qty"] }).success).toBe(true);
    expect(RequestItemStockSummaryReportSchema.safeParse({ columns: ["sku", "name", "opening", "in", "out", "closing", "available"] }).success).toBe(true);
  });

  test("the month columns of the old Ringkasan are refused", () => {
    expect(RequestItemStockSummaryReportSchema.safeParse({ columns: ["period_2026-11_total"] }).success).toBe(false);
    expect(RequestItemStockSummaryReportSchema.safeParse({ columns: ["sku", "period_2026-11_reject"] }).success).toBe(false);
  });

  test("the query refuses paging fields, period_month, and unknown filters", () => {
    for (const query of [{ page: 1 }, { take: 25 }, { visibleColumns: ["sku"] }, { item_id: ITEM_ID }, { sortBy: "updated_at" }, { period_month: NOW }]) {
      expect(RequestItemStockReportSchema.safeParse({ query }).success).toBe(false);
    }
  });

  test("the Ringkasan query keeps the month range rules", () => {
    expect(RequestItemStockSummaryReportSchema.safeParse({ query: { period_month: monthsAgo(11), period_month_to: NOW } }).success).toBe(true);
    expect(RequestItemStockSummaryReportSchema.safeParse({ query: { period_month: monthsAgo(12), period_month_to: NOW } }).success).toBe(false);
    expect(RequestItemStockSummaryReportSchema.safeParse({ query: { period_month: monthsAgo(1), period_month_to: monthsAgo(2) } }).success).toBe(false);
    expect(RequestItemStockSummaryReportSchema.safeParse({ query: { period_month: nextMonth } }).success).toBe(false);
  });

  test("security F1: a month before 2000-01 is refused; 2000-01 passes the lower bound", () => {
    const message = "Bulan tidak boleh sebelum 2000-01";
    for (const query of [
      { period_month: "0000-01", period_month_to: "0000-02" },
      { period_month: "1999-12" },
      { period_month_to: "1999-12" },
    ]) {
      const result = RequestItemStockSummaryReportSchema.safeParse({ query });
      expect(result.success).toBe(false);
      if (!result.success) expect(result.error.issues.map((issue) => issue.message)).toContain(message);
    }
    expect(RequestItemStockSummaryReportSchema.safeParse({ query: { period_month: "2000-01", period_month_to: "2000-01" } }).success).toBe(true);
    expect(RequestItemStockSummaryReportSchema.safeParse({ query: { period_month: "2000-01", period_month_to: "2000-12" } }).success).toBe(true);
  });

  test("security F1: the Ringkasan and Kartu Stok queries refuse a month before 2000-01", () => {
    for (const schema of [QueryItemStockSummarySchema, QueryItemStockCardSchema]) {
      expect(schema.safeParse({ period_month: "0000-01", period_month_to: "0000-02" }).success).toBe(false);
      expect(schema.safeParse({ period_month: "1999-12", period_month_to: "1999-12" }).success).toBe(false);
      expect(schema.safeParse({ period_month: "2000-01", period_month_to: "2000-01" }).success).toBe(true);
    }
  });

  test("one month alone holds the range rules against the default current month", () => {
    expect(RequestItemStockSummaryReportSchema.safeParse({ query: { period_month: monthsAgo(12) } }).success).toBe(false);
    expect(RequestItemStockSummaryReportSchema.safeParse({ query: { period_month: monthsAgo(11) } }).success).toBe(true);
    expect(RequestItemStockSummaryReportSchema.safeParse({ query: { period_month_to: monthsAgo(1) } }).success).toBe(false);
  });

  test("the fixed column keys match api.md", () => {
    // S7c1 (BR55): the CSV and the Print PDF carry Good, Good Dipesan, Good Tersedia, and Good Kurang.
    // AC142 (contract fix 2 after the lock): Reject Dipesan, Return Saldo, and Return Dipesan follow Reject.
    expect([...ITEM_STOCK_REPORT_COLUMN_KEYS]).toEqual([
      "sku", "name", "good_qty", "good_reserved_qty", "good_available_qty", "good_shortage_qty", "hold_qty", "reject_qty",
      "reject_reserved_qty", "return_qty", "return_reserved_qty", "total_qty",
    ]);
    expect([...ITEM_STOCK_SUMMARY_REPORT_COLUMN_KEYS]).toEqual(["sku", "name", "opening", "in", "out", "closing", "available"]);
  });

  test("AC142: a report request with the Reject and Return columns parses", () => {
    expect(RequestItemStockReportSchema.safeParse({
      columns: ["sku", "return_qty", "reject_reserved_qty", "return_reserved_qty"],
    }).success).toBe(true);
  });

  test("the response is the table report: total equals the row count", () => {
    const columns = [{ key: "sku", label: "SKU" }, { key: "total_qty", label: "Total" }];
    expect(ResponseItemStockReportSchema.safeParse({ title: "Stok FG Item", columns, rows: [{ sku: "A", total_qty: 1 }], total: 1 }).success).toBe(true);
    expect(ResponseItemStockReportSchema.safeParse({ title: "Stok FG Item", columns, rows: [{ sku: "A", total_qty: 1 }], total: 2 }).success).toBe(false);
  });
});

describe("response schemas", () => {
  test("Daftar response has no period_month and no last_balance", () => {
    const body = {
      items: [{
        item_id: ITEM_ID, sku: "GOR-30", name: "Gordon 30",
        balances: [{ location_slug: "gfg-sby", good_qty: 10, hold_qty: 0, reject_qty: 2, total_qty: 12 }],
        good_qty: 10, hold_qty: 0, reject_qty: 2, total_qty: 12,
      }],
      locations: [{ slug: "gfg-sby", name: "Gudang FG Surabaya" }],
      total: 1, page: 1, take: 25,
    };
    expect(ResponseItemStockSchema.safeParse(body).success).toBe(true);
    expect("period_month" in ResponseItemStockSchema.shape).toBe(false);
    expect("last_balance" in ResponseItemStockSchema.shape.items.element.shape).toBe(false);
  });

  // L212: the three GOOD fields are optional in the lock, so a response written before S7c1 still parses.
  test("BR55: Daftar rows and balances hold Dipesan, Tersedia, and Kurang as optional GOOD fields", () => {
    const reserved = { good_reserved_qty: 4, good_available_qty: 6, good_shortage_qty: 0 };
    const body = {
      items: [{
        item_id: ITEM_ID, sku: "GOR-30", name: "Gordon 30",
        balances: [{ location_slug: "gfg-sby", good_qty: 10, hold_qty: 0, reject_qty: 2, total_qty: 12, ...reserved }],
        good_qty: 10, hold_qty: 0, reject_qty: 2, total_qty: 12, ...reserved,
      }],
      locations: [{ slug: "gfg-sby", name: "Gudang FG Surabaya" }],
      total: 1, page: 1, take: 25,
    };
    const parsed = ResponseItemStockSchema.parse(body);
    expect(parsed.items[0]).toMatchObject(reserved);
    expect(parsed.items[0]?.balances[0]).toMatchObject(reserved);
    // Written before S7c1: no new field.
    const { good_reserved_qty: _r, good_available_qty: _a, good_shortage_qty: _s, ...oldRow } = body.items[0]!;
    expect(ResponseItemStockSchema.safeParse({ ...body, items: [{ ...oldRow, balances: [{ location_slug: "gfg-sby", good_qty: 10, hold_qty: 0, reject_qty: 2, total_qty: 12 }] }] }).success).toBe(true);
    for (const key of ["good_reserved_qty", "good_available_qty", "good_shortage_qty"]) {
      expect(ResponseItemStockSchema.safeParse({ ...body, items: [{ ...body.items[0]!, [key]: -1 }] }).success).toBe(false);
      expect(ResponseItemStockSchema.safeParse({
        ...body, items: [{ ...body.items[0]!, balances: [{ ...body.items[0]!.balances[0]!, [key]: -1 }] }],
      }).success).toBe(false);
    }
  });

  test("Daftar response refuses a negative page and a take above 500 (ADR 0026)", () => {
    const base = { items: [], locations: [], total: 0 };
    expect(ResponseItemStockSchema.safeParse({ ...base, page: 0, take: 25 }).success).toBe(false);
    expect(ResponseItemStockSchema.safeParse({ ...base, page: 1, take: 500 }).success).toBe(true);
    expect(ResponseItemStockSchema.safeParse({ ...base, page: 1, take: 501 }).success).toBe(false);
  });

  test("BR7: Ringkasan response rows hold opening, in, out, closing, and available", () => {
    const parsed = ResponseItemStockSummarySchema.safeParse({
      items: [{ item_id: ITEM_ID, sku: "GOR-30", name: "Gordon 30", opening_qty: 10, in_qty: 5, out_qty: 3, closing_qty: 12, available_qty: 10 }],
      period_month: monthsAgo(1), period_month_to: NOW, total: 1, page: 1, take: 25,
    });
    expect(parsed.success).toBe(true);
    expect(Object.keys(ResponseItemStockSummarySchema.shape.items.element.shape)).toEqual([
      "item_id", "sku", "name", "opening_qty", "in_qty", "out_qty", "closing_qty", "available_qty",
    ]);
  });

  // item-stock api.md → S7c1: for a range that ends before the current month, Tersedia is null (no reservation history).
  test("BR51: the Ringkasan available_qty is null for a past range and a number for the current range", () => {
    const body = (available: number | null) => ({
      items: [{ item_id: ITEM_ID, sku: "GOR-30", name: "Gordon 30", opening_qty: 10, in_qty: 5, out_qty: 3, closing_qty: 12, available_qty: available }],
      period_month: monthsAgo(2), period_month_to: monthsAgo(1), total: 1, page: 1, take: 25,
    });
    expect(ResponseItemStockSummarySchema.safeParse(body(null)).success).toBe(true);
    expect(ResponseItemStockSummarySchema.safeParse(body(10)).success).toBe(true);
    expect(ResponseItemStockSummarySchema.safeParse(body(-1)).success).toBe(false);
    const { available_qty: _omitted, ...withoutAvailable } = body(1).items[0]!;
    expect(ResponseItemStockSummarySchema.safeParse({ ...body(1), items: [withoutAvailable] }).success).toBe(false);
  });

  test("Ringkasan response refuses the old months array shape", () => {
    const parsed = ResponseItemStockSummarySchema.safeParse({
      items: [{ item_id: ITEM_ID, sku: "A", name: "A", months: [{ period_month: NOW, total_qty: 1 }] }],
      period_month: NOW, period_month_to: NOW, total: 1, page: 1, take: 25,
    });
    expect(parsed.success).toBe(false);
  });

  test("locations response", () => {
    expect(ResponseItemStockLocationsSchema.safeParse({ locations: [{ slug: "gfg-sby", name: "Gudang FG Surabaya" }] }).success).toBe(true);
    expect(ResponseItemStockLocationsSchema.safeParse({ locations: [{ slug: "gfg-sby" }] }).success).toBe(false);
  });

  // S4-2c T4 (plan N3, api.md → Disposal Warehouse picker): purpose=disposal adds the QC Warehouse; no purpose keeps STANDARD only.
  test("locations query takes an optional purpose with the one value disposal", () => {
    expect(QueryItemStockLocationsSchema.parse({})).toEqual({});
    expect(QueryItemStockLocationsSchema.parse({ purpose: "disposal" })).toEqual({ purpose: "disposal" });
    for (const bad of ["adjust", "transfer", "", "DISPOSAL"]) {
      expect(QueryItemStockLocationsSchema.safeParse({ purpose: bad }).success, bad).toBe(false);
    }
    expect(ITEM_STOCK_LOCATION_PURPOSES).toEqual(["disposal"]);
  });

  test("adjust response carries the movement with created_at and replayed", () => {
    const movement = {
      id: 7, item_id: ITEM_ID, location_slug: "gfg-sby", created_at: "2026-12-01T03:04:05.000Z",
      movement_type: "IN", qty: 5, qty_before: 10, qty_after: 15,
    };
    expect(ResponseAdjustItemStockSchema.safeParse({ movement, replayed: false }).success).toBe(true);
    expect(ResponseAdjustItemStockSchema.safeParse({ movement: { ...movement, movement_type: "CORRECTION" }, replayed: false }).success).toBe(false);
    expect(ResponseAdjustItemStockSchema.safeParse({ movement }).success).toBe(false);
    expect("period_month" in ResponseAdjustItemStockSchema.shape.movement.shape).toBe(false);
    const { created_at: _omitted, ...withoutTime } = movement;
    expect(ResponseAdjustItemStockSchema.safeParse({ movement: withoutTime, replayed: false }).success).toBe(false);
  });

  const card = (over: Record<string, unknown> = {}) => ({
    item: { id: ITEM_ID, sku: "GOR-30", name: "Gordon 30" },
    locations: [{ slug: "gfg-sby", name: "Gudang FG Surabaya" }],
    location: { slug: "gfg-sby", name: "Gudang FG Surabaya" },
    stock_condition: "GOOD",
    period_month: NOW,
    period_month_to: NOW,
    summary: { opening_qty: 10, in_qty: 5, out_qty: 3, closing_qty: 12 },
    items: [
      { id: 1, created_at: "2026-12-01T03:04:05.000Z", movement_type: "IN", reason: "Adjust", actor: "a@test.local", in_qty: 5, out_qty: 0, balance_qty: 15 },
      { id: 2, created_at: "2026-12-01T04:00:00.000Z", movement_type: "OUT", reason: "Adjust", actor: "a@test.local", in_qty: 0, out_qty: 3, balance_qty: 12 },
    ],
    total: 2, page: 1, take: 25,
    ...over,
  });

  test("Kartu Stok response", () => {
    expect(ResponseItemStockCardSchema.safeParse(card()).success).toBe(true);
  });

  test("Kartu Stok response with no balance row: location is null and the rows are empty", () => {
    const empty = card({ location: null, items: [], total: 0, summary: { opening_qty: 0, in_qty: 0, out_qty: 0, closing_qty: 0 } });
    expect(ResponseItemStockCardSchema.safeParse(empty).success).toBe(true);
  });

  test("Kartu Stok response refuses a missing summary, a bad condition, a take above 100, and a short row", () => {
    const { summary: _summary, ...withoutSummary } = card();
    expect(ResponseItemStockCardSchema.safeParse(withoutSummary).success).toBe(false);
    expect(ResponseItemStockCardSchema.safeParse(card({ stock_condition: "BAD" })).success).toBe(false);
    expect(ResponseItemStockCardSchema.safeParse(card({ take: 101 })).success).toBe(false);
    expect(ResponseItemStockCardSchema.safeParse(card({ items: [{ id: 1, created_at: "2026-12-01T03:04:05.000Z", movement_type: "IN" }] })).success).toBe(false);
  });

  test("no response names an old stock field (BR21)", () => {
    const text = JSON.stringify([
      ResponseItemStockSchema.shape, ResponseItemStockSummarySchema.shape, ResponseAdjustItemStockSchema.shape, ResponseItemStockCardSchema.shape,
    ], (_key, value) => (typeof value === "function" ? undefined : value));
    for (const old of ["fg_id", "rm_id", "location_id", "entity_id"]) expect(text).not.toContain(old);
  });
});

// BR4, BR19: no period lock is built, so no item stock write or Daftar request takes a month or a date
// from the caller. The month range of Ringkasan and Kartu Stok is a read filter and is the only month key.
describe("BR19: no item stock write or Daftar request carries a date", () => {
  const FORBIDDEN = ["period_month", "period_month_to", "occurred_on", "posted_at", "posted_on", "posting_date", "date", "created_at"];

  test("the adjust bodies, the Daftar query, and the Daftar report query have none of the date keys", () => {
    const reportQuery = RequestItemStockReportSchema.shape.query.unwrap().shape;
    for (const shape of [RequestAdjustItemStockFgSchema.shape, RequestAdjustItemStockRmSchema.shape, QueryItemStockSchema.shape, reportQuery]) {
      for (const key of FORBIDDEN) expect(key in shape).toBe(false);
    }
  });

  test("no key of the adjust bodies or the Daftar query looks like a date", () => {
    const keys = [
      ...Object.keys(RequestAdjustItemStockFgSchema.shape),
      ...Object.keys(RequestAdjustItemStockRmSchema.shape),
      ...Object.keys(QueryItemStockSchema.shape),
    ];
    for (const key of keys) expect(key).not.toMatch(/date|month|_on$|_at$|time/i);
  });
});
