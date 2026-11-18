/** @vitest-environment jsdom */
import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { QueryPurchaseTrackingDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { useTrackingTableState } from "@/features/purchase/tracking/use.tracking";

const ACTIVE: QueryPurchaseTrackingDTO = { tab: "active", page: 3, take: 25 };
const navigate = vi.fn();

beforeEach(() => {
    vi.useFakeTimers();
    navigate.mockReset();
});
afterEach(() => {
    vi.useRealTimers();
});

describe("useTrackingTableState", () => {
    test("a filter change returns to page 1 and keeps the rest of the URL state", () => {
        const { result } = renderHook(() => useTrackingTableState({ ...ACTIVE, status: "ORDERED" }, navigate));
        act(() => result.current.patch({ category: "LOCAL" }));
        expect(navigate.mock.calls).toEqual([[{ tab: "active", status: "ORDERED", category: "LOCAL", page: 1, take: 25 }]]);
    });

    test("a tab change clears the status of the other tab and returns to page 1 (AC16)", () => {
        const { result } = renderHook(() => useTrackingTableState({ ...ACTIVE, status: "ORDERED", category: "IMPORT", search: "PO" }, navigate));
        act(() => result.current.setTab("history"));
        expect(navigate.mock.calls).toEqual([[{ tab: "history", category: "IMPORT", search: "PO", page: 1, take: 25 }]]);
    });

    test("a page change keeps every filter", () => {
        const { result } = renderHook(() => useTrackingTableState({ ...ACTIVE, status: "ORDERED" }, navigate));
        act(() => result.current.setPage(4));
        expect(navigate.mock.calls).toEqual([[{ tab: "active", status: "ORDERED", page: 4, take: 25 }]]);
    });

    test("reset clears search, category and status, keeps tab and page size, and returns to page 1", () => {
        const { result } = renderHook(() => useTrackingTableState({ tab: "history", category: "LOCAL", status: "CANCELLED", search: "PO", page: 2, take: 50 }, navigate));
        act(() => result.current.reset());
        expect(navigate.mock.calls).toEqual([[{ tab: "history", page: 1, take: 50 }]]);
    });

    test("typing is debounced into the URL as a trimmed search at page 1", () => {
        const { result } = renderHook(() => useTrackingTableState(ACTIVE, navigate));
        act(() => result.current.setSearch("  PO-9  "));
        expect(navigate).not.toHaveBeenCalled();
        act(() => { vi.advanceTimersByTime(600); });
        expect(navigate.mock.calls).toEqual([[{ tab: "active", search: "PO-9", page: 1, take: 25 }]]);
    });

    test("clearing the input removes the search from the URL", () => {
        const { result } = renderHook(() => useTrackingTableState({ ...ACTIVE, search: "PO" }, navigate));
        act(() => result.current.setSearch("   "));
        act(() => { vi.advanceTimersByTime(600); });
        expect(navigate.mock.calls).toEqual([[{ tab: "active", page: 1, take: 25 }]]);
    });

    test("the input follows the URL when the user navigates back or forward", () => {
        const { result, rerender } = renderHook(({ query }) => useTrackingTableState(query, navigate), { initialProps: { query: { ...ACTIVE, search: "lama" } } });
        expect(result.current.search).toBe("lama");
        rerender({ query: { ...ACTIVE, search: "baru" } });
        expect(result.current.search).toBe("baru");
        act(() => { vi.advanceTimersByTime(600); });
        expect(navigate).not.toHaveBeenCalled();
    });
});
