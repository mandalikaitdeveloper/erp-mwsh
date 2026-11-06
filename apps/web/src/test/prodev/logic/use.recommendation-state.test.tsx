/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ navigate: vi.fn(), search: {} as Record<string, unknown> }));

vi.mock("@tanstack/react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-router")>();
    return { ...actual, useNavigate: () => router.navigate, useSearch: () => router.search };
});

import { parseProdevDetailSearch } from "@/features/prodev/detail-search.schema";
import { useProdevRecommendationState } from "@/features/prodev/use.projection";

/** Applies the `search` reducer that the hook passes to `navigate`, like the router does. */
function appliedSearch(callIndex: number, prev: Record<string, unknown>): Record<string, unknown> {
    const options = router.navigate.mock.calls[callIndex]?.[0] as { search: (prev: Record<string, unknown>) => Record<string, unknown> };
    return options.search(prev);
}

const NOW = new Date();
const MONTH = NOW.getMonth() + 1;
const YEAR = NOW.getFullYear();

beforeEach(() => {
    router.search = {};
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
});

describe("parseProdevDetailSearch", () => {
    it("keeps the first tab and the paging defaults when the URL has no params", () => {
        expect(parseProdevDetailSearch({})).toEqual({ tab: "ringkasan", page: 1, take: 20 });
    });

    it("reads tab, page, take, search, and the Work Order period from string params", () => {
        expect(
            parseProdevDetailSearch({ tab: "rekomendasi", page: "3", take: "50", search: " botol ", month: "11", year: "2026" }),
        ).toEqual({ tab: "rekomendasi", page: 3, take: 50, search: "botol", month: 11, year: 2026 });
    });

    it("drops an invalid value instead of throwing", () => {
        expect(parseProdevDetailSearch({ page: "0", take: "1000", month: "13", year: "1999", search: "x".repeat(101) })).toEqual({
            tab: "ringkasan",
            page: 1,
            take: 20,
        });
    });

    it("drops a period that has only one of month and year", () => {
        expect(parseProdevDetailSearch({ month: "5" })).toEqual({ tab: "ringkasan", page: 1, take: 20 });
    });
});

describe("useProdevRecommendationState", () => {
    it("reads the defaults and the current month when the URL has no params", () => {
        const { result } = renderHook(() => useProdevRecommendationState());

        expect(result.current.queryParams).toEqual({ page: 1, take: 20, search: undefined });
        expect(result.current.period).toEqual({ month: MONTH, year: YEAR });
        expect(result.current.search).toBe("");
    });

    it("reads page, take, search, and period from the URL", () => {
        router.search = { tab: "rekomendasi", page: "2", take: "50", search: "botol", month: "12", year: "2030" };

        const { result } = renderHook(() => useProdevRecommendationState());

        expect(result.current.queryParams).toEqual({ page: 2, take: 50, search: "botol" });
        expect(result.current.period).toEqual({ month: 12, year: 2030 });
        expect(result.current.search).toBe("botol");
    });

    it("writes the page into the URL and keeps the other params", () => {
        const { result } = renderHook(() => useProdevRecommendationState());

        act(() => result.current.setPage(4));

        expect(router.navigate).toHaveBeenCalledTimes(1);
        expect(appliedSearch(0, { tab: "rekomendasi", take: 50 })).toEqual({ tab: "rekomendasi", take: 50, page: 4 });
    });

    it("resets the page when the page size changes", () => {
        const { result } = renderHook(() => useProdevRecommendationState());

        act(() => result.current.setPageSize(100));

        expect(appliedSearch(0, { tab: "rekomendasi", page: 5 })).toEqual({ tab: "rekomendasi", page: 1, take: 100 });
    });

    it("commits the search after the debounce and resets the page", () => {
        const { result } = renderHook(() => useProdevRecommendationState());

        act(() => result.current.setSearch(" botol "));
        expect(router.navigate).not.toHaveBeenCalled();
        act(() => {
            vi.advanceTimersByTime(500);
        });

        expect(router.navigate).toHaveBeenCalledTimes(1);
        expect(appliedSearch(0, { tab: "rekomendasi", page: 3 })).toEqual({ tab: "rekomendasi", page: 1, search: "botol" });
    });

    it("writes the Work Order period into the URL without touching the page", () => {
        const { result } = renderHook(() => useProdevRecommendationState());

        act(() => result.current.setPeriod({ month: 2, year: 2027 }));

        expect(appliedSearch(0, { tab: "rekomendasi", page: 3 })).toEqual({ tab: "rekomendasi", page: 3, month: 2, year: 2027 });
    });
});
