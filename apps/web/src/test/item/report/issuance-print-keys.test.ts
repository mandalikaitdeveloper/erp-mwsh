import { describe, expect, it } from "vitest";
import {
  issuancePrintKeys, periodReportRequest, rekapReportRequest,
} from "@/features/item/issuance/components/issuance-report";

const PERIOD_QUERY = {
  start_year: 2026, start_month: 10, end_year: 2026, end_month: 11,
  channel_code: undefined, search: undefined, page: 1, take: 25, sortBy: "total_qty" as const, sortOrder: "desc" as const,
};
const REKAP_QUERY = { year: 2026, month: 11, search: undefined, page: 1, take: 25, sortBy: "total_qty" as const, sortOrder: "desc" as const };

describe("issuance print keys (BR6, AC17)", () => {
  it("AC17 holds no name key when the Nama column is hidden, and keeps the table order", () => {
    const visible = ["sku", "unit", "size", "total_qty", "locked", "period_2026_10", "period_2026_11", "actions"];

    expect(issuancePrintKeys("period", "fg", visible)).toEqual([
      "sku", "unit", "size", "total_qty", "locked", "period_2026_10", "period_2026_11",
    ]);
  });

  it("prints the visible channel columns of the rekap tab only", () => {
    const visible = ["sku", "name", "unit", "size", "total_qty", "locked", "channel_ECO", "channel_SHP", "actions"];

    expect(issuancePrintKeys("rekap", "fg", visible)).toEqual([
      "sku", "name", "unit", "size", "total_qty", "locked", "channel_ECO", "channel_SHP",
    ]);
  });
});

describe("issuance report request columns (BR6, AC17)", () => {
  it("AC17 sends no columns for the CSV, so the server keeps the import format", () => {
    expect(periodReportRequest(PERIOD_QUERY, { scope: "ALL" }, undefined).columns).toBeUndefined();
    expect(rekapReportRequest(REKAP_QUERY, { scope: "ALL" }, undefined).columns).toBeUndefined();
  });

  it("sends each column once when the visible months are added again to the list", () => {
    const body = periodReportRequest(PERIOD_QUERY, { scope: "ALL" }, ["sku", "name", "period_2026_10", "period_2026_10"]);

    expect(body.columns).toEqual(["sku", "name", "period_2026_10"]);
  });

  it("sends the visible print keys and the query without paging fields", () => {
    const body = periodReportRequest(PERIOD_QUERY, { scope: "ALL" }, ["sku", "period_2026_10"]);

    expect(body).toEqual({
      scope: "ALL",
      query: {
        start_year: 2026, start_month: 10, end_year: 2026, end_month: 11,
        channel_code: undefined, search: undefined, sortBy: "total_qty", sortOrder: "desc",
      },
      columns: ["sku", "period_2026_10"],
    });
  });
});
