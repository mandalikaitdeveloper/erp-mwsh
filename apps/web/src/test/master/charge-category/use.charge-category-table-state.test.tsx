/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";

const navigateMock = vi.fn();
let searchState: Record<string, unknown> = {};
vi.mock("@tanstack/react-router", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useNavigate: () => navigateMock,
    useSearch: () => searchState,
}));

import { useChargeCategoryTableState } from "@/features/master/charge-category/use.charge-category";

beforeEach(() => { navigateMock.mockReset(); searchState = {}; vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("useChargeCategoryTableState", () => {
    test("a URL search change (back/forward) updates the returned search value", async () => {
        searchState = { search: "freight", page: 2 };
        const { result, rerender } = renderHook(() => useChargeCategoryTableState());
        expect(result.current.search).toBe("freight");

        searchState = { search: "handling", page: 1 };
        rerender();
        await act(async () => { await vi.advanceTimersByTimeAsync(1000); });

        expect(result.current.search).toBe("handling");
        expect(navigateMock).not.toHaveBeenCalled();
    });

    test("a deep link does not reset the page on mount", async () => {
        searchState = { search: "freight", page: 2 };
        renderHook(() => useChargeCategoryTableState());
        await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
        expect(navigateMock).not.toHaveBeenCalled();
    });

    test("typing commits the search once and returns to page 1", async () => {
        searchState = { page: 3 };
        const { result } = renderHook(() => useChargeCategoryTableState());
        act(() => { result.current.setSearch("pos"); });
        await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
        expect(navigateMock).toHaveBeenCalledTimes(1);
        const arg = navigateMock.mock.calls[0]?.[0] as { search: (prev: Record<string, unknown>) => Record<string, unknown> };
        expect(arg.search({ page: 3, take: 25 })).toEqual({ page: 1, take: 25, search: "pos" });
    });
});
