import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../setup.js";
import {
  RequestSalesAnalyticsReportSchema,
  ResponseSalesAnalyticsReportSchema,
  SalesAnalyticsReportColumnSchema,
} from "@erp/shared/forecast/sales-analytics/sales-analytics.schema";
import * as reportService from "../../../modules/application/forecast/sales-analytics/sales-analytics.report.service.js";
import { ACTOR, NOW, cleanupSalesAnalytics, createChannel, createFg, insertBulkFg, setIssuance } from "./sales-analytics.fixtures.js";

const BASE = "/api/app/forecast/sales-analytics/report";
const WINDOW = { start_year: 2026, start_month: 1, end_year: 2026, end_month: 2 };

let noPermToken: string;
let readToken: string;

beforeAll(async () => {
  const token = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: ACTOR });
  noPermToken = await token([]);
  readToken = await token(["forecast:read"]);
});
beforeEach(cleanupSalesAnalytics);
afterEach(cleanupSalesAnalytics);

const post = (path: string, token: string | undefined, body: object | string) =>
  app.request(`${BASE}${path}`, {
    method: "POST",
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const logCount = (text: string) => prisma.loggingActivity.count({ where: { email: ACTOR, description: { contains: text } } });
// Parse through the real contract, as the route does.
const request = (input: Record<string, unknown>) => RequestSalesAnalyticsReportSchema.parse(input);
const bytes = (buffer: Buffer) => buffer.toString("utf8");

async function seedHampers() {
  const x = await createChannel("X");
  const y = await createChannel("Y");
  const h1 = await createFg("H1", { category: "hampers", name: "FSA Hampers One" });
  const h2 = await createFg("H2", { category: "hampers", is_others: true, name: "FSA Hampers Two" });
  await createFg("K", { category: "parfum" });
  await setIssuance(h1.id, x.id, 2026, 1, 10);
  await setIssuance(h1.id, x.id, 2026, 2, 15);
  await setIssuance(h1.id, y.id, 2026, 1, 5);
  await setIssuance(h2.id, y.id, 2026, 2, 7);
  return { x, y, h1, h2 };
}

describe("service: table report rows", () => {
  test("default columns: fixed keys, then qty and MoM per period, then total; total_row follows the BR8 totals", async () => {
    const { x } = await seedHampers();

    const report = ResponseSalesAnalyticsReportSchema.parse(
      await reportService.reportRows(request({ scope: "ALL", query: { tab: "hampers", ...WINDOW, channel_codes: x.code } }), NOW),
    );

    expect(report.columns.map((column) => column.key)).toEqual([
      "fg_code", "fg_name", "category_name", "fg_size", "unit_name",
      "qty_2026_01", "mom_2026_01", "qty_2026_02", "mom_2026_02", "total_quantity",
    ]);
    expect(report.periods).toEqual([{ year: 2026, month: 1 }, { year: 2026, month: 2 }]);
    expect(report.total).toBe(2);
    expect(report.rows[0]).toMatchObject({ fg_code: "FSA-H1", qty_2026_01: 10, mom_2026_01: null, qty_2026_02: 15, mom_2026_02: 50, total_quantity: 25 });
    expect(report.rows[1]).toMatchObject({ fg_code: "FSA-H2", total_quantity: 0 });
    expect(report.total_row).toMatchObject({ fg_code: "TOTAL ALL HAMPERS", fg_name: null, qty_2026_01: 10, mom_2026_01: null, qty_2026_02: 15, mom_2026_02: 50, total_quantity: 25 });
  });

  test("the all-tab total row is labelled TOTAL ALL FG", async () => {
    await seedHampers();

    const report = await reportService.reportRows(request({ scope: "ALL", query: { tab: "all", ...WINDOW } }), NOW);

    expect(report.total_row.fg_code).toBe("TOTAL ALL FG");
  });

  test("a columns subset keeps its order and projects rows and total_row", async () => {
    await seedHampers();

    const report = await reportService.reportRows(
      request({ scope: "ALL", query: { tab: "hampers", ...WINDOW, search: "One" }, columns: ["total_quantity", "fg_code", "qty_2026_02"] }),
      NOW,
    );

    expect(report.columns.map((column) => column.key)).toEqual(["total_quantity", "fg_code", "qty_2026_02"]);
    expect(Object.keys(report.rows[0] ?? {}).sort()).toEqual(["fg_code", "qty_2026_02", "total_quantity"]);
    expect(Object.keys(report.total_row).sort()).toEqual(["fg_code", "qty_2026_02", "total_quantity"]);
    expect(report.total).toBe(1);
  });

  test("a period column outside the resolved window is 400", async () => {
    await seedHampers();

    await expect(
      reportService.reportRows(request({ scope: "ALL", query: { ...WINDOW }, columns: ["qty_2026_03"] }), NOW),
    ).rejects.toMatchObject({ statusCode: 400, code: "BAD_REQUEST" });
    await expect(
      reportService.reportRows(request({ scope: "ALL", query: { ...WINDOW }, columns: ["mom_2025_12"] }), NOW),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  test("SELECTED returns only the named FG in query order; the total row stays the whole tab", async () => {
    const { h1, h2, y } = await seedHampers();
    const h3 = await createFg("H3", { category: "hampers", name: "FSA Hampers Three" });
    await setIssuance(h3.id, y.id, 2026, 1, 100);

    const report = await reportService.reportRows(
      request({ scope: "SELECTED", selected_ids: [h1.slug, h2.slug], query: { tab: "hampers", ...WINDOW, sort_by: "fg_code", sort_order: "desc" } }),
      NOW,
    );

    expect(report.rows.map((row) => row.fg_code)).toEqual(["FSA-H2", "FSA-H1"]);
    expect(report.total).toBe(2);
    expect(report.total_row.total_quantity).toBe(137);
  });

  test("AB4: SELECTED with a deleted, PENDING, out-of-tab, or unknown slug is 409", async () => {
    const { h1 } = await seedHampers();
    const deleted = await createFg("DEL", { category: "hampers", deleted: true });
    const pending = await createFg("PEN", { category: "hampers", status: "PENDING" });
    const parfum = await createFg("K2", { category: "parfum" });

    for (const slug of [deleted.slug, pending.slug, parfum.slug, "fsa-no-such-fg"]) {
      await expect(
        reportService.reportRows(request({ scope: "SELECTED", selected_ids: [h1.slug, slug], query: { tab: "hampers", ...WINDOW } }), NOW),
      ).rejects.toMatchObject({ statusCode: 409, code: "CONFLICT" });
    }
  });

  test("AB4: SELECTED respects the search filter", async () => {
    const { h1, h2 } = await seedHampers();

    await expect(
      reportService.reportRows(request({ scope: "SELECTED", selected_ids: [h1.slug, h2.slug], query: { tab: "hampers", ...WINDOW, search: "One" } }), NOW),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  test("an end after the latest closed period is 422; an unknown channel is 422", async () => {
    await expect(
      reportService.reportRows(request({ scope: "ALL", query: { start_year: 2026, start_month: 10, end_year: 2026, end_month: 11 } }), NOW),
    ).rejects.toMatchObject({ statusCode: 422 });
    await expect(
      reportService.reportRows(request({ scope: "ALL", query: { channel_codes: "NOPE" } }), NOW),
    ).rejects.toMatchObject({ statusCode: 422 });
  });
});

describe("service: CSV", () => {
  test("BOM, CRLF, labels, FG rows, and TOTAL ALL as the last line (empty cell for a null MoM)", async () => {
    const { x } = await seedHampers();

    const text = bytes(await reportService.reportCsv(request({ scope: "ALL", query: { tab: "hampers", ...WINDOW, channel_codes: x.code } }), NOW));

    expect(text.startsWith("﻿")).toBe(true);
    expect(text.endsWith("\r\n")).toBe(true);
    const lines = text.slice(1).split("\r\n").filter((line) => line !== "");
    expect(lines[0]).toBe("Kode FG,Nama FG,Kategori,Ukuran,Satuan,Qty 2026-01,MoM 2026-01 (%),Qty 2026-02,MoM 2026-02 (%),Total");
    expect(lines[1]).toBe("FSA-H1,FSA Hampers One,Hampers Lebaran,,,10,,15,50,25");
    expect(lines[2]).toBe("FSA-H2,FSA Hampers Two,Hampers Lebaran,,,0,,0,,0");
    expect(lines[lines.length - 1]).toBe("TOTAL ALL HAMPERS,,,,,10,,15,50,25");
    expect(lines).toHaveLength(4);
  });

  test("S18: a negative MoM is written as a plain number, not quote-prefixed", async () => {
    const fg = await createFg("N1");
    const x = await createChannel("X");
    await setIssuance(fg.id, x.id, 2026, 1, 20);
    await setIssuance(fg.id, x.id, 2026, 2, 19);

    const text = bytes(await reportService.reportCsv(request({ scope: "ALL", query: { ...WINDOW, search: "FSA-N1" }, columns: ["fg_code", "mom_2026_02"] }), NOW));

    expect(text).toContain("FSA-N1,-5\r\n");
    expect(text).not.toContain("'-5");
  });

  test("S18: a text cell that starts with a formula character is prefixed with a quote; commas and quotes are escaped", async () => {
    await createFg("F1", { name: '=HYPERLINK("x")' });
    await createFg("F2", { name: "FSA Rose, Oud" });

    const text = bytes(await reportService.reportCsv(request({ scope: "ALL", query: { ...WINDOW, search: "FSA-F" }, columns: ["fg_code", "fg_name"] }), NOW));

    expect(text).toContain(`FSA-F1,"'=HYPERLINK(""x"")"`);
    expect(text).toContain('FSA-F2,"FSA Rose, Oud"');
  });
});

describe("service: report cap (S18, AB2)", () => {
  test("more than 50,000 FG rows is 400 before any row is read", async () => {
    await insertBulkFg(50_001);

    await expect(reportService.reportRows(request({ scope: "ALL", query: { tab: "all", ...WINDOW } }), NOW)).rejects.toMatchObject({ statusCode: 400, code: "BAD_REQUEST" });
    await expect(reportService.reportCsv(request({ scope: "ALL", query: { tab: "all", ...WINDOW } }), NOW)).rejects.toMatchObject({ statusCode: 400 });
  }, 120_000);
});

describe("routes: 401, 403, validation", () => {
  const csvBody = { scope: "ALL", query: { ...WINDOW } };

  test("both report routes return 401 without a token", async () => {
    const responses = await Promise.all([post("/csv", undefined, csvBody), post("/print", undefined, csvBody)]);

    expect(responses.map((response) => response.status)).toEqual([401, 401]);
  });

  test("both report routes return 403 without forecast:read, and write no activity log", async () => {
    const responses = await Promise.all([post("/csv", noPermToken, csvBody), post("/print", noPermToken, csvBody)]);

    expect(responses.map((response) => response.status)).toEqual([403, 403]);
    expect(await logCount("Report Sales Analytics")).toBe(0);
  });

  test("422 for an unknown column, an unknown body key, paging fields, and duplicate columns; no log", async () => {
    const bodies = [
      { scope: "ALL", columns: ["price"] },
      { scope: "ALL", extra: 1 },
      { scope: "ALL", query: { page: 2 } },
      { scope: "ALL", columns: ["fg_code", "fg_code"] },
      { scope: "SELECTED", selected_ids: [] },
      { scope: "ALL", query: { sort_by: "price" } },
    ];

    for (const body of bodies) {
      expect((await post("/csv", readToken, body)).status).toBe(422);
      expect((await post("/print", readToken, body)).status).toBe(422);
    }
    expect(await logCount("Report Sales Analytics")).toBe(0);
  });

  test("422 for an end after the latest closed period (service check)", async () => {
    const body = { scope: "ALL", query: { start_year: 2099, start_month: 11, end_year: 2099, end_month: 12 } };

    expect((await post("/csv", readToken, body)).status).toBe(422);
    expect((await post("/print", readToken, body)).status).toBe(422);
  });

  test("400 for a period column outside the window", async () => {
    const body = { scope: "ALL", query: { ...WINDOW }, columns: ["qty_2026_05"] };

    expect((await post("/csv", readToken, body)).status).toBe(400);
    expect((await post("/print", readToken, body)).status).toBe(400);
  });

  test("409 for a SELECTED slug outside the tab", async () => {
    await seedHampers();
    const parfum = await createFg("K3", { category: "parfum" });
    const body = { scope: "SELECTED", selected_ids: [parfum.slug], query: { tab: "hampers", ...WINDOW } };

    expect((await post("/csv", readToken, body)).status).toBe(409);
    expect((await post("/print", readToken, body)).status).toBe(409);
    expect(await logCount("Report Sales Analytics")).toBe(0);
  });

  test("400 over the 50,000 row cap", async () => {
    await insertBulkFg(50_001);

    expect((await post("/csv", readToken, csvBody)).status).toBe(400);
    expect((await post("/print", readToken, csvBody)).status).toBe(400);
  }, 120_000);

  test("413 for a body over 16 MiB, before validation", async () => {
    const huge = JSON.stringify({ scope: "ALL", pad: "x".repeat(17 * 1024 * 1024) });

    expect((await post("/csv", readToken, huge)).status).toBe(413);
    expect((await post("/print", readToken, huge)).status).toBe(413);
  });
});

describe("routes: success and activity log", () => {
  test("AC16: CSV of the hampers tab on channel X; TOTAL ALL equals the summary; one activity log row", async () => {
    const { x } = await seedHampers();
    const body = { scope: "ALL", query: { tab: "hampers", ...WINDOW, channel_codes: x.code } };

    const response = await post("/csv", readToken, body);

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("text/csv; charset=utf-8");
    const lines = (await response.text()).replace("﻿", "").split("\r\n").filter((line) => line !== "");
    expect(lines.map((line) => line.split(",")[0])).toEqual(["Kode FG", "FSA-H1", "FSA-H2", "TOTAL ALL HAMPERS"]);
    expect(lines[lines.length - 1]).toBe("TOTAL ALL HAMPERS,,,,,10,,15,50,25");

    const summary = (await (await app.request(`/api/app/forecast/sales-analytics/summary?tab=hampers&start_year=2026&start_month=1&end_year=2026&end_month=2&channel_codes=${x.code}`, { headers: { Authorization: `Bearer ${readToken}` } })).json()) as { data: { summary: Array<{ quantity: number }> } };
    expect(summary.data.summary.map((item) => item.quantity)).toEqual([10, 15]);
    expect(await logCount("Report Sales Analytics: csv")).toBe(1);
  });

  test("print returns rows and total_row outside rows; one activity log row; metadata only", async () => {
    await seedHampers();
    const body = { scope: "ALL", query: { tab: "hampers", ...WINDOW }, columns: ["fg_code", "total_quantity"] };

    const response = await post("/print", readToken, body);

    expect(response.status).toBe(200);
    const data = ResponseSalesAnalyticsReportSchema.parse(((await response.json()) as { data: unknown }).data);
    expect(data.rows.map((row) => row.fg_code)).toEqual(["FSA-H1", "FSA-H2"]);
    expect(data.total).toBe(2);
    expect(data.total_row).toEqual({ fg_code: "TOTAL ALL HAMPERS", total_quantity: 37 });
    expect(await logCount("Report Sales Analytics: print")).toBe(1);
    const log = await prisma.loggingActivity.findFirst({ where: { email: ACTOR, description: { contains: "Report Sales Analytics: print" } } });
    expect(log?.description).toContain("tab=hampers");
    expect(log?.description).not.toContain("FSA-H1");
  });

  test("column keys are validated by the shared schema", () => {
    expect(SalesAnalyticsReportColumnSchema.safeParse("qty_2026_01").success).toBe(true);
    expect(SalesAnalyticsReportColumnSchema.safeParse("price").success).toBe(false);
  });
});
