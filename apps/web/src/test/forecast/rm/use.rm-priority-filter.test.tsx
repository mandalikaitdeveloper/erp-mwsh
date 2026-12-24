/** @vitest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

const navigateMock = vi.fn();
let searchState: Record<string, unknown> = {};
vi.mock("@tanstack/react-router", () => ({
    useNavigate: () => navigateMock,
    useSearch: () => searchState,
}));

import { useForecastRmTableState } from "@/features/forecast/rm/use.rm";
import { useForecastRmTmpTableState } from "@/features/forecast/rm/use.rm-tmp";

type Navigate = { search: (prev: Record<string, unknown>) => Record<string, unknown> };

function wrapper({ children }: { children: ReactNode }) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const lastSearch = (prev: Record<string, unknown>): Record<string, unknown> =>
    (navigateMock.mock.calls.at(-1)?.[0] as Navigate).search(prev);

beforeEach(() => {
    navigateMock.mockReset();
    searchState = {};
});

// The Priority filter of the list screens (ui.md → List state in the URL, AC3, BR2, P4-R4-F6): both list callers.
describe.each([
    ["useForecastRmTableState (/forecast/rm)", useForecastRmTableState],
    ["useForecastRmTmpTableState (/forecast/rm-tmp)", useForecastRmTmpTableState],
] as const)("%s Priority filter", (_name, useTableState) => {
    test("reads priority from the URL and passes it to the request", () => {
        searchState = { group: "FFO", priority: "PRIORITY" };

        const { result } = renderHook(() => useTableState(), { wrapper });

        expect(result.current.priority).toBe("PRIORITY");
        expect(result.current.queryParams.priority).toBe("PRIORITY");
    });

    test("sends no priority when the URL has none", () => {
        searchState = { group: "FFO" };

        const { result } = renderHook(() => useTableState(), { wrapper });

        expect(result.current.priority).toBeUndefined();
        expect(result.current.queryParams).not.toHaveProperty("priority", "PRIORITY");
        expect(result.current.queryParams.priority).toBeUndefined();
    });

    test("setPriority changes the URL param and resets the page to 1", () => {
        searchState = { group: "FFO", page: 4 };
        const { result } = renderHook(() => useTableState(), { wrapper });

        result.current.setPriority("NON_PRIORITY");

        expect(lastSearch({ group: "FFO", page: 4 })).toMatchObject({ group: "FFO", priority: "NON_PRIORITY", page: 1 });
    });

    test("setPriority with no value clears the filter and resets the page", () => {
        searchState = { group: "FFO", page: 4, priority: "PRIORITY" };
        const { result } = renderHook(() => useTableState(), { wrapper });

        result.current.setPriority(undefined);

        expect(lastSearch({ group: "FFO", page: 4, priority: "PRIORITY" })).toMatchObject({ priority: undefined, page: 1 });
    });

    test("the reset of the filters clears priority and keeps the group", () => {
        searchState = { group: "FFO", page: 4, priority: "PRIORITY", search: "oil" };
        const { result } = renderHook(() => useTableState(), { wrapper });

        result.current.resetFilters();

        expect(lastSearch(searchState)).toMatchObject({ group: "FFO", priority: undefined, search: undefined, page: 1 });
    });
});
