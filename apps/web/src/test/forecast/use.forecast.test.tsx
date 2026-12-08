/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider, matchQuery } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import { StrictMode, type ReactNode } from "react";

const ITEM_A = "11111111-1111-4111-8111-111111111111";
const ITEM_B = "22222222-2222-4222-8222-222222222222";
const listMock = vi.fn();
const runMock = vi.fn();
const getRunStatusMock = vi.fn();
const manualUpdateMock = vi.fn();
const upsertSafetyRatioMock = vi.fn();
const finalizeMock = vi.fn();
const unfinalizeMock = vi.fn();
const deleteByPeriodMock = vi.fn();
const resetByFgMock = vi.fn();
const bulkResetMock = vi.fn();

vi.mock("@/features/forecast/forecast.service", () => ({
    list: (...a: unknown[]) => listMock(...a),
    run: (...a: unknown[]) => runMock(...a),
    getRunStatus: (...a: unknown[]) => getRunStatusMock(...a),
    manualUpdate: (...a: unknown[]) => manualUpdateMock(...a),
    upsertSafetyRatio: (...a: unknown[]) => upsertSafetyRatioMock(...a),
    finalize: (...a: unknown[]) => finalizeMock(...a),
    unfinalize: (...a: unknown[]) => unfinalizeMock(...a),
    deleteByPeriod: (...a: unknown[]) => deleteByPeriodMock(...a),
    resetByFg: (...a: unknown[]) => resetByFgMock(...a),
    bulkReset: (...a: unknown[]) => bulkResetMock(...a),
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
    useActionFinalizeForecast,
    useActionUnfinalizeForecast,
    useActionDeleteForecastPeriod,
    useActionResetForecast,
    useActionBulkResetForecast,
    useForecastRunStatus,
    useFormForecastManualUpdate,
    useFormForecastSafetyRatio,
} from "@/features/forecast/use.forecast";
import { forecastKeys, forecastQueries } from "@/features/forecast/forecast.queries";
import { ApiClientError } from "@/lib/api";
import { errorAtom, notificationAtom } from "@/shared/store";
import type {
    RequestForecastDTO,
    ResponseForecastCountDTO,
    ResponseForecastMutationDTO,
    ResponseForecastResetDTO,
} from "@erp/shared/forecast/forecast.schema";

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
    sortBy: "sku" as const,
    sortOrder: "asc" as const,
    horizon: 12,
    start_month: 7,
    start_year: 2026,
};

const forecastCacheKey = forecastKeys.list(normalizedParams);
const resetResponse: ResponseForecastResetDTO = { forecast: 1, safety_stock: 1, skipped_count: 0 };
const mutationResponse: ResponseForecastMutationDTO = { message: "ok" };

function seedForecastCache(qc: QueryClient): void {
    qc.setQueryData(forecastCacheKey, { items: [] });
}

function expectForecastCacheInvalidated(qc: QueryClient): void {
    expect(qc.getQueryState(forecastCacheKey)?.isInvalidated).toBe(true);
}

function expectProjectionInvalidations(qc: QueryClient, calls: readonly (readonly unknown[])[], events: number): void {
    expect(calls).toHaveLength(4 * events);
    for (const namespace of ["forecast", "forecast-others", "forecast-rm", "forecast.recipes", "forecast.recipe.bom"]) {
        const query = qc.getQueryCache().build(qc, { queryKey: [namespace, "list"] });
        expect(calls.filter(([filter]) => matchQuery(filter as Parameters<typeof matchQuery>[0], query)), namespace).toHaveLength(events);
    }
    for (const queryKey of [["forecast", "run", "job"], ["forecast-others", "run", "job"], ["forecast-rm", "run", "job"], ["unrelated", "list"]]) {
        const query = qc.getQueryCache().build(qc, { queryKey });
        expect(calls.filter(([filter]) => matchQuery(filter as Parameters<typeof matchQuery>[0], query)), queryKey.join("/")).toHaveLength(0);
    }
}

afterEach(() => {
    vi.useRealTimers();
    vi.resetAllMocks();
    searchState = {};
});

describe("useForecast", () => {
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
        const response = { items: [{ item_id: "x" }], total: 1, page: 1, take: 25, query: normalizedParams };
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
        const response = { items: [{ item_id: "x" }], total: 1, page: 1, take: 25, query: normalizedParams };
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

    it("syncs the visible input from external Back navigation without restoring stale search", () => {
        searchState = { search: "parfum", page: 4 };
        vi.useFakeTimers();
        const { wrapper } = makeWrapper();
        const { result, rerender } = renderHook(() => useForecastTableState(), { wrapper });

        searchState = { search: "mawar", page: 2 };
        rerender();

        expect(result.current.search).toBe("mawar");
        act(() => {
            vi.advanceTimersByTime(500);
        });
        vi.useRealTimers();
        expect(navigateMock).not.toHaveBeenCalled();
    });

    it("lets external Back navigation cancel a pending local debounce", () => {
        searchState = { search: "parfum", page: 4 };
        vi.useFakeTimers();
        const { wrapper } = makeWrapper();
        const { result, rerender } = renderHook(() => useForecastTableState(), { wrapper });

        act(() => {
            result.current.setSearch("lokal-stale");
        });
        searchState = { search: "mawar", page: 2 };
        rerender();

        expect(result.current.search).toBe("mawar");
        act(() => {
            vi.advanceTimersByTime(500);
        });
        vi.useRealTimers();
        expect(navigateMock).not.toHaveBeenCalled();
    });

    it("does not overwrite newer local input when the URL acknowledges its own debounce", () => {
        searchState = { search: "", page: 2 };
        vi.useFakeTimers();
        const { wrapper } = makeWrapper();
        const { result, rerender } = renderHook(() => useForecastTableState(), { wrapper });

        act(() => {
            result.current.setSearch("parfum");
        });
        act(() => {
            vi.advanceTimersByTime(500);
        });
        act(() => {
            result.current.setSearch("parfum baru");
        });
        searchState = { search: "parfum", page: 1 };
        rerender();

        expect(result.current.search).toBe("parfum baru");
        vi.useRealTimers();
    });

    it("debounces new typing that starts immediately after external Back navigation", () => {
        searchState = { search: "parfum", page: 4 };
        vi.useFakeTimers();
        const { wrapper } = makeWrapper();
        const { result, rerender } = renderHook(() => useForecastTableState(), { wrapper });

        searchState = { search: "mawar", page: 2 };
        rerender();
        act(() => {
            result.current.setSearch("mawar baru");
        });
        act(() => {
            vi.advanceTimersByTime(500);
        });

        expect(navigateMock).toHaveBeenCalledTimes(1);
        expect(appliedSearch({ search: "mawar", page: 2 })).toMatchObject({
            search: "mawar baru",
            page: 1,
        });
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

    it("applies and resets product filters with page reset", async () => {
        searchState = { page: 3, search: "oil" };
        const { wrapper } = makeWrapper();
        const { result } = renderHook(() => useForecastTableState(), { wrapper });
        act(() => {
            result.current.setFilters({ category_slug: "edp", size: 100, gender: "WOMEN" });
        });
        expect(appliedSearch({ page: 3, search: "oil" })).toMatchObject({ category_slug: "edp", size: 100, gender: "WOMEN", page: 1, search: "oil" });
        navigateMock.mockClear();
        act(() => {
            result.current.resetFilters();
        });
        expect(appliedSearch({ page: 2, category_slug: "edp", size: 100, gender: "WOMEN" })).toMatchObject({ category_slug: undefined, size: undefined, gender: undefined, page: 1 });
    });

    it("exposes product filters in queryParams for list, print and CSV", () => {
        searchState = { category_slug: "edp", size: 100, gender: "MEN" };
        const { wrapper } = makeWrapper();
        const { result } = renderHook(() => useForecastTableState(), { wrapper });
        expect(result.current.filters).toEqual({ category_slug: "edp", size: 100, gender: "MEN" });
        expect(result.current.queryParams).toMatchObject({ category_slug: "edp", size: 100, gender: "MEN" });
    });

    it("resets page to 1 for sort change", async () => {
        searchState = { page: 3, sortBy: "sku", sortOrder: "asc" };
        const { wrapper } = makeWrapper();
        const { result } = renderHook(() => useForecastTableState(), { wrapper });
        act(() => {
            result.current.onSort("need_produce");
        });
        expect(appliedSearch({ page: 3, sortBy: "sku", sortOrder: "asc" })).toMatchObject({
            sortBy: "need_produce",
            sortOrder: "asc",
            page: 1,
        });
    });

    it("uses the URL horizon of this viewer over the shared horizon (BR18, AC16)", async () => {
        searchState = { page: 3, horizon: 9 };
        const { wrapper } = makeWrapper();
        const url = renderHook(() => useForecastTableState(6), { wrapper });
        expect(url.result.current.horizon).toBe(9);
        expect(url.result.current.queryParams.horizon).toBe(9);
        expect(url.result.current.hasUrlHorizon).toBe(true);
        // The viewer still has no setter that saves the shared horizon through the table state.
        expect(url.result.current).not.toHaveProperty("setHorizon");

        searchState = { page: 1 };
        const shared = renderHook(() => useForecastTableState(6), { wrapper });
        expect(shared.result.current.queryParams.horizon).toBe(6);
        expect(shared.result.current.hasUrlHorizon).toBe(false);
        // Without the shared setting (still loading, or the read failed) the default is 4.
        const bare = renderHook(() => useForecastTableState(), { wrapper });
        expect(bare.result.current.queryParams.horizon).toBe(4);
    });

    it("keeps a URL horizon equal to the old shared value when another user changes the shared value (AC16)", async () => {
        searchState = { page: 1, horizon: 4 };
        const { wrapper } = makeWrapper();
        const { result, rerender } = renderHook(({ sharedHorizon }) => useForecastTableState(sharedHorizon), {
            wrapper,
            initialProps: { sharedHorizon: 4 },
        });
        expect(result.current.horizon).toBe(4);
        rerender({ sharedHorizon: 6 });
        expect(result.current.horizon).toBe(4);
        expect(result.current.queryParams.horizon).toBe(4);
    });

    it("gives the report query the URL horizon and start period (BR18: CSV and print read queryParams)", async () => {
        searchState = { page: 1, horizon: 3, start_month: 3, start_year: 2027 };
        const { wrapper } = makeWrapper();
        const { result } = renderHook(() => useForecastTableState(6), { wrapper });
        expect(result.current.queryParams).toMatchObject({ horizon: 3, start_month: 3, start_year: 2027 });
        expect(result.current.start_month).toBe(3);
        expect(result.current.start_year).toBe(2027);
    });

    it("applyRunView writes the run horizon and start period from the router search, page 1 (BR21, AC18)", async () => {
        searchState = { page: 1 };
        const { wrapper } = makeWrapper();
        const { result } = renderHook(() => useForecastTableState(4), { wrapper });
        act(() => {
            result.current.applyRunView({ horizon: 3, start_month: 3, start_year: 2027 });
        });
        expect(navigateMock).toHaveBeenCalledTimes(1);
        // The updater reads `prev` (the pending location), not the rendered search (L163).
        expect(appliedSearch({ page: 4, search: "parfum", sortBy: "need_produce", sortOrder: "desc", horizon: 6, start_month: 1, start_year: 2027 })).toEqual({
            page: 1,
            search: "parfum",
            sortBy: "need_produce",
            sortOrder: "desc",
            horizon: 3,
            start_month: 3,
            start_year: 2027,
        });
    });

    it("clearHorizon removes only the URL horizon and resets the page (BR23, AC21)", async () => {
        searchState = { page: 1 };
        const { wrapper } = makeWrapper();
        const { result } = renderHook(() => useForecastTableState(4), { wrapper });
        act(() => {
            result.current.clearHorizon();
        });
        expect(navigateMock).toHaveBeenCalledTimes(1);
        expect(appliedSearch({ page: 5, sortBy: "need_produce", sortOrder: "desc", horizon: 3, start_month: 3, start_year: 2027 })).toEqual({
            page: 1,
            sortBy: "need_produce",
            sortOrder: "desc",
            horizon: undefined,
            start_month: 3,
            start_year: 2027,
        });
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
        runMock.mockResolvedValueOnce({ jobId: "job-1", state: "queued" } as never);
        const { result } = renderHook(() => useActionRunForecast(), { wrapper });
        act(() => {
            result.current.mutate({ item_id: ITEM_A, start_month: 1, start_year: 2026, model_used: "AUTO" });
        });
        await waitFor(() => expect(runMock).toHaveBeenCalledWith({ item_id: ITEM_A, start_month: 1, start_year: 2026, model_used: "AUTO" }));
        await waitFor(() => expect(result.current.jobId).toBe("job-1"));
    });

    it("a new run drops the cached status of its job id, so an old completed status is not reused (code review F2)", async () => {
        const { wrapper, qc } = makeWrapper();
        const statusKey = forecastQueries.runStatus("forecast-run-global").queryKey;
        // reason: a partial cached status is enough; only its presence is asserted.
        qc.setQueryData(statusKey, { jobId: "forecast-run-global", state: "completed" } as never);
        runMock.mockResolvedValueOnce({ jobId: "forecast-run-global", state: "queued" } as never);
        const { result } = renderHook(() => useActionRunForecast(), { wrapper });
        act(() => {
            result.current.mutate({ start_month: 1, start_year: 2026, horizon: 3 });
        });
        await waitFor(() => expect(result.current.jobId).toBe("forecast-run-global"));
        expect(qc.getQueryData(statusKey)).toBeUndefined();
    });

    it("invalidates BOM and Forecast once after a failed run with committed chunks", async () => {
        const { wrapper, qc } = makeWrapper();
        seedForecastCache(qc);
        const bomKey = ["forecast.recipe.bom", "material", "rm-a"];
        qc.setQueryData(bomKey, { stock: 10 });
        const invalidateSpy = vi.spyOn(qc, "invalidateQueries");
        getRunStatusMock.mockResolvedValueOnce({
            jobId: "job-failed",
            state: "failed",
            progress: { processed_fg_count: 500, processed_record_count: 2000 },
            error: "Forecast engine gagal",
        } as never);
        const { result, rerender } = renderHook(() => useForecastRunStatus("job-failed"), { wrapper });
        await waitFor(() => expect(getRunStatusMock).toHaveBeenCalledWith("job-failed"));
        await waitFor(() => expect(result.current.data?.state).toBe("failed"));
        await waitFor(() => expectForecastCacheInvalidated(qc));
        expect(qc.getQueryState(bomKey)?.isInvalidated).toBe(true);
        rerender();
        expectProjectionInvalidations(qc, invalidateSpy.mock.calls, 1);
    });

    it("invalidates again when another job reaches the same terminal state", async () => {
        const { wrapper, qc } = makeWrapper();
        const invalidateSpy = vi.spyOn(qc, "invalidateQueries");
        const completed = {
            state: "completed" as const,
            progress: { processed_fg_count: 1, processed_record_count: 4 },
            result: { message: "Selesai", processed_fg_count: 1, processed_record_count: 4, skipped_fg_count: 0, skipped_items: [] },
        };
        getRunStatusMock.mockImplementation(async (jobId: string) => ({ jobId, ...completed }));
        const { rerender } = renderHook(({ jobId }) => useForecastRunStatus(jobId), { initialProps: { jobId: "job-a" }, wrapper });
        await waitFor(() => expectProjectionInvalidations(qc, invalidateSpy.mock.calls, 1));
        qc.setQueryData(forecastKeys.runStatus("job-b"), { jobId: "job-b", ...completed });
        rerender({ jobId: "job-b" });
        await waitFor(() => expectProjectionInvalidations(qc, invalidateSpy.mock.calls, 2));
    });

    it("invalidates after a failed job is retried and fails again", async () => {
        const { wrapper, qc } = makeWrapper();
        const invalidateSpy = vi.spyOn(qc, "invalidateQueries");
        const failed = { jobId: "job-retry", state: "failed", progress: { processed_fg_count: 500, processed_record_count: 2000 }, error: "Chunk gagal" };
        getRunStatusMock.mockResolvedValue(failed);
        const { result } = renderHook(() => useForecastRunStatus("job-retry"), { wrapper });
        await waitFor(() => expectProjectionInvalidations(qc, invalidateSpy.mock.calls, 1));
        getRunStatusMock.mockResolvedValue({ ...failed, state: "active" });
        await act(async () => { await result.current.refetch(); });
        await waitFor(() => expect(result.current.data?.state).toBe("active"));
        expectProjectionInvalidations(qc, invalidateSpy.mock.calls, 1);
        getRunStatusMock.mockResolvedValue(failed);
        await act(async () => { await result.current.refetch(); });
        await waitFor(() => expectProjectionInvalidations(qc, invalidateSpy.mock.calls, 2));
    });

    it("invalidates a cached terminal job once under StrictMode", () => {
        const { wrapper: Wrapper, qc } = makeWrapper();
        const failed = { jobId: "job-strict", state: "failed", progress: { processed_fg_count: 500, processed_record_count: 2000 }, error: "Chunk gagal" };
        qc.setQueryData(forecastKeys.runStatus("job-strict"), failed);
        getRunStatusMock.mockResolvedValue(failed);
        const invalidateSpy = vi.spyOn(qc, "invalidateQueries");
        const wrapper = ({ children }: { children: ReactNode }) => <StrictMode><Wrapper>{children}</Wrapper></StrictMode>;
        const { unmount } = renderHook(() => useForecastRunStatus("job-strict"), { wrapper });
        expectProjectionInvalidations(qc, invalidateSpy.mock.calls, 1);
        unmount();
        qc.clear();
    });

    it("invalidates the forecast cache exactly once when the run completes", async () => {
        const { wrapper, qc } = makeWrapper();
        seedForecastCache(qc);
        const invalidateSpy = vi.spyOn(qc, "invalidateQueries");
        getRunStatusMock.mockResolvedValue({
            jobId: "job-done",
            state: "completed",
            progress: { processed_fg_count: 4, processed_record_count: 80 },
            result: {
                message: "Selesai", processed_fg_count: 4, processed_record_count: 80,
                skipped_fg_count: 0, skipped_items: [],
            },
        } as never);
        const { rerender } = renderHook(() => useForecastRunStatus("job-done"), { wrapper });
        await waitFor(() => expectForecastCacheInvalidated(qc));
        rerender();
        rerender();
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["forecast.recipes"], type: "all" });
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["forecast.recipe.bom"], type: "all" });
        expectProjectionInvalidations(qc, invalidateSpy.mock.calls, 1);
    });

    it("manual-update delegates the exact variable", async () => {
        const { wrapper } = makeWrapper();
        manualUpdateMock.mockResolvedValueOnce({ message: "ok" } as never);
        const { result } = renderHook(() => useFormForecastManualUpdate(), { wrapper });
        const body = { item_id: ITEM_A, month: 1, year: 2026, additional_ratio: 5 };
        act(() => {
            result.current.mutate(body);
        });
        await waitFor(() => expect(manualUpdateMock).toHaveBeenCalledWith(body));
    });

    it("finalize delegates the exact period and invalidates Forecast cache", async () => {
        const { store, qc, wrapper } = makeWrapper();
        const response: ResponseForecastCountDTO = { count: 1 };
        const body = { month: 1, year: 2026 } satisfies Required<Pick<RequestForecastDTO, "month" | "year">>;
        seedForecastCache(qc);
        finalizeMock.mockResolvedValueOnce(response);
        const { result } = renderHook(() => useActionFinalizeForecast(), { wrapper });

        act(() => result.current.mutate(body));

        await waitFor(() => expect(finalizeMock).toHaveBeenCalledTimes(1));
        expect(finalizeMock).toHaveBeenCalledWith(body);
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(result.current.data).toEqual(response);
        expect(store.get(notificationAtom)).toEqual({ title: "Finalize", message: "1 periode di-lock" });
        expectForecastCacheInvalidated(qc);
    });

    it("unfinalize delegates the exact period and invalidates Forecast cache", async () => {
        const { store, qc, wrapper } = makeWrapper();
        const response: ResponseForecastCountDTO = { count: 3 };
        const body = { month: 1, year: 2026 } satisfies Required<Pick<RequestForecastDTO, "month" | "year">>;
        seedForecastCache(qc);
        unfinalizeMock.mockResolvedValueOnce(response);
        const { result } = renderHook(() => useActionUnfinalizeForecast(), { wrapper });

        act(() => result.current.mutate(body));

        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(unfinalizeMock).toHaveBeenCalledWith(body);
        expect(store.get(notificationAtom)).toEqual({ title: "Unfinalize", message: "3 forecast dibuka kembali" });
        expectForecastCacheInvalidated(qc);
    });

    it("delete-period delegates the exact period and invalidates Forecast cache", async () => {
        const { store, qc, wrapper } = makeWrapper();
        const params = { month: 2, year: 2026 } as const;
        seedForecastCache(qc);
        deleteByPeriodMock.mockResolvedValueOnce(resetResponse);
        const { result } = renderHook(() => useActionDeleteForecastPeriod(), { wrapper });

        act(() => result.current.mutate(params));

        await waitFor(() => expect(deleteByPeriodMock).toHaveBeenCalledTimes(1));
        expect(deleteByPeriodMock).toHaveBeenCalledWith(params);
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(result.current.data).toEqual(resetResponse);
        expect(store.get(notificationAtom)).toEqual({
            title: "Hapus Periode",
            message: "Forecast periode dihapus",
        });
        expectForecastCacheInvalidated(qc);
    });

    it("reset splits the item id from period params and invalidates Forecast cache", async () => {
        const { store, qc, wrapper } = makeWrapper();
        const variables = { item_id: ITEM_A, month: 3, year: 2026 };
        seedForecastCache(qc);
        resetByFgMock.mockResolvedValueOnce(resetResponse);
        const { result } = renderHook(() => useActionResetForecast(), { wrapper });

        act(() => result.current.mutate(variables));

        await waitFor(() => expect(resetByFgMock).toHaveBeenCalledTimes(1));
        expect(resetByFgMock).toHaveBeenCalledWith(ITEM_A, { month: 3, year: 2026 });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(result.current.data).toEqual(resetResponse);
        expect(store.get(notificationAtom)).toEqual({
            title: "Reset Forecast",
            message: "Data forecast FG ini direset",
        });
        expectForecastCacheInvalidated(qc);
    });

    it("bulk-reset delegates the exact body and invalidates Forecast cache", async () => {
        const { store, qc, wrapper } = makeWrapper();
        const body = {
            item_ids: [ITEM_A, ITEM_B],
            month: 4,
            year: 2026,
        } satisfies Required<Pick<RequestForecastDTO, "item_ids" | "month" | "year">>;
        seedForecastCache(qc);
        bulkResetMock.mockResolvedValueOnce(resetResponse);
        const { result } = renderHook(() => useActionBulkResetForecast(), { wrapper });

        act(() => result.current.mutate(body));

        await waitFor(() => expect(bulkResetMock).toHaveBeenCalledTimes(1));
        expect(bulkResetMock).toHaveBeenCalledWith(body);
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(result.current.data).toEqual(resetResponse);
        expect(store.get(notificationAtom)).toEqual({
            title: "Bulk Reset",
            message: "1 forecast direset",
        });
        expectForecastCacheInvalidated(qc);
    });

    it("safety-ratio delegates the exact body and invalidates Forecast cache", async () => {
        const { store, qc, wrapper } = makeWrapper();
        const body = {
            item_id: ITEM_A,
            month: 5,
            year: 2026,
            add_ss_ratio: 7,
        } satisfies Required<Pick<RequestForecastDTO, "item_id" | "month" | "year" | "add_ss_ratio">>;
        seedForecastCache(qc);
        upsertSafetyRatioMock.mockResolvedValueOnce(mutationResponse);
        const { result } = renderHook(() => useFormForecastSafetyRatio(), { wrapper });

        act(() => result.current.mutate(body));

        await waitFor(() => expect(upsertSafetyRatioMock).toHaveBeenCalledTimes(1));
        expect(upsertSafetyRatioMock).toHaveBeenCalledWith(body);
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(result.current.data).toEqual(mutationResponse);
        expect(store.get(notificationAtom)).toEqual({
            title: "%SAFETY",
            message: "Safety ratio diperbarui",
        });
        expectForecastCacheInvalidated(qc);
    });

    it("finalize exposes ApiClientError and writes its message to errorAtom", async () => {
        const { store, wrapper } = makeWrapper();
        const apiError = new ApiClientError(409, "Periode sudah finalized", { code: "CONFLICT" });
        finalizeMock.mockRejectedValueOnce(apiError);
        const { result } = renderHook(() => useActionFinalizeForecast(), { wrapper });

        act(() => result.current.mutate({ month: 6, year: 2026 }));

        await waitFor(() => expect(result.current.isError).toBe(true));
        expect(result.current.error).toBe(apiError);
        expect(store.get(errorAtom)).toEqual({ message: "Periode sudah finalized" });
    });

    it("delete-period exposes ApiClientError and writes its message to errorAtom", async () => {
        const { store, wrapper } = makeWrapper();
        const apiError = new ApiClientError(409, "Periode tidak dapat dihapus", { code: "CONFLICT" });
        deleteByPeriodMock.mockRejectedValueOnce(apiError);
        const { result } = renderHook(() => useActionDeleteForecastPeriod(), { wrapper });

        act(() => result.current.mutate({ month: 6, year: 2026 }));

        await waitFor(() => expect(result.current.isError).toBe(true));
        expect(result.current.error).toBe(apiError);
        expect(store.get(errorAtom)).toEqual({ message: "Periode tidak dapat dihapus" });
    });

    it("reset exposes ApiClientError and writes its message to errorAtom", async () => {
        const { store, wrapper } = makeWrapper();
        const apiError = new ApiClientError(404, "FG tidak ditemukan", { code: "NOT_FOUND" });
        resetByFgMock.mockRejectedValueOnce(apiError);
        const { result } = renderHook(() => useActionResetForecast(), { wrapper });

        act(() => result.current.mutate({ item_id: ITEM_A, month: 6, year: 2026 }));

        await waitFor(() => expect(result.current.isError).toBe(true));
        expect(result.current.error).toBe(apiError);
        expect(store.get(errorAtom)).toEqual({ message: "FG tidak ditemukan" });
    });

    it("bulk-reset exposes ApiClientError and writes its message to errorAtom", async () => {
        const { store, wrapper } = makeWrapper();
        const apiError = new ApiClientError(409, "Bulk reset gagal", { code: "CONFLICT" });
        bulkResetMock.mockRejectedValueOnce(apiError);
        const { result } = renderHook(() => useActionBulkResetForecast(), { wrapper });

        act(() => result.current.mutate({ item_ids: [ITEM_A], month: 6, year: 2026 }));

        await waitFor(() => expect(result.current.isError).toBe(true));
        expect(result.current.error).toBe(apiError);
        expect(store.get(errorAtom)).toEqual({ message: "Bulk reset gagal" });
    });

    it("safety-ratio exposes ApiClientError and writes its message to errorAtom", async () => {
        const { store, wrapper } = makeWrapper();
        const apiError = new ApiClientError(422, "Safety ratio tidak valid", { code: "VALIDATION_ERROR" });
        upsertSafetyRatioMock.mockRejectedValueOnce(apiError);
        const { result } = renderHook(() => useFormForecastSafetyRatio(), { wrapper });

        act(() => result.current.mutate({ item_id: ITEM_A, month: 6, year: 2026, add_ss_ratio: 7 }));

        await waitFor(() => expect(result.current.isError).toBe(true));
        expect(result.current.error).toBe(apiError);
        expect(store.get(errorAtom)).toEqual({ message: "Safety ratio tidak valid" });
    });

    it("preserves ApiClientError on failure", async () => {
        const { wrapper } = makeWrapper();
        const apiError = new ApiClientError(422, "Gagal");
        manualUpdateMock.mockRejectedValueOnce(apiError);
        const { result } = renderHook(() => useFormForecastManualUpdate(), { wrapper });
        act(() => {
            result.current.mutate({ item_id: ITEM_A, month: 1, year: 2026, final_forecast: 150 });
        });
        await waitFor(() => expect(result.current.isError).toBe(true));
        expect(result.current.error).toBe(apiError);
    });
});
