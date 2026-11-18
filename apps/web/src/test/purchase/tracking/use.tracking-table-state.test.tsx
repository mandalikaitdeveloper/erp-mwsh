/** @vitest-environment jsdom */
import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { QueryPurchaseTrackingDTO } from "@erp/shared/purchase/tracking/tracking.schema";

// A small router double: `latest` is the router's current search. A navigation runs its updater against `latest`,
// never against the value a component rendered earlier.
const router = vi.hoisted(() => ({
    parsed: { tab: "active", page: 3, take: 25 } as Record<string, unknown>,
    searchStr: "",
    latest: { tab: "active", page: 3, take: 25 } as Record<string, unknown>,
    results: [] as Record<string, unknown>[],
}));

vi.mock("@tanstack/react-router", () => ({
    getRouteApi: () => ({
        useSearch: () => router.parsed,
        useNavigate: () => (options: { search: (previous: Record<string, unknown>) => Record<string, unknown> }) => {
            router.results.push(options.search(router.latest));
            return Promise.resolve();
        },
    }),
    useRouter: () => ({ state: { location: { get searchStr() { return router.searchStr; } } } }),
    useRouterState: ({ select }: { select: (state: { location: { searchStr: string } }) => unknown }) => select({ location: { searchStr: router.searchStr } }),
}));

import { useTrackingTableState } from "@/features/purchase/tracking/use.tracking";

const ACTIVE: QueryPurchaseTrackingDTO = { tab: "active", page: 3, take: 25 };

function setUrl(search: QueryPurchaseTrackingDTO, searchStr = "") {
    router.parsed = { ...search };
    router.latest = { ...search };
    router.searchStr = searchStr;
}

beforeEach(() => {
    vi.useFakeTimers();
    router.results = [];
    setUrl(ACTIVE);
});
afterEach(() => {
    vi.useRealTimers();
});

describe("useTrackingTableState", () => {
    test("a filter change returns to page 1 and keeps the rest of the URL state", () => {
        setUrl({ ...ACTIVE, status: "ORDERED" });
        const { result } = renderHook(() => useTrackingTableState());
        act(() => result.current.patch({ category: "LOCAL" }));
        expect(router.results).toEqual([{ tab: "active", status: "ORDERED", category: "LOCAL", page: 1, take: 25 }]);
    });

    test("a tab change clears the status of the other tab and returns to page 1 (AC16)", () => {
        setUrl({ ...ACTIVE, status: "ORDERED", category: "IMPORT", search: "PO" });
        const { result } = renderHook(() => useTrackingTableState());
        act(() => result.current.setTab("history"));
        expect(router.results).toEqual([{ tab: "history", status: undefined, category: "IMPORT", search: "PO", page: 1, take: 25 }]);
    });

    test("a page change keeps every filter", () => {
        setUrl({ ...ACTIVE, status: "ORDERED" });
        const { result } = renderHook(() => useTrackingTableState());
        act(() => result.current.setPage(4));
        expect(router.results).toEqual([{ tab: "active", status: "ORDERED", page: 4, take: 25 }]);
    });

    test("reset clears search, category and status, keeps tab and page size, and returns to page 1", () => {
        setUrl({ tab: "history", category: "LOCAL", status: "CANCELLED", search: "PO", page: 2, take: 50 });
        const { result } = renderHook(() => useTrackingTableState());
        act(() => result.current.reset());
        expect(router.results).toEqual([{ tab: "history", page: 1, take: 50 }]);
    });

    test("typing is debounced into the URL as a trimmed search at page 1", () => {
        const { result } = renderHook(() => useTrackingTableState());
        act(() => result.current.setSearch("  PO-9  "));
        expect(router.results).toEqual([]);
        act(() => { vi.advanceTimersByTime(600); });
        expect(router.results).toEqual([{ tab: "active", search: "PO-9", page: 1, take: 25 }]);
    });

    test("clearing the input removes the search from the URL", () => {
        setUrl({ ...ACTIVE, search: "PO" });
        const { result } = renderHook(() => useTrackingTableState());
        act(() => result.current.setSearch("   "));
        act(() => { vi.advanceTimersByTime(600); });
        expect(router.results).toEqual([{ tab: "active", search: undefined, page: 1, take: 25 }]);
    });

    test("the input follows the URL when the user navigates back or forward", () => {
        setUrl({ ...ACTIVE, search: "lama" });
        const { result, rerender } = renderHook(() => useTrackingTableState());
        expect(result.current.search).toBe("lama");
        setUrl({ ...ACTIVE, search: "baru" });
        rerender();
        expect(result.current.search).toBe("baru");
        act(() => { vi.advanceTimersByTime(600); });
        expect(router.results).toEqual([]);
    });

    test("a change applies to the router's latest search, not to the search of the last render", () => {
        const { result } = renderHook(() => useTrackingTableState());
        // The router moved to page 7 and a filter after this render; the hook has not rerendered yet.
        router.latest = { tab: "active", page: 7, take: 25, status: "ORDERED" };
        act(() => result.current.patch({ category: "LOCAL" }));
        expect(router.results).toEqual([{ tab: "active", status: "ORDERED", category: "LOCAL", page: 1, take: 25 }]);
    });

    test("a filter picked while a search is waiting keeps both, and the late search keeps the filter", () => {
        const { result } = renderHook(() => useTrackingTableState());
        act(() => result.current.setSearch("PO-9"));
        act(() => result.current.patch({ category: "LOCAL" }));
        router.latest = { tab: "active", page: 1, take: 25, category: "LOCAL" };
        act(() => { vi.advanceTimersByTime(600); });
        expect(router.results).toEqual([
            { tab: "active", category: "LOCAL", page: 1, take: 25 },
            { tab: "active", category: "LOCAL", search: "PO-9", page: 1, take: 25 },
        ]);
    });

    test("reads the user's search text from the raw URL when the router parsed it as a number", () => {
        setUrl({ ...ACTIVE, search: "1000" }, "?search=1e3");
        const { result } = renderHook(() => useTrackingTableState());
        expect(result.current.query.search).toBe("1e3");
        expect(result.current.search).toBe("1e3");
    });
});
