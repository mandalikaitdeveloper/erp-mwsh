import { skipToken } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/forecast/sales-analytics/sales-analytics.service", () => ({
    list: vi.fn(),
    summary: vi.fn(),
    channels: vi.fn(),
}));

import * as salesAnalyticsService from "@/features/forecast/sales-analytics/sales-analytics.service";
import { SALES_ANALYTICS_KEY, salesAnalyticsQueries } from "@/features/forecast/sales-analytics/sales-analytics.queries";

afterEach(() => vi.resetAllMocks());

const base = {
    tab: "all" as const,
    start_year: 2026,
    start_month: 1,
    end_year: 2026,
    end_month: 3,
    channel_codes: "SHOPEE",
    sort_by: "total_quantity" as const,
    sort_order: "desc" as const,
    page: 1,
    take: 25,
};

describe("forecast sales analytics query factory", () => {
    it("nests every key under the feature root", () => {
        expect(salesAnalyticsQueries.list(base).queryKey[0]).toBe(SALES_ANALYTICS_KEY);
        expect(salesAnalyticsQueries.summary(base).queryKey[0]).toBe(SALES_ANALYTICS_KEY);
        expect(salesAnalyticsQueries.channels().queryKey[0]).toBe(SALES_ANALYTICS_KEY);
    });

    it("splits the list keys by search, sort, and page", () => {
        const key = salesAnalyticsQueries.list(base).queryKey;

        expect(salesAnalyticsQueries.list({ ...base, search: "aurora" }).queryKey).not.toEqual(key);
        expect(salesAnalyticsQueries.list({ ...base, sort_by: "fg_name" }).queryKey).not.toEqual(key);
        expect(salesAnalyticsQueries.list({ ...base, page: 2 }).queryKey).not.toEqual(key);
        expect(salesAnalyticsQueries.list({ ...base, take: 50 }).queryKey).not.toEqual(key);
    });

    it("keeps the summary key without search, sort, page, and take (BR8)", () => {
        const key = salesAnalyticsQueries.summary(base).queryKey;

        expect(salesAnalyticsQueries.summary({ ...base, search: "aurora" }).queryKey).toEqual(key);
        expect(salesAnalyticsQueries.summary({ ...base, sort_by: "fg_name", sort_order: "asc" }).queryKey).toEqual(key);
        expect(salesAnalyticsQueries.summary({ ...base, page: 3, take: 100 }).queryKey).toEqual(key);
        expect(JSON.stringify(key)).not.toMatch(/search|sort_|page|take/);
    });

    it("splits the summary key by tab, period, and channels", () => {
        const key = salesAnalyticsQueries.summary(base).queryKey;

        expect(salesAnalyticsQueries.summary({ ...base, tab: "hampers" }).queryKey).not.toEqual(key);
        expect(salesAnalyticsQueries.summary({ ...base, end_month: 2 }).queryKey).not.toEqual(key);
        expect(salesAnalyticsQueries.summary({ ...base, channel_codes: "TOKPED" }).queryKey).not.toEqual(key);
    });

    it("calls the summary service without the list-only fields", async () => {
        vi.mocked(salesAnalyticsService.summary).mockResolvedValueOnce({ periods: [], summary: [] });
        const options = salesAnalyticsQueries.summary({ ...base, search: "aurora" });
        if (typeof options.queryFn !== "function") throw new Error("queryFn is not a function");

        await options.queryFn({} as never);

        expect(vi.mocked(salesAnalyticsService.summary).mock.calls).toEqual([
            [{ tab: "all", start_year: 2026, start_month: 1, end_year: 2026, end_month: 3, channel_codes: "SHOPEE" }],
        ]);
    });

    it("keeps the list and the summary fresh for 30 seconds, as ui.md says (FD04)", () => {
        expect(salesAnalyticsQueries.list(base).staleTime).toBe(30_000);
        expect(salesAnalyticsQueries.summary(base).staleTime).toBe(30_000);
    });

    it("gates the list and the summary with skipToken for a null input (FD10)", () => {
        expect(salesAnalyticsQueries.list(null).queryFn).toBe(skipToken);
        expect(salesAnalyticsQueries.summary(null).queryFn).toBe(skipToken);
    });
});
