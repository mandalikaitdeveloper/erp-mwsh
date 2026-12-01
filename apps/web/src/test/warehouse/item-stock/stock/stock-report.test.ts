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
    heldPeriodsOf,
    summaryReportBody,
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
    it("carries the search, the month, the filter, and the visible columns in table order (AC49)", () => {
        const search = ItemStockRouteSearchSchema.parse({
            search: "GOR",
            period_month: "2026-11",
            location_slug: "gfg-sby",
            stock_condition: "GOOD",
            sortBy: "sku",
            sortOrder: "asc",
        });

        const body = daftarReportBody(search, ["total_qty", "sku", "location-gfg-sby", "good_qty", "name"]);

        expect(body).toEqual({
            query: {
                search: "GOR",
                period_month: "2026-11",
                location_slug: "gfg-sby",
                stock_condition: "GOOD",
                sortBy: "sku",
                sortOrder: "asc",
            },
            columns: ["total_qty", "sku", "location_gfg-sby", "good_qty", "name"],
        });
        expect(RequestItemStockReportSchema.parse(body)).toEqual(body);
    });

    it("leaves out the window, the tab, and the columns the table does not report", () => {
        const search = ItemStockRouteSearchSchema.parse({ period_month: "2026-11", page: 3, take: 10, tab: "daftar" });

        const body = daftarReportBody(search, ["sku", "actions"]);

        expect(body).toEqual({
            query: { period_month: "2026-11", sortBy: "sku", sortOrder: "asc" },
            columns: ["sku"],
        });
    });

    it("uses the current month when the URL has no month", () => {
        const search = ItemStockRouteSearchSchema.parse({});

        const body = daftarReportBody(search, ["sku"]);

        expect(body.query?.period_month).toBe("2026-11");
    });
});

describe("summaryReportBody", () => {
    it("carries the range, the search, and the month columns in table order (AC55, AC61)", () => {
        const search = ItemStockRouteSearchSchema.parse({
            tab: "ringkasan",
            search: "GOR",
            period_month: "2026-10",
            period_month_to: "2026-11",
            sortBy: "sku",
            sortOrder: "asc",
        });

        const body = summaryReportBody(search, ["month-2026-11", "sku", "name", "month-2026-10"], ["2026-11"]);

        expect(body).toEqual({
            query: { search: "GOR", period_month: "2026-10", period_month_to: "2026-11", sortBy: "sku", sortOrder: "asc" },
            columns: [
                "period_2026-11_total", "period_2026-11_available", "period_2026-11_good", "period_2026-11_hold", "period_2026-11_reject",
                "sku",
                "name",
                "period_2026-10_total", "period_2026-10_available", "period_2026-10_good", "period_2026-10_reject",
            ],
        });
        expect(RequestItemStockSummaryReportSchema.parse(body)).toEqual(body);
    });

    it("keeps the Ringkasan sort to SKU or name, as the screen does", () => {
        const search = ItemStockRouteSearchSchema.parse({ tab: "ringkasan", period_month: "2026-11", sortBy: "total_qty" });

        const body = summaryReportBody(search, ["sku"], []);

        expect(body.query?.sortBy).toBe("sku");
    });

    it("leaves out the Hold column of every month when no loaded row holds some (AC55)", () => {
        const search = ItemStockRouteSearchSchema.parse({ tab: "ringkasan", period_month: "2026-10", period_month_to: "2026-10" });

        const body = summaryReportBody(search, ["month-2026-10"], []);

        expect(body.columns).toEqual(["period_2026-10_total", "period_2026-10_available", "period_2026-10_good", "period_2026-10_reject"]);
    });
});

describe("heldPeriodsOf", () => {
    const month = (period_month: string, hold_qty: number) => ({ period_month, total_qty: 1, available_qty: 1, good_qty: 1, hold_qty, reject_qty: 0 });

    it("gives each month where a row holds some, once", () => {
        const rows = [
            { item_id: "a", sku: "A", name: "A", months: [month("2026-10", 0), month("2026-11", 2)] },
            { item_id: "b", sku: "B", name: "B", months: [month("2026-11", 1), month("2026-12", 0)] },
        ];

        expect(heldPeriodsOf(rows)).toEqual(["2026-11"]);
    });

    it("gives nothing when no row holds", () => {
        expect(heldPeriodsOf([{ item_id: "a", sku: "A", name: "A", months: [month("2026-10", 0)] }])).toEqual([]);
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
