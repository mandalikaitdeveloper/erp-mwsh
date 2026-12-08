// Temporary Forecast FG view (docs/plans/2026-12-08-forecast-fg-tmp.md): a copy of
// useForecastTableState bound to /forecast/tmp. Every query reads without Safety Stock Toko and Gudang.
import { useCallback, useMemo } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { QueryForecastSchema, type QueryForecastDTO } from "@erp/shared/forecast/forecast.schema";
import type { z } from "zod";
import { getCurrentPeriod } from "../forecast.queries";

const ROUTE_ID = "/(application)/forecast/tmp";
const ROUTE_PATH = "/forecast/tmp";
// Mirrors `forecast_settings.fg_horizon_months` @default(4).
const DEFAULT_FORECAST_HORIZON = 4;

export function useForecastTmpTableState(sharedHorizon?: number) {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = useSearch({ from: ROUTE_ID });

    const patch = useCallback(
        (next: Partial<QueryForecastDTO>) =>
            navigate({ search: (prev) => ({ ...prev, ...next }) }),
        [navigate],
    );

    const commitSearch = useCallback((value: string) => {
        void patch({ search: value || undefined, page: 1 });
    }, [patch]);
    const { value: searchInput, setValue: setSearch } = useDebouncedUrlInput(search.search ?? "", commitSearch);

    const sortBy = search.sortBy ?? "code";
    const sortOrder = search.sortOrder ?? "asc";
    const onSort = useCallback(
        (key: string) => {
            const nextSortBy = key as QueryForecastDTO["sortBy"];
            const nextSortOrder =
                sortBy === key && sortOrder === "asc" ? "desc" : "asc";
            patch({ sortBy: nextSortBy, sortOrder: nextSortOrder, page: 1 });
        },
        [sortBy, sortOrder, patch],
    );

    // A `horizon` of the URL is this viewer's view (BR18): a completed global run writes it. Without
    // one the table shows the shared Forecast FG horizon; while that loads or fails, the default is 4.
    const horizon = search.horizon ?? sharedHorizon ?? DEFAULT_FORECAST_HORIZON;
    const currentPeriod = getCurrentPeriod();
    const start_month = search.start_month ?? currentPeriod.month;
    const start_year = search.start_year ?? currentPeriod.year;

    const setStatus = useCallback(
        (status: QueryForecastDTO["status"] | null) => patch({ status: status ?? undefined, page: 1 }),
        [patch],
    );
    const setFilters = useCallback(
        (filters: Pick<QueryForecastDTO, "category_slug" | "size" | "gender">) =>
            patch({ category_slug: filters.category_slug, size: filters.size, gender: filters.gender, page: 1 }),
        [patch],
    );
    const resetFilters = useCallback(
        () => patch({ category_slug: undefined, size: undefined, gender: undefined, page: 1 }),
        [patch],
    );
    const setPageSize = useCallback((take: number) => patch({ take, page: 1 }), [patch]);
    const setStartPeriod = useCallback(
        (start_month: number, start_year: number) =>
            patch({ start_month, start_year, page: 1 }),
        [patch],
    );

    // BR21: show the months of a completed global run. The updater merges into `prev` (L163).
    const applyRunView = useCallback(
        (view: Required<Pick<QueryForecastDTO, "horizon" | "start_month" | "start_year">>) =>
            patch({ horizon: view.horizon, start_month: view.start_month, start_year: view.start_year, page: 1 }),
        [patch],
    );
    // BR23: back to the shared horizon after a saved Horizon pick.
    const clearHorizon = useCallback(() => patch({ horizon: undefined, page: 1 }), [patch]);

    const queryParams = useMemo<z.infer<typeof QueryForecastSchema>>(
        () => ({
            page: search.page ?? 1,
            take: search.take ?? 25,
            search: search.search ?? undefined,
            sortBy,
            sortOrder,
            horizon,
            start_month: search.start_month ?? undefined,
            start_year: search.start_year ?? undefined,
            status: search.status,
            category_slug: search.category_slug,
            size: search.size,
            gender: search.gender,
            month: search.month,
            year: search.year,
            exclude_store_safety: true,
        }),
        [search, sortBy, sortOrder, horizon],
    );

    return {
        search: searchInput,
        setSearch,
        sortBy,
        sortOrder,
        onSort,
        status: search.status,
        setStatus,
        filters: { category_slug: search.category_slug, size: search.size, gender: search.gender },
        setFilters,
        resetFilters,
        queryParams,
        horizon,
        hasUrlHorizon: search.horizon !== undefined,
        start_month,
        start_year,
        setPage: (p: number) => patch({ page: p }),
        setPageSize,
        setStartPeriod,
        applyRunView,
        clearHorizon,
    };
}
