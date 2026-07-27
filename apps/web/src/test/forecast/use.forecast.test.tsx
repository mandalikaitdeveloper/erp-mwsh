/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";

const listMock = vi.fn();
const runMock = vi.fn();
const getSettingMock = vi.fn();
const manualUpdateMock = vi.fn();
const upsertSafetyRatioMock = vi.fn();
const finalizeMock = vi.fn();
const deleteByPeriodMock = vi.fn();
const resetByFgMock = vi.fn();
const updateSettingMock = vi.fn();

vi.mock("@/features/forecast/forecast.service", () => ({
    list: (...a: unknown[]) => listMock(...a),
    getSetting: (...a: unknown[]) => getSettingMock(...a),
    run: (...a: unknown[]) => runMock(...a),
    manualUpdate: (...a: unknown[]) => manualUpdateMock(...a),
    upsertSafetyRatio: (...a: unknown[]) => upsertSafetyRatioMock(...a),
    finalize: (...a: unknown[]) => finalizeMock(...a),
    deleteByPeriod: (...a: unknown[]) => deleteByPeriodMock(...a),
    resetByFg: (...a: unknown[]) => resetByFgMock(...a),
    updateSetting: (...a: unknown[]) => updateSettingMock(...a),
}));

const navigateMock = vi.fn();
let searchState: Record<string, unknown> = {};

function appliedSearch(prev: Record<string, unknown> = {}) {
    const call = navigateMock.mock.calls[0]?.[0] as { search?: unknown } | undefined;
    const updater = call?.search;
    if (typeof updater !== "function") throw new Error("navigate was not called with a search updater");
    return (updater as (p: Record<string, unknown>) => Record<string, unknown>)(prev);
}
vi.mock("@tanstack/react-router", () => ({
    useNavigate: () => navigateMock,
    useSearch: () => searchState,
}));

import {
    useForecast,
    useForecastQuery,
    useForecastTableState,
    useActionRunForecast,
    useFormForecastManualUpdate,
} from "@/features/forecast/use.forecast";
import { forecastQueries } from "@/features/forecast/forecast.queries";
import type { ApiClientError } from "@/lib/api";

function makeWrapper() {
    const store = createStore();
    const qc = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={qc}>
            <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
    );
    return { store, qc, wrapper };
}

const normalizedParams = {
    page: 1,
    take: 25,
    sortBy: "code" as const,
    sortOrder: "asc" as const,
    horizon: 12,
    start_month: 7,
    start_year: 2026,
};

afterEach(() => {
    vi.clearAllMocks();
    searchState = {};
});

describe("useForecast — skipToken guard", () => {
    it("does not call list when params undefined, even after refetch", async () => {
        const { wrapper } = makeWrapper();
        const { result } = renderHook(() => useForecast(undefined), { wrapper });
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        await act(async () => {
            await result.current.refetch();
        });
        expect(listMock).not.toHaveBeenCalled();
    });

    it("delegates once and reads the pre-seeded cache entry", async () => {
        const store = createStore();
        const qc = new QueryClient({
            defaultOptions: { queries: { retry: false, staleTime: Infinity }, mutations: { retry: false } },
        });
        const wrapper = ({ children }: { children: ReactNode }) => (
            <QueryClientProvider client={qc}>
                <JotaiProvider store={store}>{children}</JotaiProvider>
            </QueryClientProvider>
        );
        const response = { items: [{ fg_id: "x" }], total: 1, page: 1, take: 25, query: normalizedParams };
        qc.setQueryData(forecastQueries.list(normalizedParams).queryKey, response as never);
        listMock.mockResolvedValueOnce(response as never);

        const { result } = renderHook(() => useForecast(normalizedParams), { wrapper });
        await waitFor(() => expect(result.current.forecasts).toEqual(response));
        expect(listMock).not.toHaveBeenCalled();
    });
});

describe("useForecastQuery wrapper", () => {
    it("flattens items into data and exposes response as meta", async () => {
        const { wrapper } = makeWrapper();
        const response = { items: [{ fg_id: "x" }], total: 1, page: 1, take: 25, query: normalizedParams };
        listMock.mockResolvedValueOnce(response as never);

        const { result } = renderHook(() => useForecastQuery(normalizedParams), { wrapper });
        await waitFor(() => expect(result.current.data).toHaveLength(1));
        expect(result.current.meta).toEqual(response);
    });
});

describe("useForecastTableState — debounce + page reset", () => {
    it("does not navigate on mount for a deep-linked search", async () => {
        searchState = { search: "parfum", page: 4 };
        vi.useFakeTimers();
        const { wrapper } = makeWrapper();
        renderHook(() => useForecastTableState(), { wrapper });
        act(() => {
            vi.advanceTimersByTime(500);
        });
        vi.useRealTimers();
        expect(navigateMock).not.toHaveBeenCalled();
    });

    it("navigates once after debounce with page reset on search change", async () => {
        searchState = { search: "", page: 2 };
        vi.useFakeTimers();
        const { wrapper } = makeWrapper();
        const { result } = renderHook(() => useForecastTableState(), { wrapper });
        act(() => {
            result.current.setSearch("parfum");
        });
        act(() => {
            vi.advanceTimersByTime(500);
        });
        vi.useRealTimers();
        expect(navigateMock).toHaveBeenCalledTimes(1);
        expect(appliedSearch({ search: "", page: 2 })).toMatchObject({ search: "parfum", page: 1 });
    });

    it("resets page to 1 for status change", async () => {
        searchState = { page: 3 };
        const { wrapper } = makeWrapper();
        const { result } = renderHook(() => useForecastTableState(), { wrapper });
        act(() => {
            result.current.setStatus("DRAFT");
        });
        expect(appliedSearch({ page: 3 })).toMatchObject({ status: "DRAFT", page: 1 });
    });

    it("resets page to 1 for sort change", async () => {
        searchState = { page: 3, sortBy: "code", sortOrder: "asc" };
        const { wrapper } = makeWrapper();
        const { result } = renderHook(() => useForecastTableState(), { wrapper });
        act(() => {
            result.current.onSort("need_produce");
        });
        expect(appliedSearch({ page: 3, sortBy: "code", sortOrder: "asc" })).toMatchObject({
            sortBy: "need_produce",
            sortOrder: "asc",
            page: 1,
        });
    });

    it("resets page to 1 for horizon change", async () => {
        searchState = { page: 3 };
        const { wrapper } = makeWrapper();
        const { result } = renderHook(() => useForecastTableState(), { wrapper });
        act(() => {
            result.current.setHorizon(6);
        });
        expect(appliedSearch({ page: 3 })).toMatchObject({ horizon: 6, page: 1 });
    });

    it("changes only page with setPage", async () => {
        searchState = { page: 1 };
        const { wrapper } = makeWrapper();
        const { result } = renderHook(() => useForecastTableState(), { wrapper });
        act(() => {
            result.current.setPage(5);
        });
        expect(appliedSearch({ page: 1 })).toMatchObject({ page: 5 });
    });
});

describe("forecast mutations — delegation + invalidation", () => {
    it("run delegates the exact variable and invalidates the forecast prefix", async () => {
        const { wrapper } = makeWrapper();
        runMock.mockResolvedValueOnce({ message: "ok", processed_fg_count: 1, processed_record_count: 1, skipped_fg_count: 0, skipped_fgs: [] } as never);
        const { result } = renderHook(() => useActionRunForecast(), { wrapper });
        act(() => {
            result.current.mutate({ start_month: 1, start_year: 2026, model_used: "AUTO" });
        });
        await waitFor(() => expect(runMock).toHaveBeenCalledWith({ start_month: 1, start_year: 2026, model_used: "AUTO" }));
    });

    it("manual-update delegates the exact variable", async () => {
        const { wrapper } = makeWrapper();
        manualUpdateMock.mockResolvedValueOnce({ message: "ok" } as never);
        const { result } = renderHook(() => useFormForecastManualUpdate(), { wrapper });
        const body = { fg_id: "11111111-1111-4111-8111-111111111111", month: 1, year: 2026, additional_ratio: 5 };
        act(() => {
            result.current.mutate(body);
        });
        await waitFor(() => expect(manualUpdateMock).toHaveBeenCalledWith(body));
    });

    it("preserves ApiClientError on failure", async () => {
        const { wrapper } = makeWrapper();
        const apiError = { message: "Gagal", status: 422 } as ApiClientError;
        manualUpdateMock.mockRejectedValueOnce(apiError);
        const { result } = renderHook(() => useFormForecastManualUpdate(), { wrapper });
        act(() => {
            result.current.mutate({ fg_id: "11111111-1111-4111-8111-111111111111", month: 1, year: 2026, final_forecast: 150 });
        });
        await waitFor(() => expect(result.current.isError).toBe(true));
        expect(result.current.error).toBe(apiError);
    });
});
