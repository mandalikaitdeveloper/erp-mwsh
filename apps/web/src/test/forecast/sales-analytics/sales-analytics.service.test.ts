import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn(), apiFetchBlob: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as salesAnalyticsService from "@/features/forecast/sales-analytics/sales-analytics.service";

const apiFetchMock = vi.mocked(apiFetch);

afterEach(() => vi.resetAllMocks());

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
            sort_by: "fg_name",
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
                        sort_by: "fg_name",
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
