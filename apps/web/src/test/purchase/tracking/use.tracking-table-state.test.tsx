/** @vitest-environment jsdom */
import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { TrackingListSearch } from "@/features/purchase/tracking/tracking-search";

// A small router double: `latest` is the router's current search. A navigation runs its updater against `latest`,
// never against the value a component rendered earlier.
const router = vi.hoisted(() => ({
    parsed: { tab: "history", category: "LOCAL" } as Record<string, unknown>,
    searchStr: "",
    latest: { tab: "history", category: "LOCAL" } as Record<string, unknown>,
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

const HISTORY: TrackingListSearch = { tab: "history", category: "LOCAL" };

function setUrl(search: TrackingListSearch, searchStr = "") {
    router.parsed = { ...search };
    router.latest = { ...search };
    router.searchStr = searchStr;
}

beforeEach(() => {
    vi.useFakeTimers();
    router.results = [];
    setUrl(HISTORY);
});
afterEach(() => {
    vi.useRealTimers();
});

describe("useTrackingTableState (S3: no page in the URL)", () => {
    test("an absent tab is the tab Produksi", () => {
        setUrl({});
        const { result } = renderHook(() => useTrackingTableState());
        expect(result.current.tab).toBe("production");
        setUrl({ tab: "history" });
        const history = renderHook(() => useTrackingTableState());
        expect(history.result.current.tab).toBe("history");
    });

    test("a filter change keeps the rest of the URL state and writes no page", () => {
        setUrl({ ...HISTORY, status: "CANCELLED" });
        const { result } = renderHook(() => useTrackingTableState());
        act(() => result.current.patch({ category: "IMPORT" }));
        expect(router.results).toEqual([{ tab: "history", status: "CANCELLED", category: "IMPORT" }]);
    });

    test("a tab change clears the status when it leaves Riwayat (AC16)", () => {
        setUrl({ ...HISTORY, status: "CANCELLED", search: "PO" });
        const { result } = renderHook(() => useTrackingTableState());
        act(() => result.current.setTab("production"));
        expect(router.results).toEqual([{ tab: "production", category: "LOCAL", search: "PO" }]);
    });

    test("reset clears search and status and keeps the tab and the category (the category is a view)", () => {
        setUrl({ tab: "history", category: "LOCAL", status: "CANCELLED", search: "PO" });
        const { result } = renderHook(() => useTrackingTableState());
        act(() => result.current.reset());
        expect(router.results).toEqual([{ tab: "history", category: "LOCAL" }]);
    });

    test("reset of a URL without a tab keeps the category only", () => {
        setUrl({ category: "LOCAL" });
        const { result } = renderHook(() => useTrackingTableState());
        act(() => result.current.reset());
        expect(router.results).toEqual([{ category: "LOCAL" }]);
    });

    test("typing is debounced into the URL as a trimmed search", () => {
        const { result } = renderHook(() => useTrackingTableState());
        act(() => result.current.setSearch("  PO-9  "));
        expect(router.results).toEqual([]);
        act(() => { vi.advanceTimersByTime(600); });
        expect(router.results).toEqual([{ tab: "history", category: "LOCAL", search: "PO-9" }]);
    });

    test("clearing the input removes the search from the URL", () => {
        setUrl({ ...HISTORY, search: "PO" });
        const { result } = renderHook(() => useTrackingTableState());
        act(() => result.current.setSearch("   "));
        act(() => { vi.advanceTimersByTime(600); });
        expect(router.results).toEqual([{ tab: "history", category: "LOCAL", search: undefined }]);
    });

    test("the input follows the URL when the user navigates back or forward", () => {
        setUrl({ ...HISTORY, search: "lama" });
        const { result, rerender } = renderHook(() => useTrackingTableState());
        expect(result.current.search).toBe("lama");
        setUrl({ ...HISTORY, search: "baru" });
        rerender();
        expect(result.current.search).toBe("baru");
        act(() => { vi.advanceTimersByTime(600); });
        expect(router.results).toEqual([]);
    });

    test("a change applies to the router's latest search, not to the search of the last render", () => {
        const { result } = renderHook(() => useTrackingTableState());
        // The router moved to another status after this render; the hook has not rerendered yet.
        router.latest = { tab: "history", status: "RECEIVED" };
        act(() => result.current.patch({ category: "IMPORT" }));
        expect(router.results).toEqual([{ tab: "history", status: "RECEIVED", category: "IMPORT" }]);
    });

    test("a filter picked while a search is waiting keeps both, and the late search keeps the filter", () => {
        const { result } = renderHook(() => useTrackingTableState());
        act(() => result.current.setSearch("PO-9"));
        act(() => result.current.patch({ category: "IMPORT" }));
        router.latest = { tab: "history", category: "IMPORT" };
        act(() => { vi.advanceTimersByTime(600); });
        expect(router.results).toEqual([
            { tab: "history", category: "IMPORT" },
            { tab: "history", category: "IMPORT", search: "PO-9" },
        ]);
    });

    test("reads the user's search text from the raw URL when the router parsed it as a number", () => {
        setUrl({ ...HISTORY, search: "1000" }, "?search=1e3");
        const { result } = renderHook(() => useTrackingTableState());
        expect(result.current.query.search).toBe("1e3");
        expect(result.current.search).toBe("1e3");
    });
});
