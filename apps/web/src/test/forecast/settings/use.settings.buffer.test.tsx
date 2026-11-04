/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";

const navigateMock = vi.fn();
let searchState: Record<string, unknown> = {};

vi.mock("@tanstack/react-router", () => ({
    useNavigate: () => navigateMock,
    useSearch: () => searchState,
}));

import {
    FORECAST_SETTINGS_SECTION_VALUES,
    ForecastSettingsSearchSchema,
    resolveSettingsSection,
    useBufferTableState,
} from "@/features/forecast/settings/use.settings";

function makeWrapper() {
    const store = createStore();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={qc}>
            <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
    );
}

afterEach(() => {
    vi.clearAllMocks();
    searchState = {};
});

describe("buffer section URL state", () => {
    it("lists buffer as a settings section", () => {
        expect(FORECAST_SETTINGS_SECTION_VALUES).toContain("buffer");
        expect(resolveSettingsSection("buffer")).toBe("buffer");
    });

    it("parses ?section=buffer&is_active=true", () => {
        const parsed = ForecastSettingsSearchSchema.parse({ section: "buffer", is_active: "true" });

        expect(parsed.section).toBe("buffer");
        expect(parsed.is_active).toBe(true);
    });

    it("parses is_active=false as false, not absent", () => {
        const parsed = ForecastSettingsSearchSchema.parse({ section: "buffer", is_active: "false" });

        expect(parsed.is_active).toBe(false);
    });

    it("buffer table state defaults to take 20 and page 1", () => {
        searchState = { section: "buffer" };
        const { result } = renderHook(() => useBufferTableState(), { wrapper: makeWrapper() });

        expect(result.current.queryParams).toEqual({
            page: 1,
            take: 20,
            search: undefined,
            is_active: undefined,
        });
    });

    it("buffer table state reads search, is_active, page, and take from the URL", () => {
        searchState = { section: "buffer", search: "leb", is_active: true, page: 2, take: 50 };
        const { result } = renderHook(() => useBufferTableState(), { wrapper: makeWrapper() });

        expect(result.current.queryParams).toEqual({ page: 2, take: 50, search: "leb", is_active: true });
    });

    it("an is_active filter change resets page to 1", () => {
        searchState = { section: "buffer", page: 3 };
        const { result } = renderHook(() => useBufferTableState(), { wrapper: makeWrapper() });

        act(() => {
            result.current.setIsActive(true);
        });

        expect(navigateMock).toHaveBeenCalledTimes(1);
        const arg = navigateMock.mock.calls[0]?.[0] as { search: (prev: Record<string, unknown>) => unknown };
        expect(arg.search({ section: "buffer", page: 3 })).toEqual({
            section: "buffer",
            page: 1,
            is_active: true,
        });
    });

    it("clearing the is_active filter removes it and resets page to 1", () => {
        searchState = { section: "buffer", page: 3, is_active: true };
        const { result } = renderHook(() => useBufferTableState(), { wrapper: makeWrapper() });

        act(() => {
            result.current.setIsActive(undefined);
        });

        const arg = navigateMock.mock.calls[0]?.[0] as { search: (prev: Record<string, unknown>) => unknown };
        expect(arg.search({ section: "buffer", page: 3, is_active: true })).toEqual({
            section: "buffer",
            page: 1,
            is_active: undefined,
        });
    });

    it("a page size change resets page to 1", () => {
        searchState = { section: "buffer", page: 4 };
        const { result } = renderHook(() => useBufferTableState(), { wrapper: makeWrapper() });

        act(() => {
            result.current.setPageSize(50);
        });

        const arg = navigateMock.mock.calls[0]?.[0] as { search: (prev: Record<string, unknown>) => unknown };
        expect(arg.search({ section: "buffer", page: 4 })).toEqual({ section: "buffer", page: 1, take: 50 });
    });
});
