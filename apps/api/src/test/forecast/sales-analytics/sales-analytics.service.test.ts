import { maxListPage } from "@erp/shared/lib/boundary";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  QuerySalesAnalyticsSchema,
  QuerySalesAnalyticsSummarySchema,
  ResponseSalesAnalyticsChannelListSchema,
  ResponseSalesAnalyticsListSchema,
  ResponseSalesAnalyticsSummarySchema,
  type QuerySalesAnalyticsInput,
} from "../../../modules/application/forecast/sales-analytics/sales-analytics.schema.js";
import * as service from "../../../modules/application/forecast/sales-analytics/sales-analytics.service.js";
import { NOW, cleanupSalesAnalytics, createChannel, createFg, setIssuance } from "./sales-analytics.fixtures.js";

beforeEach(cleanupSalesAnalytics);
afterEach(cleanupSalesAnalytics);

// Parse through the real contract so defaults and the channel_codes transform match the route.
const listQuery = (input: QuerySalesAnalyticsInput = {}) => QuerySalesAnalyticsSchema.parse({ search: "FSA", ...input });
const summaryQuery = (input: Record<string, unknown> = {}) => QuerySalesAnalyticsSummarySchema.parse(input);
const SEP_OCT = { start_year: 2026, start_month: 9, end_year: 2026, end_month: 10 };
const list = async (input: QuerySalesAnalyticsInput = {}) => ResponseSalesAnalyticsListSchema.parse(await service.list(listQuery(input), NOW));
const summary = async (input: Record<string, unknown> = {}) => ResponseSalesAnalyticsSummarySchema.parse(await service.summary(summaryQuery(input), NOW));
const codes = (result: { items: Array<{ sku: string }> }) => result.items.map((item) => item.sku);

describe("tab scope (BR2, BR3)", () => {
  test("AC2: all-tab holds ACTIVE and DISCONTINUE FG items, not others or deleted", async () => {
    await createFg("A", { status: "ACTIVE" });
    await createFg("B", { status: "DISCONTINUE" });
    await createFg("D", { is_others: true });
    await createFg("E", { deleted: true });

    const result = await list({ sort_by: "sku", sort_order: "asc" });

    expect(codes(result)).toEqual(["FSA-A", "FSA-B"]);
    expect(result.total).toBe(2);
  });

  test("AC3: hampers-tab holds hampers categories whatever is_others; all-tab skips an others hampers FG", async () => {
    await createFg("H", { category: "hampers", is_others: true });
    await createFg("H2", { category: "hampers", is_others: false });
    await createFg("K", { category: "parfum" });

    const hampers = await list({ tab: "hampers", sort_by: "sku", sort_order: "asc" });
    const all = await list({ tab: "all", sort_by: "sku", sort_order: "asc" });

    expect(codes(hampers)).toEqual(["FSA-H", "FSA-H2"]);
    expect(codes(all)).toEqual(["FSA-H2", "FSA-K"]);
  });
});

describe("window (BR4, BR5)", () => {
  test("AC4: without a period the window is 7 months ending at the latest closed period", async () => {
    const result = await list();

    expect(result.periods).toHaveLength(7);
    expect(result.periods[0]).toEqual({ year: 2026, month: 4 });
    expect(result.periods[6]).toEqual({ year: 2026, month: 10 });
  });

  test("AC5: an end after the latest closed period is a 422 ValidationError", async () => {
    const input = { start_year: 2026, start_month: 10, end_year: 2026, end_month: 11 };

    await expect(service.list(listQuery(input), NOW)).rejects.toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR" });
    await expect(service.summary(summaryQuery(input), NOW)).rejects.toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR" });
  });

  test("AC6: 24 months ending at the latest closed period is accepted", async () => {
    const result = await list({ start_year: 2024, start_month: 11, end_year: 2026, end_month: 10 });

    expect(result.periods).toHaveLength(24);
  });
});

describe("quantity and channels (BR1, BR6)", () => {
  test("AC1: a month sums every channel", async () => {
    const fg = await createFg("A");
    const x = await createChannel("X");
    const y = await createChannel("Y");
    await setIssuance(fg.id, x.id, 2026, 9, 100);
    await setIssuance(fg.id, y.id, 2026, 9, 50);

    const result = await list({ start_year: 2026, start_month: 9, end_year: 2026, end_month: 9 });

    expect(result.items[0]?.months).toEqual([{ year: 2026, month: 9, quantity: 150, percentage: null, trend: "UP" }]);
    expect(result.items[0]?.total_quantity).toBe(150);
  });

  test("AC7: a channel filter limits rows and totals; an FG without that channel shows 0", async () => {
    const a = await createFg("A");
    const b = await createFg("B");
    const x = await createChannel("X");
    const y = await createChannel("Y");
    await setIssuance(a.id, x.id, 2026, 9, 100);
    await setIssuance(a.id, y.id, 2026, 9, 50);
    await setIssuance(b.id, y.id, 2026, 9, 30);
    const period = { start_year: 2026, start_month: 9, end_year: 2026, end_month: 9, channel_codes: x.code };

    const rows = await list({ ...period, sort_by: "sku", sort_order: "asc" });
    const totals = await summary(period);

    expect(rows.items.map((item) => item.total_quantity)).toEqual([100, 0]);
    expect(totals.summary[0]?.quantity).toBe(100);
    expect(rows.query.channel_codes).toEqual([x.code]);
  });

  test("channel_codes with two of three channels sums those two and leaves the third out", async () => {
    const fg = await createFg("A");
    const x = await createChannel("X");
    const y = await createChannel("Y");
    const z = await createChannel("Z");
    await setIssuance(fg.id, x.id, 2026, 9, 100);
    await setIssuance(fg.id, y.id, 2026, 9, 50);
    await setIssuance(fg.id, z.id, 2026, 9, 7);
    const period = { start_year: 2026, start_month: 9, end_year: 2026, end_month: 9, channel_codes: `${x.code},${y.code}` };

    const rows = await list(period);
    const totals = await summary(period);

    expect(rows.items[0]?.total_quantity).toBe(150);
    expect(totals.summary[0]?.quantity).toBe(150);
    expect(rows.query.channel_codes).toEqual([x.code, y.code]);
  });

  test("without a channel filter an inactive channel still counts", async () => {
    const fg = await createFg("A");
    const off = await createChannel("OFF", { is_active: false });
    await setIssuance(fg.id, off.id, 2026, 9, 40);

    const result = await list({ start_year: 2026, start_month: 9, end_year: 2026, end_month: 9 });

    expect(result.items[0]?.total_quantity).toBe(40);
  });

  test("AC8: an unknown channel code is a 422 ValidationError", async () => {
    await createChannel("X");

    await expect(service.list(listQuery({ channel_codes: "FSA_X,NOPE" }), NOW)).rejects.toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR" });
    await expect(service.summary(summaryQuery({ channel_codes: "NOPE" }), NOW)).rejects.toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR" });
  });

  test("channels lists every channel with code, name, and active flag", async () => {
    await createChannel("X");
    await createChannel("OFF", { is_active: false });

    const result = ResponseSalesAnalyticsChannelListSchema.parse(await service.channels());

    expect(result).toEqual(expect.arrayContaining([
      { code: "FSA_X", name: "FSA Channel X", is_active: true },
      { code: "FSA_OFF", name: "FSA Channel OFF", is_active: false },
    ]));
  });
});

describe("MoM (BR7) and total column (BR9)", () => {
  test("AC9: previous month 0 gives null percentage and trend UP; a drop is rounded to one decimal", async () => {
    const fg = await createFg("A");
    const x = await createChannel("X");
    await setIssuance(fg.id, x.id, 2026, 9, 400);
    await setIssuance(fg.id, x.id, 2026, 10, 380);

    const result = await list(SEP_OCT);

    expect(result.items[0]?.months).toEqual([
      { year: 2026, month: 9, quantity: 400, percentage: null, trend: "UP" },
      { year: 2026, month: 10, quantity: 380, percentage: -5, trend: "DOWN" },
    ]);
  });

  test("AC10: equal months give 0 percent and STABLE; the month before the window feeds the first MoM", async () => {
    const fg = await createFg("A");
    const x = await createChannel("X");
    await setIssuance(fg.id, x.id, 2026, 8, 200);
    await setIssuance(fg.id, x.id, 2026, 9, 200);

    const result = await list({ start_year: 2026, start_month: 9, end_year: 2026, end_month: 9 });

    expect(result.items[0]?.months[0]).toEqual({ year: 2026, month: 9, quantity: 200, percentage: 0, trend: "STABLE" });
  });

  test("percentage keeps one decimal (1 of 3 is +33.3)", async () => {
    const fg = await createFg("A");
    const x = await createChannel("X");
    await setIssuance(fg.id, x.id, 2026, 9, 3);
    await setIssuance(fg.id, x.id, 2026, 10, 4);

    const result = await list(SEP_OCT);

    expect(result.items[0]?.months[1]).toMatchObject({ percentage: 33.3, trend: "UP" });
  });

  test("AC12: the total column sums the window months only", async () => {
    const fg = await createFg("A");
    const x = await createChannel("X");
    await setIssuance(fg.id, x.id, 2026, 8, 50);
    await setIssuance(fg.id, x.id, 2026, 9, 400);
    await setIssuance(fg.id, x.id, 2026, 10, 380);

    const result = await list(SEP_OCT);

    expect(result.items[0]?.total_quantity).toBe(780);
  });
});

describe("summary (BR8)", () => {
  test("AC11: the monthly total ignores search; the list does not", async () => {
    const a = await createFg("A", { name: "FSA Alpha" });
    const b = await createFg("B", { name: "FSA Beta" });
    const x = await createChannel("X");
    await setIssuance(a.id, x.id, 2026, 9, 100);
    await setIssuance(a.id, x.id, 2026, 10, 100);
    await setIssuance(b.id, x.id, 2026, 10, 200);

    const searched = await list({ ...SEP_OCT, search: "Alpha" });
    const totals = await summary(SEP_OCT);

    expect(codes(searched)).toEqual(["FSA-A"]);
    expect(totals.summary[1]).toEqual({ year: 2026, month: 10, quantity: 300, previous_quantity: 100, difference: 200, percentage: 200, trend: "UP" });
    expect(totals.periods).toEqual([{ year: 2026, month: 9 }, { year: 2026, month: 10 }]);
  });

  test("a previous month of 0 gives a null percentage", async () => {
    const fg = await createFg("A");
    const x = await createChannel("X");
    await setIssuance(fg.id, x.id, 2026, 9, 10);

    const totals = await summary({ start_year: 2026, start_month: 9, end_year: 2026, end_month: 9 });

    expect(totals.summary[0]).toEqual({ year: 2026, month: 9, quantity: 10, previous_quantity: 0, difference: 10, percentage: null, trend: "UP" });
  });

  test("totals follow the tab scope", async () => {
    const parfum = await createFg("K", { category: "parfum" });
    const hampers = await createFg("H", { category: "hampers", is_others: true });
    const x = await createChannel("X");
    await setIssuance(parfum.id, x.id, 2026, 9, 10);
    await setIssuance(hampers.id, x.id, 2026, 9, 70);
    const period = { start_year: 2026, start_month: 9, end_year: 2026, end_month: 9 };

    const hampersTotals = await summary({ ...period, tab: "hampers" });
    const allTotals = await summary({ ...period, tab: "all" });

    expect(hampersTotals.summary[0]?.quantity).toBe(70);
    expect(allTotals.summary[0]?.quantity).toBe(10);
  });
});

describe("sort and search (BR10)", () => {
  test("AC13: default sort is total descending; name ascending overrides it", async () => {
    const a = await createFg("A", { name: "FSA Alpha" });
    const b = await createFg("B", { name: "FSA Beta" });
    const x = await createChannel("X");
    await setIssuance(a.id, x.id, 2026, 10, 780);
    await setIssuance(b.id, x.id, 2026, 10, 900);

    const byTotal = await list(SEP_OCT);
    const byName = await list({ ...SEP_OCT, sort_by: "name", sort_order: "asc" });
    const byNameDesc = await list({ ...SEP_OCT, sort_by: "name", sort_order: "desc" });

    expect(codes(byTotal)).toEqual(["FSA-B", "FSA-A"]);
    expect(codes(byName)).toEqual(["FSA-A", "FSA-B"]);
    expect(codes(byNameDesc)).toEqual(["FSA-B", "FSA-A"]);
  });

  test("equal totals fall back to name, then code", async () => {
    await createFg("C", { name: "FSA Same" });
    await createFg("A", { name: "FSA Same" });
    await createFg("B", { name: "FSA Aardvark" });

    const result = await list(SEP_OCT);

    expect(codes(result)).toEqual(["FSA-B", "FSA-A", "FSA-C"]);
  });

  test("search matches name or code, case-insensitive, and treats % and _ as plain text", async () => {
    await createFg("A", { name: "FSA Rose 100%" });
    await createFg("B", { name: "FSA Musk" });

    expect(codes(await list({ search: "rose" }))).toEqual(["FSA-A"]);
    expect(codes(await list({ search: "fsa-b" }))).toEqual(["FSA-B"]);
    expect(codes(await list({ search: "100%" }))).toEqual(["FSA-A"]);
    expect(codes(await list({ search: "%" }))).toEqual(["FSA-A"]);
    expect(codes(await list({ search: "FSA_B" }))).toEqual([]);
  });
});

describe("paging (BR11)", () => {
  test("AC15: page 2 of 30 FG shows 5 rows; totals do not change with the page", async () => {
    const x = await createChannel("X");
    for (let index = 1; index <= 30; index += 1) {
      const key = String(index).padStart(2, "0");
      const fg = await createFg(key, { name: `FSA Row ${key}` });
      await setIssuance(fg.id, x.id, 2026, 10, index);
    }

    const page1 = await list({ ...SEP_OCT, page: 1, take: 25 });
    const page2 = await list({ ...SEP_OCT, page: 2, take: 25 });
    const beyond = await list({ ...SEP_OCT, page: 9, take: 25 });
    const totals = await summary(SEP_OCT);

    expect(page1.items).toHaveLength(25);
    expect(page2.items).toHaveLength(5);
    expect(page2.total).toBe(30);
    expect(page2.items[0]?.sku).toBe("FSA-05");
    expect(beyond).toMatchObject({ items: [], total: 30, page: 9, take: 25 });
    expect(totals.summary[1]?.quantity).toBe(465);
  });
});

describe("row labels", () => {
  test("a row carries item_id, sku, name, and the category, size, and unit names; size defaults to the fixture size", async () => {
    const a = await createFg("A", { category: "parfum", size: 50 });
    await createFg("B", { category: "hampers" });

    const result = await list({ sort_by: "sku", sort_order: "asc" });

    expect(result.items[0]).toEqual(expect.objectContaining({ item_id: a.id, sku: "FSA-A", name: "FSA FG A", category_name: "Parfum", size: 50, unit_name: "PCS" }));
    expect(result.items[1]).toMatchObject({ sku: "FSA-B", category_name: "Hampers Lebaran", size: 9901 });
    expect(Object.keys(result.items[0] ?? {})).not.toContain("fg_slug");
  });
});

describe("FG item issuance (BR10, BR17)", () => {
  test("AC14: an FG item with issuance 120 in 2026-10 shows 120", async () => {
    const a = await createFg("A");
    const x = await createChannel("X");
    await setIssuance(a.id, x.id, 2026, 10, 120);

    const result = await list({ start_year: 2026, start_month: 10, end_year: 2026, end_month: 10 });

    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({ item_id: a.id, sku: "FSA-A", total_quantity: 120 });
    expect(result.items[0]?.months[0]).toMatchObject({ year: 2026, month: 10, quantity: 120 });
  });

  test("an RM item never shows, and its issuance does not reach the totals", async () => {
    const rm = await createFg("R", { type: "RM" });
    const fg = await createFg("A");
    const x = await createChannel("X");
    await setIssuance(rm.id, x.id, 2026, 10, 500, "RM");
    await setIssuance(fg.id, x.id, 2026, 10, 120);
    const period = { start_year: 2026, start_month: 10, end_year: 2026, end_month: 10 };

    const result = await list(period);
    const totals = await summary(period);

    expect(codes(result)).toEqual(["FSA-A"]);
    expect(totals.summary[0]?.quantity).toBe(120);
  });

  test("AC19c: the Hampers tab shows only the item in a hampers-% item category", async () => {
    const a = await createFg("A", { category: "hampers" });
    const b = await createFg("B", { category: "parfum" });
    const x = await createChannel("X");
    await setIssuance(a.id, x.id, 2026, 10, 30);
    await setIssuance(b.id, x.id, 2026, 10, 40);
    const period = { start_year: 2026, start_month: 10, end_year: 2026, end_month: 10 };

    const hampers = await list({ ...period, tab: "hampers" });
    const hampersTotals = await summary({ ...period, tab: "hampers" });

    expect(codes(hampers)).toEqual(["FSA-A"]);
    expect(hampersTotals.summary[0]?.quantity).toBe(30);
  });
});

describe("paging bounds (security F1)", () => {
  test("a page inside the window but past the data returns an empty page with the real total, not a 500", async () => {
    await createFg("A");
    await createFg("B");

    const result = await list({ page: 100, take: 100 });

    expect(result.items).toEqual([]);
    expect(result.total).toBe(2);
  });

  test("the largest page the contract accepts (list window) returns an empty page with the real total", async () => {
    await createFg("A");
    await createFg("B");

    const result = await list({ page: maxListPage(100), take: 100 });

    expect(result.items).toEqual([]);
    expect(result.total).toBe(2);
    expect(result.page).toBe(100);
  });

  test("a page past the list window is rejected by the contract (AB1)", () => {
    expect(() => listQuery({ page: 101, take: 100 })).toThrow(
      expect.objectContaining({ issues: expect.arrayContaining([expect.objectContaining({ path: ["page"] })]) }),
    );
  });
});
