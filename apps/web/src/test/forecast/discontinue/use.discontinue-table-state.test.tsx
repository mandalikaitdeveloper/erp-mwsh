/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { DiscontinueSearch } from "@/features/forecast/discontinue/discontinue-search.schema";

const navigateMock = vi.fn();
let searchState: DiscontinueSearch;
vi.mock("@tanstack/react-router", () => ({
    useNavigate: () => navigateMock,
    useSearch: () => searchState,
}));

import { useDiscontinueTableState } from "@/features/forecast/discontinue/use.discontinue";

const base: DiscontinueSearch = { tab: "fg", month: 11, year: 2026, page: 3, take: 20, order: "asc" };

/** The search the last `navigate` call writes, applied to the current URL search. */
const lastSearch = (prev: DiscontinueSearch = searchState): DiscontinueSearch => {
    const call = navigateMock.mock.calls.at(-1)?.[0] as { search: (prev: DiscontinueSearch) => DiscontinueSearch };
    return call.search(prev);
};

afterEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
});

describe("useDiscontinueTableState", () => {
    it("exposes the query of the active tab and nothing for the other tab", () => {
        searchState = { ...base, tab: "fg", sortBy: "total_need" };

        const { result } = renderHook(() => useDiscontinueTableState());

        expect(result.current.tab).toBe("fg");
        expect(result.current.fgQuery).toEqual({ month: 11, year: 2026, page: 3, take: 20, order: "asc", search: undefined, sortBy: undefined });
        expect(result.current.materialQuery).toBeNull();
    });

    it("exposes the material query on the material tab", () => {
        searchState = { ...base, tab: "material", sortBy: "total_need" };

        const { result } = renderHook(() => useDiscontinueTableState());

        expect(result.current.fgQuery).toBeNull();
        expect(result.current.materialQuery).toMatchObject({ month: 11, year: 2026, sortBy: "total_need" });
    });

    it("keeps one period object while the month and the year stay the same", () => {
        searchState = base;
        const { result, rerender } = renderHook(() => useDiscontinueTableState());
        const first = result.current.period;

        searchState = { ...base, page: 4 };
        rerender();

        expect(first).toEqual({ month: 11, year: 2026 });
        expect(result.current.period).toBe(first);
    });

    it("resets the page, the search, and the sort when the tab changes", () => {
        searchState = { ...base, search: "alkohol", sortBy: "code", order: "desc" };
        const { result } = renderHook(() => useDiscontinueTableState());

        act(() => { result.current.setTab("material"); });

        expect(lastSearch()).toEqual({ ...base, tab: "material", page: 1, search: undefined, sortBy: undefined, order: "asc" });
    });

    it("resets the page when the period changes", () => {
        searchState = base;
        const { result } = renderHook(() => useDiscontinueTableState());

        act(() => { result.current.setPeriod({ month: 12, year: 2026 }); });

        expect(lastSearch()).toEqual({ ...base, month: 12, page: 1 });
    });

    it("flips the order of the active sort key and resets the page", () => {
        searchState = { ...base, sortBy: "code", order: "asc" };
        const { result } = renderHook(() => useDiscontinueTableState());

        act(() => { result.current.onSort("code"); });

        expect(lastSearch()).toEqual({ ...searchState, sortBy: "code", order: "desc", page: 1 });
    });

    it("sorts a new key ascending", () => {
        searchState = { ...base, tab: "material", sortBy: "code", order: "desc" };
        const { result } = renderHook(() => useDiscontinueTableState());

        act(() => { result.current.onSort("recommendation"); });

        expect(lastSearch()).toEqual({ ...searchState, sortBy: "recommendation", order: "asc", page: 1 });
    });

    it("ignores a sort key the active tab does not accept", () => {
        searchState = { ...base, tab: "fg" };
        const { result } = renderHook(() => useDiscontinueTableState());

        act(() => { result.current.onSort("total_need"); });

        expect(navigateMock).not.toHaveBeenCalled();
    });

    it("writes the page and resets it when the page size changes", () => {
        searchState = base;
        const { result } = renderHook(() => useDiscontinueTableState());

        act(() => { result.current.setPage(4); });
        expect(lastSearch()).toEqual({ ...base, page: 4 });

        act(() => { result.current.setPageSize(50); });
        expect(lastSearch()).toEqual({ ...base, take: 50, page: 1 });
    });

    it("commits the search after the debounce and resets the page", () => {
        vi.useFakeTimers();
        searchState = base;
        const { result } = renderHook(() => useDiscontinueTableState());

        act(() => { result.current.setSearch("  aurora "); });
        expect(navigateMock).not.toHaveBeenCalled();
        act(() => { vi.advanceTimersByTime(600); });

        expect(lastSearch()).toEqual({ ...base, search: "aurora", page: 1 });
    });
});
