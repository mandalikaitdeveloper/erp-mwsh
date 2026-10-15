/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";

const navigateMock = vi.fn();
let searchState: Record<string, unknown> = {};
vi.mock("@tanstack/react-router", () => ({
    useNavigate: () => navigateMock,
    useSearch: () => searchState,
    useRouterState: () => ({}),
}));

import { useIntegrationClientTableState } from "@/features/integration-client/use.integration-client";

beforeEach(() => { navigateMock.mockReset(); searchState = {}; vi.useFakeTimers(); });

describe("useIntegrationClientTableState", () => {
    test("opening a deep link (page 2) does not reset the page on mount (review C2)", async () => {
        searchState = { page: 2, take: 25 };
        renderHook(() => useIntegrationClientTableState());
        await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
        expect(navigateMock).not.toHaveBeenCalled();
    });

    test("typing a new search commits it once, back to page 1", async () => {
        searchState = { page: 3 };
        const { result } = renderHook(() => useIntegrationClientTableState());
        act(() => result.current.setSearch("pos"));
        await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
        expect(navigateMock).toHaveBeenCalledTimes(1);
        const arg = navigateMock.mock.calls[0]?.[0] as { search: (prev: Record<string, unknown>) => Record<string, unknown> };
        expect(arg.search({ page: 3, take: 25 })).toEqual({ page: 1, take: 25, search: "pos" });
    });

    test("the URL search is mirrored into the input and not re-committed (Back navigation)", async () => {
        searchState = { search: "abc", page: 2 };
        const { result } = renderHook(() => useIntegrationClientTableState());
        expect(result.current.search).toBe("abc");
        await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
        expect(navigateMock).not.toHaveBeenCalled();
    });
});
