import { describe, expect, test } from "bun:test";
import {
  ITEM_ISSUANCE_FG_REKAP_REPORT_COLUMN_KEYS, ITEM_ISSUANCE_FG_REPORT_COLUMN_KEYS,
  ITEM_ISSUANCE_RM_REKAP_REPORT_COLUMN_KEYS, ITEM_ISSUANCE_RM_REPORT_COLUMN_KEYS,
  RequestItemIssuanceRekapReportFgSchema, RequestItemIssuanceRekapReportRmSchema,
  RequestItemIssuanceReportFgSchema, RequestItemIssuanceReportRmSchema,
  ResponseItemIssuanceRekapReportFgSchema, ResponseItemIssuanceReportFgSchema, ResponseItemIssuanceReportRmSchema,
} from "./issuance.report.schema.ts";

const id = "4b6c2f0e-6d5c-4f43-9a52-0c2f1f1d9a10";

describe("column keys per type", () => {
  test("FG has size, RM has not; both lead with sku and name", () => {
    expect(ITEM_ISSUANCE_FG_REPORT_COLUMN_KEYS).toContain("size");
    expect(ITEM_ISSUANCE_RM_REPORT_COLUMN_KEYS).not.toContain("size");
    expect(ITEM_ISSUANCE_FG_REKAP_REPORT_COLUMN_KEYS.slice(0, 2)).toEqual(["sku", "name"]);
    expect(ITEM_ISSUANCE_RM_REKAP_REPORT_COLUMN_KEYS.slice(0, 2)).toEqual(["sku", "name"]);
  });
});

describe("period tab report request", () => {
  test("scope ALL with list filters and chosen columns", () => {
    const query = { start_year: 2026, start_month: 1, end_year: 2026, end_month: 10, channel_code: "SHOPEE", search: "x", sortBy: "sku", sortOrder: "asc" };
    expect(RequestItemIssuanceReportFgSchema.safeParse({ scope: "ALL", query, columns: ["sku", "period_2026_1", "channel_SHOPEE", "total_qty"] }).success).toBe(true);
  });
  test("scope SELECTED needs unique item ids", () => {
    expect(RequestItemIssuanceReportFgSchema.safeParse({ scope: "SELECTED", selected_ids: [id] }).success).toBe(true);
    expect(RequestItemIssuanceReportFgSchema.safeParse({ scope: "SELECTED", selected_ids: [] }).success).toBe(false);
    expect(RequestItemIssuanceReportFgSchema.safeParse({ scope: "SELECTED", selected_ids: [id, id] }).success).toBe(false);
    expect(RequestItemIssuanceReportFgSchema.safeParse({ scope: "SELECTED", selected_ids: ["a-slug"] }).success).toBe(false);
  });
  test("paging fields, unknown columns, and a bad period order are refused", () => {
    for (const body of [
      { scope: "ALL", query: { page: 1 } }, { scope: "ALL", query: { take: 1 } },
      { scope: "ALL", columns: ["secret"] }, { scope: "ALL", columns: ["sku", "sku"] },
      { scope: "ALL", query: { start_year: 2026, start_month: 10, end_year: 2026, end_month: 9 } },
      { scope: "ALL", query: { start_year: "2026" } }, { scope: "ALL", query: { sortBy: "secret" } },
    ]) expect(RequestItemIssuanceReportFgSchema.safeParse(body).success).toBe(false);
  });
  test("RM has no size column", () => {
    expect(RequestItemIssuanceReportRmSchema.safeParse({ scope: "ALL", columns: ["size"] }).success).toBe(false);
    expect(RequestItemIssuanceReportRmSchema.safeParse({ scope: "ALL", columns: ["sku", "total_qty"] }).success).toBe(true);
  });
  test("dynamic period keys keep their bounds", () => {
    for (const key of ["period_2019_1", "period_2100_1", "period_2026_0", "period_2026_13", "period_2026_01"])
      expect(RequestItemIssuanceReportFgSchema.safeParse({ scope: "ALL", columns: [key] }).success).toBe(false);
  });
});

describe("rekap tab report request", () => {
  const query = { year: 2026, month: 10 };
  test("needs an explicit period for both scopes", () => {
    expect(RequestItemIssuanceRekapReportFgSchema.safeParse({ scope: "ALL", query }).success).toBe(true);
    expect(RequestItemIssuanceRekapReportFgSchema.safeParse({ scope: "ALL" }).success).toBe(false);
    expect(RequestItemIssuanceRekapReportRmSchema.safeParse({ scope: "SELECTED", selected_ids: [id] }).success).toBe(false);
    expect(RequestItemIssuanceRekapReportRmSchema.safeParse({ scope: "SELECTED", selected_ids: [id], query }).success).toBe(true);
  });
  test("per-tab columns: SKU and channel columns; no period column", () => {
    expect(RequestItemIssuanceRekapReportFgSchema.safeParse({ scope: "ALL", query, columns: ["sku", "channel_ALL", "channel_SHOPEE"] }).success).toBe(true);
    expect(RequestItemIssuanceRekapReportFgSchema.safeParse({ scope: "ALL", query, columns: ["period_2026_1"] }).success).toBe(false);
    expect(RequestItemIssuanceRekapReportFgSchema.safeParse({ scope: "ALL", query: { ...query, page: 1 } }).success).toBe(false);
  });
});

describe("print responses", () => {
  const table = {
    title: "Pengeluaran FG", columns: [{ key: "sku", label: "SKU" }, { key: "period_2026_1", label: "Jan 2026" }, { key: "channel_WH", label: "WH" }],
    rows: [{ sku: "A", period_2026_1: 1, channel_WH: 1 }], total: 1, periods: [{ year: 2026, month: 1 }], channels: [{ code: "WH", name: "Warehouse" }],
  };
  test("accepts known keys, refuses unknown, duplicate, or inconsistent data", () => {
    expect(ResponseItemIssuanceReportFgSchema.safeParse(table).success).toBe(true);
    expect(ResponseItemIssuanceReportRmSchema.safeParse(table).success).toBe(true);
    expect(ResponseItemIssuanceReportFgSchema.safeParse({ ...table, columns: [{ key: "secret", label: "S" }], rows: [{ secret: 1 }] }).success).toBe(false);
    expect(ResponseItemIssuanceReportFgSchema.safeParse({ ...table, periods: [...table.periods, ...table.periods] }).success).toBe(false);
    expect(ResponseItemIssuanceReportFgSchema.safeParse({ ...table, channels: [...table.channels, ...table.channels] }).success).toBe(false);
    expect(ResponseItemIssuanceReportFgSchema.safeParse({ ...table, total: 2 }).success).toBe(false);
  });
  test("rekap response", () => {
    const rekap = { title: "Rekap", columns: [{ key: "sku", label: "SKU" }, { key: "channel_WH", label: "WH" }], rows: [{ sku: "A", channel_WH: 1 }], total: 1, year: 2026, month: 10, channels: table.channels };
    expect(ResponseItemIssuanceRekapReportFgSchema.safeParse(rekap).success).toBe(true);
    expect(ResponseItemIssuanceRekapReportFgSchema.safeParse({ ...rekap, columns: [{ key: "period_2026_1", label: "P" }], rows: [{ period_2026_1: 1 }] }).success).toBe(false);
  });
});
