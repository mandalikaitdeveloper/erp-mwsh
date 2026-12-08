import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn(), apiFetchBlob: vi.fn() }));

import { apiFetch, apiFetchBlob } from "@/lib/api";
import * as salesAnalyticsService from "@/features/forecast/sales-analytics/sales-analytics.service";

const apiFetchMock = vi.mocked(apiFetch);
const apiFetchBlobMock = vi.mocked(apiFetchBlob);

afterEach(() => vi.resetAllMocks());

const ITEM_AURORA = "33333333-3333-4333-8333-333333333333";

describe("forecast sales analytics service transport", () => {
    it("lists the FG with the tab, period, channels, search, sort, and paging as query params", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 2, take: 50, query: {}, periods: [] });

        await salesAnalyticsService.list({
            tab: "hampers",
            start_year: 2026,
            start_month: 1,
            end_year: 2026,
            end_month: 3,
            channel_codes: "SHOPEE,TOKPED",
            search: "aurora",
            sort_by: "name",
            sort_order: "asc",
            page: 2,
            take: 50,
        });

        expect(apiFetchMock.mock.calls).toEqual([
            [
                "/forecast/sales-analytics",
                {
                    searchParams: {
                        tab: "hampers",
                        start_year: 2026,
                        start_month: 1,
                        end_year: 2026,
                        end_month: 3,
                        channel_codes: "SHOPEE,TOKPED",
                        search: "aurora",
                        sort_by: "name",
                        sort_order: "asc",
                        page: 2,
                        take: 50,
                    },
                },
            ],
        ]);
    });

    it("reads the summary with the tab, period, and channels only", async () => {
        apiFetchMock.mockResolvedValueOnce({ periods: [], summary: [] });

        await salesAnalyticsService.summary({ tab: "all", start_year: 2026, start_month: 1, end_year: 2026, end_month: 3, channel_codes: "SHOPEE" });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/forecast/sales-analytics/summary", { searchParams: { tab: "all", start_year: 2026, start_month: 1, end_year: 2026, end_month: 3, channel_codes: "SHOPEE" } }],
        ]);
    });

    it("reads the channel options without params", async () => {
        apiFetchMock.mockResolvedValueOnce([]);

        await salesAnalyticsService.channels();

        expect(apiFetchMock.mock.calls).toEqual([["/forecast/sales-analytics/channels"]]);
    });

    it("lets an API failure bubble to the caller", async () => {
        apiFetchMock.mockRejectedValueOnce(new Error("Gagal"));

        await expect(salesAnalyticsService.channels()).rejects.toThrow("Gagal");
    });
});

// `channel_codes` is the comma string of the wire. The schema output would turn it into an array.
const REPORT_QUERY = { tab: "all" as const, sort_by: "total_quantity" as const, sort_order: "desc" as const, channel_codes: "SHOPEE,TOKPED" };

const REPORT_RESPONSE = {
    title: "Sales Analytics",
    columns: [
        { key: "fg_code", label: "Kode" },
        { key: "qty_2026_05", label: "Mei 26" },
    ],
    rows: [{ fg_code: "FG-001", qty_2026_05: 150 }],
    total: 1,
    periods: [{ year: 2026, month: 5 }],
    total_row: { fg_code: "TOTAL ALL FG", qty_2026_05: 12400 },
};

describe("forecast sales analytics report transport", () => {
    it("posts the ALL request to the CSV endpoint and returns the blob", async () => {
        const blob = new Blob(["a"]);
        apiFetchBlobMock.mockResolvedValueOnce(blob);

        const result = await salesAnalyticsService.exportReportCsv({ scope: "ALL", query: REPORT_QUERY, columns: ["fg_code", "qty_2026_05"] });

        expect(result).toBe(blob);
        expect(apiFetchBlobMock.mock.calls).toEqual([
            ["/forecast/sales-analytics/report/csv", { method: "POST", json: { scope: "ALL", query: REPORT_QUERY, columns: ["fg_code", "qty_2026_05"] } }],
        ]);
    });

    it("posts the SELECTED request with the item ids to the print endpoint and parses the response", async () => {
        apiFetchMock.mockResolvedValueOnce(REPORT_RESPONSE);

        const result = await salesAnalyticsService.report({ scope: "SELECTED", query: REPORT_QUERY, selected_ids: [ITEM_AURORA] });

        expect(result.total_row).toEqual({ fg_code: "TOTAL ALL FG", qty_2026_05: 12400 });
        expect(apiFetchMock.mock.calls).toEqual([
            ["/forecast/sales-analytics/report/print", { method: "POST", json: { scope: "SELECTED", query: REPORT_QUERY, selected_ids: [ITEM_AURORA] } }],
        ]);
    });

    it("keeps channel_codes a comma string in the CSV and print payloads", async () => {
        apiFetchBlobMock.mockResolvedValueOnce(new Blob(["a"]));
        apiFetchMock.mockResolvedValueOnce(REPORT_RESPONSE);

        await salesAnalyticsService.exportReportCsv({ scope: "ALL", query: REPORT_QUERY });
        await salesAnalyticsService.report({ scope: "ALL", query: REPORT_QUERY });

        const csvBody = apiFetchBlobMock.mock.calls[0]?.[1] as { json: { query: { channel_codes: unknown } } };
        const printBody = apiFetchMock.mock.calls[0]?.[1] as { json: { query: { channel_codes: unknown } } };
        expect(csvBody.json.query.channel_codes).toBe("SHOPEE,TOKPED");
        expect(printBody.json.query.channel_codes).toBe("SHOPEE,TOKPED");
    });

    it("rejects a request with a paging field before any call (strict query)", async () => {
        await expect(
            // reason: a caller bug that passes `page` must fail the shared schema, not reach the API.
            salesAnalyticsService.exportReportCsv({ scope: "ALL", query: { ...REPORT_QUERY, page: 1 } as never }),
        ).rejects.toThrow();

        expect(apiFetchBlobMock.mock.calls).toEqual([]);
    });

    it("rejects a print response without total_row", async () => {
        const { total_row: _totalRow, ...withoutTotal } = REPORT_RESPONSE;
        apiFetchMock.mockResolvedValueOnce(withoutTotal);

        await expect(salesAnalyticsService.report({ scope: "ALL", query: REPORT_QUERY })).rejects.toThrow();
    });
});
