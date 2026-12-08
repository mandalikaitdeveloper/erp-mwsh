import { describe, expect, test } from "bun:test";
import {
  QuerySalesAnalyticsReportSchema,
  QuerySalesAnalyticsSchema,
  QuerySalesAnalyticsSummarySchema,
  RequestSalesAnalyticsReportSchema,
  ResponseSalesAnalyticsChannelListSchema,
  ResponseSalesAnalyticsListSchema,
  ResponseSalesAnalyticsReportSchema,
  ResponseSalesAnalyticsSchema,
  ResponseSalesAnalyticsSummarySchema,
  SALES_ANALYTICS_MAX_CHANNEL_CODES,
  SALES_ANALYTICS_REPORT_COLUMN_KEYS,
  SALES_ANALYTICS_SORT_KEYS,
  SALES_ANALYTICS_TABS,
  SALES_ANALYTICS_TRENDS,
} from "./sales-analytics.schema.ts";
import * as barrel from "./index.ts";

const ITEM_ID = "3f2c8a14-7b6d-4e0a-9c55-1d2e3f4a5b6c";
const ok = (schema: { safeParse: (value: unknown) => { success: boolean } }, value: unknown) => schema.safeParse(value).success;
const period = (startYear: number, startMonth: number, endYear: number, endMonth: number) => ({
  start_year: String(startYear),
  start_month: String(startMonth),
  end_year: String(endYear),
  end_month: String(endMonth),
});

describe("constants", () => {
  test("tabs, trends, and sort keys", () => {
    expect(SALES_ANALYTICS_TABS).toEqual(["all", "hampers"]);
    expect(SALES_ANALYTICS_TRENDS).toEqual(["UP", "DOWN", "STABLE"]);
    expect(SALES_ANALYTICS_SORT_KEYS).toEqual(["total_quantity", "name", "sku"]);
  });

  test("barrel re-exports the schema file", () => {
    expect(barrel.QuerySalesAnalyticsSchema).toBe(QuerySalesAnalyticsSchema);
    expect(barrel.RequestSalesAnalyticsReportSchema).toBe(RequestSalesAnalyticsReportSchema);
  });
});

describe("list query", () => {
  test("applies defaults with an empty query", () => {
    expect(QuerySalesAnalyticsSchema.parse({})).toEqual({
      tab: "all",
      sort_by: "total_quantity",
      sort_order: "desc",
      page: 1,
      take: 25,
    });
  });

  test("parses URL strings to numbers and channel codes to an array", () => {
    const parsed = QuerySalesAnalyticsSchema.parse({
      tab: "hampers",
      ...period(2026, 1, 2026, 10),
      channel_codes: "SHOPEE, TOKOPEDIA",
      search: "  rose ",
      sort_by: "name",
      sort_order: "asc",
      page: "2",
      take: "100",
    });
    expect(parsed).toEqual({
      tab: "hampers",
      start_year: 2026,
      start_month: 1,
      end_year: 2026,
      end_month: 10,
      channel_codes: ["SHOPEE", "TOKOPEDIA"],
      search: "rose",
      sort_by: "name",
      sort_order: "asc",
      page: 2,
      take: 100,
    });
  });

  test("a period needs all four fields or none", () => {
    expect(ok(QuerySalesAnalyticsSchema, { start_year: "2026", start_month: "1", end_year: "2026" })).toBe(false);
    expect(ok(QuerySalesAnalyticsSchema, { end_month: "3" })).toBe(false);
    expect(ok(QuerySalesAnalyticsSchema, period(2026, 1, 2026, 3))).toBe(true);
  });

  test("start after end is rejected, equal start and end is accepted", () => {
    expect(ok(QuerySalesAnalyticsSchema, period(2026, 5, 2026, 4))).toBe(false);
    expect(ok(QuerySalesAnalyticsSchema, period(2027, 1, 2026, 12))).toBe(false);
    expect(ok(QuerySalesAnalyticsSchema, period(2026, 5, 2026, 5))).toBe(true);
  });

  test("24 months is accepted and 25 months is rejected", () => {
    expect(ok(QuerySalesAnalyticsSchema, period(2024, 1, 2025, 12))).toBe(true);
    expect(ok(QuerySalesAnalyticsSchema, period(2024, 1, 2026, 1))).toBe(false);
    expect(ok(QuerySalesAnalyticsSchema, period(2024, 11, 2026, 11))).toBe(false);
  });

  test("year is 2020-2099 and month is 1-12", () => {
    expect(ok(QuerySalesAnalyticsSchema, period(2019, 12, 2020, 1))).toBe(false);
    expect(ok(QuerySalesAnalyticsSchema, period(2099, 12, 2100, 1))).toBe(false);
    expect(ok(QuerySalesAnalyticsSchema, period(2026, 0, 2026, 1))).toBe(false);
    expect(ok(QuerySalesAnalyticsSchema, period(2026, 1, 2026, 13))).toBe(false);
    expect(ok(QuerySalesAnalyticsSchema, { ...period(2026, 1, 2026, 2), start_month: "1.5" })).toBe(false);
  });

  test("take is 1-100 and page is at least 1", () => {
    expect(ok(QuerySalesAnalyticsSchema, { take: "100" })).toBe(true);
    expect(ok(QuerySalesAnalyticsSchema, { take: "101" })).toBe(false);
    expect(ok(QuerySalesAnalyticsSchema, { take: "0" })).toBe(false);
    expect(ok(QuerySalesAnalyticsSchema, { page: "0" })).toBe(false);
    expect(ok(QuerySalesAnalyticsSchema, { page: "x" })).toBe(false);
  });

  test("an unknown key is rejected", () => {
    expect(ok(QuerySalesAnalyticsSchema, { visibleColumns: "a" })).toBe(false);
  });

  test("tab and sort_by stay inside their whitelist", () => {
    expect(ok(QuerySalesAnalyticsSchema, { tab: "other" })).toBe(false);
    expect(ok(QuerySalesAnalyticsSchema, { sort_by: "updated_at" })).toBe(false);
    expect(ok(QuerySalesAnalyticsSchema, { sort_by: "sku" })).toBe(true);
    expect(ok(QuerySalesAnalyticsSchema, { sort_by: "fg_code" })).toBe(false);
    expect(ok(QuerySalesAnalyticsSchema, { sort_by: "fg_name" })).toBe(false);
    expect(ok(QuerySalesAnalyticsSchema, { sort_order: "up" })).toBe(false);
  });

  test("search is 1-100 characters", () => {
    expect(ok(QuerySalesAnalyticsSchema, { search: "" })).toBe(false);
    expect(ok(QuerySalesAnalyticsSchema, { search: "a".repeat(100) })).toBe(true);
    expect(ok(QuerySalesAnalyticsSchema, { search: "a".repeat(101) })).toBe(false);
  });

  test("channel_codes rejects duplicates, empty codes, long codes, and more than 100 codes", () => {
    expect(ok(QuerySalesAnalyticsSchema, { channel_codes: "A,B,A" })).toBe(false);
    expect(ok(QuerySalesAnalyticsSchema, { channel_codes: "" })).toBe(false);
    expect(ok(QuerySalesAnalyticsSchema, { channel_codes: "A,,B" })).toBe(false);
    expect(ok(QuerySalesAnalyticsSchema, { channel_codes: "A," })).toBe(false);
    expect(ok(QuerySalesAnalyticsSchema, { channel_codes: "A".repeat(40) })).toBe(true);
    expect(ok(QuerySalesAnalyticsSchema, { channel_codes: "A".repeat(41) })).toBe(false);
    const codes = (count: number) => Array.from({ length: count }, (_, i) => `C${i}`).join(",");
    expect(ok(QuerySalesAnalyticsSchema, { channel_codes: codes(100) })).toBe(true);
    expect(ok(QuerySalesAnalyticsSchema, { channel_codes: codes(101) })).toBe(false);
  });

  test("channel_codes caps the raw string length before it is split (S22)", () => {
    const cap = SALES_ANALYTICS_MAX_CHANNEL_CODES * 41;
    // 100 unique valid codes; the spaces after the first code pad the string to an exact length.
    const padded = (length: number) => {
      const rest = Array.from({ length: 99 }, (_, i) => `C${i + 1}`).join(",");
      return `C0${" ".repeat(length - 2 - 1 - rest.length)},${rest}`;
    };
    expect(padded(cap)).toHaveLength(cap);
    expect(ok(QuerySalesAnalyticsSchema, { channel_codes: padded(cap) })).toBe(true);
    expect(ok(QuerySalesAnalyticsSchema, { channel_codes: padded(cap + 1) })).toBe(false);
    expect(ok(QuerySalesAnalyticsSchema, { channel_codes: ",".repeat(10_000) })).toBe(false);
    // 100 codes of 40 characters separated by commas (4,099 characters) stay valid.
    const longCodes = Array.from({ length: 100 }, (_, i) => String(i).padStart(2, "0").padEnd(40, "X")).join(",");
    expect(longCodes).toHaveLength(4099);
    expect(ok(QuerySalesAnalyticsSchema, { channel_codes: longCodes })).toBe(true);
    expect(ok(QuerySalesAnalyticsSummarySchema, { channel_codes: padded(cap + 1) })).toBe(false);
    expect(ok(QuerySalesAnalyticsReportSchema, { channel_codes: padded(cap + 1) })).toBe(false);
  });

  test("validation messages are Indonesian", () => {
    const result = QuerySalesAnalyticsSchema.safeParse({ start_year: "2026", start_month: "1" });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toBe("Periode harus diisi lengkap: tahun dan bulan awal, tahun dan bulan akhir");
  });
});

describe("summary query", () => {
  test("keeps tab, period, and channel_codes only", () => {
    expect(QuerySalesAnalyticsSummarySchema.parse({})).toEqual({ tab: "all" });
    expect(QuerySalesAnalyticsSummarySchema.parse({ tab: "hampers", ...period(2026, 1, 2026, 3), channel_codes: "A,B" })).toEqual({
      tab: "hampers",
      start_year: 2026,
      start_month: 1,
      end_year: 2026,
      end_month: 3,
      channel_codes: ["A", "B"],
    });
  });

  test("rejects search, sort, and paging keys", () => {
    for (const key of [{ search: "x" }, { page: "1" }, { take: "10" }, { sort_by: "name" }, { sort_order: "asc" }]) {
      expect(ok(QuerySalesAnalyticsSummarySchema, key)).toBe(false);
    }
  });

  test("applies the same period rules", () => {
    expect(ok(QuerySalesAnalyticsSummarySchema, { start_year: "2026" })).toBe(false);
    expect(ok(QuerySalesAnalyticsSummarySchema, period(2024, 1, 2026, 1))).toBe(false);
    expect(ok(QuerySalesAnalyticsSummarySchema, period(2024, 1, 2025, 12))).toBe(true);
  });
});

describe("report query (JSON numbers)", () => {
  test("has no page or take and takes JSON numbers", () => {
    const query = { tab: "all", start_year: 2026, start_month: 1, end_year: 2026, end_month: 3, channel_codes: "A,B", sort_by: "sku", sort_order: "asc" };
    expect(ok(QuerySalesAnalyticsReportSchema, query)).toBe(true);
    expect(ok(QuerySalesAnalyticsReportSchema, { page: 1 })).toBe(false);
    expect(ok(QuerySalesAnalyticsReportSchema, { take: 10 })).toBe(false);
    expect(ok(QuerySalesAnalyticsReportSchema, { ...query, start_year: "2026" })).toBe(false);
  });

  test("applies the period rules", () => {
    expect(ok(QuerySalesAnalyticsReportSchema, { start_year: 2026 })).toBe(false);
    expect(ok(QuerySalesAnalyticsReportSchema, { start_year: 2026, start_month: 5, end_year: 2026, end_month: 4 })).toBe(false);
    expect(ok(QuerySalesAnalyticsReportSchema, { start_year: 2024, start_month: 1, end_year: 2026, end_month: 1 })).toBe(false);
    expect(ok(QuerySalesAnalyticsReportSchema, { channel_codes: "A,A" })).toBe(false);
  });
});

describe("report request", () => {
  test("scope ALL needs no selected_ids and may carry a query and columns", () => {
    expect(ok(RequestSalesAnalyticsReportSchema, { scope: "ALL" })).toBe(true);
    expect(ok(RequestSalesAnalyticsReportSchema, {
      scope: "ALL",
      query: { tab: "hampers", sort_by: "name" },
      columns: ["fg_code", "qty_2026_01", "mom_2026_01", "total_quantity"],
    })).toBe(true);
    expect(ok(RequestSalesAnalyticsReportSchema, { scope: "ALL", selected_ids: [ITEM_ID] })).toBe(false);
  });

  test("scope SELECTED needs unique FG item ids (uuid)", () => {
    expect(ok(RequestSalesAnalyticsReportSchema, { scope: "SELECTED", selected_ids: [ITEM_ID] })).toBe(true);
    expect(ok(RequestSalesAnalyticsReportSchema, { scope: "SELECTED", selected_ids: ["rose-50"] })).toBe(false);
    expect(ok(RequestSalesAnalyticsReportSchema, { scope: "SELECTED" })).toBe(false);
    expect(ok(RequestSalesAnalyticsReportSchema, { scope: "SELECTED", selected_ids: [] })).toBe(false);
    expect(ok(RequestSalesAnalyticsReportSchema, { scope: "SELECTED", selected_ids: [ITEM_ID, ITEM_ID] })).toBe(false);
  });

  test("columns stay inside the whitelist", () => {
    for (const key of SALES_ANALYTICS_REPORT_COLUMN_KEYS) {
      expect(ok(RequestSalesAnalyticsReportSchema, { scope: "ALL", columns: [key] })).toBe(true);
    }
    for (const key of ["slug", "updated_at", "qty_2026_13", "qty_2026_1", "mom_2019_01", "qty_2026_", "qty_2026_01_x"]) {
      expect(ok(RequestSalesAnalyticsReportSchema, { scope: "ALL", columns: [key] })).toBe(false);
    }
    expect(ok(RequestSalesAnalyticsReportSchema, { scope: "ALL", columns: ["fg_code", "fg_code"] })).toBe(false);
    expect(ok(RequestSalesAnalyticsReportSchema, { scope: "ALL", columns: [] })).toBe(false);
  });

  test("an unknown body key is rejected", () => {
    expect(ok(RequestSalesAnalyticsReportSchema, { scope: "ALL", visibleColumns: ["fg_code"] })).toBe(false);
  });
});

describe("list, summary, and channel responses", () => {
  const month = { year: 2026, month: 1, quantity: 10, percentage: null, trend: "STABLE" };
  const item = {
    item_id: ITEM_ID,
    sku: "FG001",
    name: "Rose 50",
    category_name: null,
    size: null,
    unit_name: null,
    months: [month],
    total_quantity: 10,
  };

  test("row names the FG item by item_id, sku, name, category_name, size, unit_name", () => {
    expect(ok(ResponseSalesAnalyticsSchema, item)).toBe(true);
    expect(ok(ResponseSalesAnalyticsSchema, { ...item, item_id: "rose-50" })).toBe(false);
    const { item_id: _item_id, sku: _sku, name: _name, size: _size, ...rest } = item;
    expect(ok(ResponseSalesAnalyticsSchema, { ...rest, fg_slug: "rose-50", fg_code: "FG001", fg_name: "Rose 50", fg_size: null })).toBe(false);
  });

  test("list response is the paginated shape plus periods", () => {
    const list = { items: [item], total: 1, page: 1, take: 25, query: { tab: "all", sort_by: "total_quantity", sort_order: "desc" }, periods: [{ year: 2026, month: 1 }] };
    expect(ok(ResponseSalesAnalyticsListSchema, list)).toBe(true);
    expect(ok(ResponseSalesAnalyticsListSchema, { ...list, periods: undefined })).toBe(false);
    expect(ok(ResponseSalesAnalyticsListSchema, { ...list, items: [{ ...item, months: [{ ...month, trend: "FLAT" }] }] })).toBe(false);
    expect(SALES_ANALYTICS_TRENDS.every((trend) => ok(ResponseSalesAnalyticsListSchema, { ...list, items: [{ ...item, months: [{ ...month, trend }] }] }))).toBe(true);
  });

  test("summary response carries previous quantity, difference, and a nullable percentage", () => {
    const summary = { year: 2026, month: 1, quantity: 5, previous_quantity: 8, difference: -3, percentage: -37.5, trend: "DOWN" };
    expect(ok(ResponseSalesAnalyticsSummarySchema, { periods: [{ year: 2026, month: 1 }], summary: [summary] })).toBe(true);
    expect(ok(ResponseSalesAnalyticsSummarySchema, { periods: [], summary: [{ ...summary, percentage: null }] })).toBe(true);
    expect(ok(ResponseSalesAnalyticsSummarySchema, { periods: [], summary: [{ ...summary, difference: undefined }] })).toBe(false);
  });

  test("channel list response", () => {
    expect(ok(ResponseSalesAnalyticsChannelListSchema, [{ code: "SHOPEE", name: "Shopee", is_active: true }])).toBe(true);
    expect(ok(ResponseSalesAnalyticsChannelListSchema, [{ code: "SHOPEE", name: "Shopee" }])).toBe(false);
  });
});

describe("report response", () => {
  const columns = [
    { key: "fg_code", label: "Kode FG" },
    { key: "qty_2026_01", label: "Jan 2026" },
    { key: "mom_2026_01", label: "MoM Jan 2026" },
    { key: "total_quantity", label: "Total" },
  ];
  const row = { fg_code: "FG001", qty_2026_01: 10, mom_2026_01: null, total_quantity: 10 };
  const report = {
    title: "Sales Analytics",
    columns,
    rows: [row],
    total: 1,
    periods: [{ year: 2026, month: 1 }],
    total_row: { fg_code: "TOTAL ALL FG", qty_2026_01: 10, mom_2026_01: 5.5, total_quantity: 10 },
  };

  test("accepts a consistent report", () => {
    expect(ok(ResponseSalesAnalyticsReportSchema, report)).toBe(true);
  });

  test("rejects a row count mismatch", () => {
    expect(ok(ResponseSalesAnalyticsReportSchema, { ...report, total: 2 })).toBe(false);
  });

  test("rejects a total_row whose keys differ from the columns", () => {
    expect(ok(ResponseSalesAnalyticsReportSchema, { ...report, total_row: { fg_code: "TOTAL ALL FG" } })).toBe(false);
    expect(ok(ResponseSalesAnalyticsReportSchema, { ...report, total_row: undefined })).toBe(false);
  });

  test("rejects a column that is not fixed and not in the periods", () => {
    expect(ok(ResponseSalesAnalyticsReportSchema, { ...report, columns: [...columns.slice(0, 1), { key: "qty_2026_02", label: "Feb" }], rows: [{ fg_code: "x", qty_2026_02: 1 }], total: 1, total_row: { fg_code: "T", qty_2026_02: 1 } })).toBe(false);
    expect(ok(ResponseSalesAnalyticsReportSchema, { ...report, columns: [{ key: "slug", label: "Slug" }], rows: [{ slug: "x" }], total: 1, total_row: { slug: "T" } })).toBe(false);
  });

  test("rejects duplicate periods and more than 24 periods", () => {
    expect(ok(ResponseSalesAnalyticsReportSchema, { ...report, periods: [{ year: 2026, month: 1 }, { year: 2026, month: 1 }] })).toBe(false);
    const many = Array.from({ length: 25 }, (_, i) => ({ year: 2024 + Math.floor(i / 12), month: (i % 12) + 1 }));
    expect(ok(ResponseSalesAnalyticsReportSchema, { ...report, periods: many })).toBe(false);
  });
});
