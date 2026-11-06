/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ navigate: vi.fn(), search: {} as Record<string, unknown> }));

vi.mock("@tanstack/react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-router")>();
    return { ...actual, useNavigate: () => router.navigate, useSearch: () => router.search };
});

import { useProdevTableState } from "@/features/prodev/use.projection";

/** Applies the `search` reducer that the hook passes to `navigate`, like the router does. */
function appliedSearch(callIndex: number, prev: Record<string, unknown>): Record<string, unknown> {
    const options = router.navigate.mock.calls[callIndex]?.[0] as { search: (prev: Record<string, unknown>) => Record<string, unknown> };
    return options.search(prev);
}

beforeEach(() => {
    router.search = {};
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
});

describe("useProdevTableState", () => {
    it("reads the module defaults when the URL has no params", () => {
        const { result } = renderHook(() => useProdevTableState());

        expect(result.current.queryParams).toEqual({
            page: 1,
            take: 20,
            search: undefined,
            status: undefined,
            sortBy: "created_at",
            sortOrder: "desc",
        });
        expect(result.current.status).toBeUndefined();
        expect(result.current.search).toBe("");
    });

    it("reads status, page, and sort from the URL", () => {
        router.search = { status: "OPEN", page: 3, take: 50, search: "baru", sortBy: "launch", sortOrder: "asc" };

        const { result } = renderHook(() => useProdevTableState());

        expect(result.current.queryParams).toEqual({ page: 3, take: 50, search: "baru", status: "OPEN", sortBy: "launch", sortOrder: "asc" });
        expect(result.current.search).toBe("baru");
    });

    it("resets the page when the status filter changes", () => {
        const { result } = renderHook(() => useProdevTableState());

        act(() => result.current.setStatus("FINISHED"));

        expect(appliedSearch(0, { page: 4, take: 20 })).toEqual({ page: 1, take: 20, status: "FINISHED" });
    });

    it("clears the status filter with undefined and resets the page", () => {
        const { result } = renderHook(() => useProdevTableState());

        act(() => result.current.setStatus(undefined));

        expect(appliedSearch(0, { page: 2, status: "OPEN" })).toEqual({ page: 1, status: undefined });
    });

    it("changes only the page for pagination and resets the page for a new page size", () => {
        const { result } = renderHook(() => useProdevTableState());

        act(() => result.current.setPage(3));
        act(() => result.current.setPageSize(50));

        expect(appliedSearch(0, { status: "OPEN", page: 1 })).toEqual({ status: "OPEN", page: 3 });
        expect(appliedSearch(1, { status: "OPEN", page: 3 })).toEqual({ status: "OPEN", page: 1, take: 50 });
    });

    it("toggles the launch sort and starts a new sort column ascending, always on page 1", () => {
        const { result, rerender } = renderHook(() => useProdevTableState());

        act(() => result.current.onSort("launch"));
        expect(appliedSearch(0, { page: 5 })).toEqual({ page: 1, sortBy: "launch", sortOrder: "asc" });

        router.search = { sortBy: "launch", sortOrder: "asc" };
        rerender();
        act(() => result.current.onSort("launch"));
        expect(appliedSearch(1, {})).toEqual({ page: 1, sortBy: "launch", sortOrder: "desc" });
    });

    it("ignores a sort key outside the shared sortBy enum", () => {
        const { result } = renderHook(() => useProdevTableState());

        act(() => result.current.onSort("group_name"));

        expect(router.navigate).not.toHaveBeenCalled();
    });

    it("commits the search after the debounce, trimmed, and resets the page", () => {
        const { result } = renderHook(() => useProdevTableState());

        act(() => result.current.setSearch("  baru  "));
        expect(router.navigate).not.toHaveBeenCalled();
        act(() => {
            vi.advanceTimersByTime(500);
        });

        expect(router.navigate).toHaveBeenCalledTimes(1);
        expect(appliedSearch(0, { page: 4 })).toEqual({ page: 1, search: "baru" });
    });

    it("does not commit on mount, so a deep link keeps its page", () => {
        router.search = { page: 3, search: "baru" };

        renderHook(() => useProdevTableState());
        act(() => {
            vi.advanceTimersByTime(1000);
        });

        expect(router.navigate).not.toHaveBeenCalled();
    });
});
