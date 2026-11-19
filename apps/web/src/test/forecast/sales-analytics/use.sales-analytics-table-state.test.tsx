/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { SalesAnalyticsSearch } from "@/features/forecast/sales-analytics/sales-analytics-search.schema";

const navigateMock = vi.fn();
let searchState: SalesAnalyticsSearch;
vi.mock("@tanstack/react-router", () => ({
    useNavigate: () => navigateMock,
    useSearch: () => searchState,
}));

import { useSalesAnalyticsTableState } from "@/features/forecast/sales-analytics/use.sales-analytics-table-state";

const base: SalesAnalyticsSearch = { tab: "all", sort_by: "total_quantity", sort_order: "desc", page: 3, take: 25 };

/** The search the last `navigate` call writes, applied to the current URL search. */
const lastSearch = (prev: SalesAnalyticsSearch = searchState): SalesAnalyticsSearch => {
    const call = navigateMock.mock.calls.at(-1)?.[0] as { search: (prev: SalesAnalyticsSearch) => SalesAnalyticsSearch };
    return call.search(prev);
};

afterEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
});

describe("useSalesAnalyticsTableState", () => {
    it("exposes the list query, the selection query, and the channel list from the URL", () => {
        searchState = { ...base, search: "aurora", channel_codes: "SHOPEE,TOKPED", start_year: 2026, start_month: 1, end_year: 2026, end_month: 3 };

        const { result } = renderHook(() => useSalesAnalyticsTableState());

        expect(result.current.query).toEqual(searchState);
        expect(result.current.selectionQuery).toEqual({
            tab: "all",
            search: "aurora",
            channel_codes: "SHOPEE,TOKPED",
            start_year: 2026,
            start_month: 1,
            end_year: 2026,
            end_month: 3,
        });
        expect(result.current.channelCodes).toEqual(["SHOPEE", "TOKPED"]);
        expect(result.current.start).toEqual({ year: 2026, month: 1 });
        expect(result.current.end).toEqual({ year: 2026, month: 3 });
    });

    it("reports no period and no channel when the URL has none", () => {
        searchState = base;

        const { result } = renderHook(() => useSalesAnalyticsTableState());

        expect(result.current.start).toBeUndefined();
        expect(result.current.end).toBeUndefined();
        expect(result.current.channelCodes).toEqual([]);
        expect(result.current.hasActiveFilter).toBe(false);
    });

    it("flags a filter as active for search, period, or channels, but not for the tab", () => {
        searchState = { ...base, tab: "hampers" };
        const tabOnly = renderHook(() => useSalesAnalyticsTableState());
        searchState = { ...base, search: "a" };
        const withSearch = renderHook(() => useSalesAnalyticsTableState());
        searchState = { ...base, channel_codes: "SHOPEE" };
        const withChannel = renderHook(() => useSalesAnalyticsTableState());
        searchState = { ...base, start_year: 2026, start_month: 1, end_year: 2026, end_month: 3 };
        const withPeriod = renderHook(() => useSalesAnalyticsTableState());

        expect(withPeriod.result.current.hasActiveFilter).toBe(true);
        expect(tabOnly.result.current.hasActiveFilter).toBe(false);
        expect(withSearch.result.current.hasActiveFilter).toBe(true);
        expect(withChannel.result.current.hasActiveFilter).toBe(true);
    });

    it("resets the page when the tab changes and drops the tab param for Semua FG", () => {
        searchState = { ...base, tab: "hampers" };
        const { result } = renderHook(() => useSalesAnalyticsTableState());

        act(() => { result.current.setTab("all"); });

        expect(lastSearch()).toEqual({ ...base, tab: undefined, page: 1 });
    });

    it("keeps the hampers tab in the URL and resets the page", () => {
        searchState = base;
        const { result } = renderHook(() => useSalesAnalyticsTableState());

        act(() => { result.current.setTab("hampers"); });

        expect(lastSearch()).toEqual({ ...base, tab: "hampers", page: 1 });
    });

    it("resets the page when the period changes", () => {
        searchState = base;
        const { result } = renderHook(() => useSalesAnalyticsTableState());

        act(() => { result.current.setPeriod({ year: 2026, month: 1 }, { year: 2026, month: 3 }); });

        expect(lastSearch()).toEqual({ ...base, start_year: 2026, start_month: 1, end_year: 2026, end_month: 3, page: 1 });
    });

    it("writes the channels as a comma string and resets the page", () => {
        searchState = base;
        const { result } = renderHook(() => useSalesAnalyticsTableState());

        act(() => { result.current.setChannels(["SHOPEE", "TOKPED"]); });

        expect(lastSearch()).toEqual({ ...base, channel_codes: "SHOPEE,TOKPED", page: 1 });
    });

    it("drops channel_codes when no channel is chosen", () => {
        searchState = { ...base, channel_codes: "SHOPEE" };
        const { result } = renderHook(() => useSalesAnalyticsTableState());

        act(() => { result.current.setChannels([]); });

        expect(lastSearch()).toEqual({ ...base, channel_codes: undefined, page: 1 });
    });

    it("flips the order of the active sort key and resets the page", () => {
        searchState = { ...base, sort_by: "fg_name", sort_order: "asc" };
        const { result } = renderHook(() => useSalesAnalyticsTableState());

        act(() => { result.current.onSort("fg_name"); });

        expect(lastSearch()).toEqual({ ...searchState, sort_by: "fg_name", sort_order: "desc", page: 1 });
    });

    it("sorts a new name or code key ascending and the quantity descending", () => {
        searchState = base;
        const { result } = renderHook(() => useSalesAnalyticsTableState());

        act(() => { result.current.onSort("fg_code"); });
        expect(lastSearch()).toEqual({ ...base, sort_by: "fg_code", sort_order: "asc", page: 1 });

        searchState = { ...base, sort_by: "fg_code", sort_order: "asc" };
        const second = renderHook(() => useSalesAnalyticsTableState());
        act(() => { second.result.current.onSort("total_quantity"); });
        expect(lastSearch()).toEqual({ ...searchState, sort_by: "total_quantity", sort_order: "desc", page: 1 });
    });

    it("ignores a sort key the API does not accept", () => {
        searchState = base;
        const { result } = renderHook(() => useSalesAnalyticsTableState());

        act(() => { result.current.onSort("price"); });

        expect(navigateMock).not.toHaveBeenCalled();
    });

    it("writes the page and resets it when the page size changes", () => {
        searchState = base;
        const { result } = renderHook(() => useSalesAnalyticsTableState());

        act(() => { result.current.setPage(4); });
        expect(lastSearch()).toEqual({ ...base, page: 4 });

        act(() => { result.current.setPageSize(50); });
        expect(lastSearch()).toEqual({ ...base, take: 50, page: 1 });
    });

    it("clears the search, the period, and the channels on reset, and keeps the tab", () => {
        searchState = {
            ...base,
            tab: "hampers",
            search: "aurora",
            channel_codes: "SHOPEE",
            start_year: 2026,
            start_month: 1,
            end_year: 2026,
            end_month: 3,
        };
        const { result } = renderHook(() => useSalesAnalyticsTableState());

        act(() => { result.current.resetFilters(); });

        expect(lastSearch()).toEqual({
            ...base,
            tab: "hampers",
            search: undefined,
            channel_codes: undefined,
            start_year: undefined,
            start_month: undefined,
            end_year: undefined,
            end_month: undefined,
            page: 1,
        });
    });

    it("drops a search typed before the debounce ends when the filters reset", () => {
        vi.useFakeTimers();
        searchState = { ...base, channel_codes: "SHOPEE" };
        const { result } = renderHook(() => useSalesAnalyticsTableState());

        act(() => { result.current.setSearch("aurora"); });
        act(() => { result.current.resetFilters(); });
        expect(result.current.search).toBe("");
        act(() => { vi.advanceTimersByTime(600); });

        expect(navigateMock).toHaveBeenCalledTimes(1);
        expect(lastSearch().search).toBeUndefined();
    });

    it("commits the search after the debounce and resets the page", () => {
        vi.useFakeTimers();
        searchState = base;
        const { result } = renderHook(() => useSalesAnalyticsTableState());

        act(() => { result.current.setSearch("  aurora "); });
        expect(navigateMock).not.toHaveBeenCalled();
        act(() => { vi.advanceTimersByTime(600); });

        expect(lastSearch()).toEqual({ ...base, search: "aurora", page: 1 });
    });
});
