import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
    RequestItemStockReportSchema,
    RequestItemStockSummaryReportSchema,
    type ResponseItemStockReportDTO,
} from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import { ItemStockRouteSearchSchema } from "@/features/warehouse/item-stock/stock/stock-state";
import {
    REPORT_RATE_LIMIT_MESSAGE,
    daftarReportBody,
    summaryReportBody,
    summaryReportColumns,
    withReportRateLimitText,
} from "@/features/warehouse/item-stock/stock/stock-report";
import { ApiClientError } from "@/lib/api";
import { renderTableReport } from "@/lib/utils/table-report";

// The report body comes from the URL state of the screen and the columns the table shows (BR36).
// The clock is pinned: the default month of the screen reads the current Asia/Jakarta month (L183).
beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-30T05:00:00Z"));
});

afterEach(() => {
    vi.useRealTimers();
});

describe("daftarReportBody", () => {
    it("carries the search, the filter, and the visible columns in table order, with no month (AC49, BR5)", () => {
        const search = ItemStockRouteSearchSchema.parse({
            search: "GOR",
            location_slug: "gfg-sby",
            stock_condition: "GOOD",
            sortBy: "sku",
            sortOrder: "asc",
        });

        const body = daftarReportBody(search, ["total_qty", "sku", "location-gfg-sby", "good_qty", "name"]);

        expect(body).toEqual({
            query: {
                search: "GOR",
                location_slug: "gfg-sby",
                stock_condition: "GOOD",
                sortBy: "sku",
                sortOrder: "asc",
            },
            columns: ["total_qty", "sku", "location_gfg-sby", "good_qty", "name"],
        });
        expect(RequestItemStockReportSchema.parse(body)).toEqual(body);
    });

    it("sends the Gudang Reject Dipesan and the Gudang Return Saldo and Dipesan columns when they are visible (AC142)", () => {
        const search = ItemStockRouteSearchSchema.parse({});

        const body = daftarReportBody(search, ["sku", "reject", "reject_qty", "reject_reserved_qty", "return", "return_qty", "return_reserved_qty", "total_qty", "actions"]);

        expect(body.columns).toEqual(["sku", "reject_qty", "reject_reserved_qty", "return_qty", "return_reserved_qty", "total_qty"]);
        expect(RequestItemStockReportSchema.parse(body)).toEqual(body);
    });

    it("leaves out a hidden Gudang Return column", () => {
        const body = daftarReportBody(ItemStockRouteSearchSchema.parse({}), ["sku", "reject_qty", "return_qty"]);

        expect(body.columns).toEqual(["sku", "reject_qty", "return_qty"]);
    });

    it("leaves out the window, the tab, the months, and the columns the table does not report", () => {
        const search = ItemStockRouteSearchSchema.parse({ period_month: "2026-11", page: 3, take: 10, tab: "daftar" });

        const body = daftarReportBody(search, ["sku", "actions"]);

        expect(body).toEqual({
            query: { sortBy: "group", sortOrder: "asc" },
            columns: ["sku"],
        });
        expect(body.query).not.toHaveProperty("period_month");
    });
});

describe("summaryReportColumns", () => {
    it("keeps the fixed columns of the movement report in table order (BR7)", () => {
        expect(summaryReportColumns(["closing", "sku", "name", "opening", "in", "out", "available"]))
            .toEqual(["closing", "sku", "name", "opening", "in", "out", "available"]);
    });

    it("leaves out a column that is not a report column", () => {
        expect(summaryReportColumns(["sku", "actions", "month-2026-11", "closing"])).toEqual(["sku", "closing"]);
    });
});

describe("summaryReportBody", () => {
    it("carries the range, the search, and the visible columns in table order (AC14)", () => {
        const search = ItemStockRouteSearchSchema.parse({
            tab: "ringkasan",
            search: "GOR",
            period_month: "2026-10",
            period_month_to: "2026-11",
            sortBy: "sku",
            sortOrder: "asc",
        });

        const body = summaryReportBody(search, ["closing", "sku", "name", "opening", "in", "out", "available"]);

        expect(body).toEqual({
            query: { search: "GOR", period_month: "2026-10", period_month_to: "2026-11", sortBy: "sku", sortOrder: "asc" },
            columns: ["closing", "sku", "name", "opening", "in", "out", "available"],
        });
        expect(RequestItemStockSummaryReportSchema.parse(body)).toEqual(body);
    });

    it("uses the current month for both ends when the URL has no range (ui.md → URL state)", () => {
        const search = ItemStockRouteSearchSchema.parse({ tab: "ringkasan" });

        const body = summaryReportBody(search, ["sku"]);

        expect(body.query).toMatchObject({ period_month: "2026-11", period_month_to: "2026-11" });
    });

    it("keeps the Ringkasan sort to SKU or name, as the screen does", () => {
        const search = ItemStockRouteSearchSchema.parse({ tab: "ringkasan", period_month: "2026-11", sortBy: "total_qty" });

        const body = summaryReportBody(search, ["sku"]);

        expect(body.query?.sortBy).toBe("sku");
    });
});

describe("withReportRateLimitText", () => {
    it("shows the report rate-limit text for a 429, whatever the server message (AC54)", async () => {
        const refused = withReportRateLimitText(() => Promise.reject(new ApiClientError(429, "Too many requests")));

        await expect(refused).rejects.toMatchObject({ status: 429, message: REPORT_RATE_LIMIT_MESSAGE });
        expect(REPORT_RATE_LIMIT_MESSAGE).toBe("Terlalu banyak permintaan laporan. Tunggu sebentar, lalu coba lagi.");
    });

    it("keeps the server text of any other error (AC51)", async () => {
        const error = new ApiClientError(400, "Data terlalu besar. Persempit filter; maksimal 50.000 baris.");

        await expect(withReportRateLimitText(() => Promise.reject(error))).rejects.toBe(error);
    });

    it("returns the answer of a call that succeeds", async () => {
        await expect(withReportRateLimitText(async () => 7)).resolves.toBe(7);
    });
});

describe("print HTML of an item stock report", () => {
    it("escapes an item name and keeps a formula cell as plain text", () => {
        const report: ResponseItemStockReportDTO = {
            title: "Stok FG Item",
            columns: [{ key: "sku", label: "SKU" }, { key: "name", label: "Nama" }],
            rows: [{ sku: "GOR-30", name: "<img src=x>" }, { sku: "=SUM(A1)", name: "Tas" }],
            total: 2,
        };

        const html = renderTableReport(report);

        expect(html).toContain("&lt;img src=x&gt;");
        expect(html).not.toContain("<img src=x>");
        expect(html).toContain(">=SUM(A1)</td>");
    });
});
