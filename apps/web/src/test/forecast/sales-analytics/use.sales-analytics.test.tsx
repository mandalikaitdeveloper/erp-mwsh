/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

vi.mock("@/features/forecast/sales-analytics/sales-analytics.service", () => ({
    list: vi.fn(),
    summary: vi.fn(),
    channels: vi.fn(),
}));

import * as salesAnalyticsService from "@/features/forecast/sales-analytics/sales-analytics.service";
import {
    useSalesAnalytics,
    useSalesAnalyticsChannels,
    useSalesAnalyticsSummary,
} from "@/features/forecast/sales-analytics/use.sales-analytics";

function makeWrapper() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
    return { wrapper };
}

const params = { tab: "all" as const, sort_by: "total_quantity" as const, sort_order: "desc" as const, page: 1, take: 25 };

afterEach(() => vi.resetAllMocks());

describe("useSalesAnalytics", () => {
    it("calls the list service with the params", async () => {
        const { wrapper } = makeWrapper();
        const response = {
            items: [],
            total: 0,
            page: 1,
            take: 25,
            query: { tab: "all" as const, sort_by: "total_quantity" as const, sort_order: "desc" as const },
            periods: [],
        };
        vi.mocked(salesAnalyticsService.list).mockResolvedValueOnce(response);

        const { result } = renderHook(() => useSalesAnalytics(params), { wrapper });

        await waitFor(() => expect(result.current.data).toEqual(response));
        expect(vi.mocked(salesAnalyticsService.list).mock.calls).toEqual([[params]]);
    });

    it("stays idle for a null input", () => {
        const { wrapper } = makeWrapper();

        const { result } = renderHook(() => useSalesAnalytics(null), { wrapper });

        expect(result.current.fetchStatus).toBe("idle");
        expect(salesAnalyticsService.list).not.toHaveBeenCalled();
    });
});

describe("useSalesAnalyticsSummary", () => {
    it("calls the summary service with the summary fields only", async () => {
        const { wrapper } = makeWrapper();
        vi.mocked(salesAnalyticsService.summary).mockResolvedValueOnce({ periods: [], summary: [] });

        const { result } = renderHook(() => useSalesAnalyticsSummary({ ...params, search: "aurora" }), { wrapper });

        await waitFor(() => expect(result.current.data).toEqual({ periods: [], summary: [] }));
        expect(vi.mocked(salesAnalyticsService.summary).mock.calls).toEqual([[{ tab: "all" }]]);
    });
});

describe("useSalesAnalyticsChannels", () => {
    it("reads the channel options", async () => {
        const { wrapper } = makeWrapper();
        vi.mocked(salesAnalyticsService.channels).mockResolvedValueOnce([{ code: "SHOPEE", name: "Shopee", is_active: true }]);

        const { result } = renderHook(() => useSalesAnalyticsChannels(), { wrapper });

        await waitFor(() => expect(result.current.data).toEqual([{ code: "SHOPEE", name: "Shopee", is_active: true }]));
    });
});
