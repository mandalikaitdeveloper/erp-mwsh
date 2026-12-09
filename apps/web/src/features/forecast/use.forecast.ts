import { useEffect, useState, useCallback, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { notificationAtom, errorAtom } from "@/shared/store";
import { ApiClientError } from "@/lib/api";
import { invalidateRecipeBom } from "@/features/forecast/recipe-bom-cache";
import {
    QueryForecastSchema,
    type QueryForecastDTO,
    type RequestForecastDTO,
    type ResponseForecastRunEnqueueDTO,
    type ResponseForecastCountDTO,
    type ResponseForecastResetDTO,
    type ResponseForecastMutationDTO,
} from "@erp/shared/forecast/forecast.schema";
import type { z } from "zod";
import { forecastQueries, forecastKeys, getCurrentPeriod } from "./forecast.queries";
import { forecastOthersKeys } from "./others/others.queries";
import * as forecastService from "./forecast.service";

const ROUTE_ID = "/(application)/forecast/";
const ROUTE_PATH = "/forecast/";
// Mirrors `forecast_settings.fg_horizon_months` @default(4).
const DEFAULT_FORECAST_HORIZON = 4;

/* ─── READ ──────────────────────────────────────────────────────────────── */

export function useForecast(params: QueryForecastDTO) {
    const list = useQuery(forecastQueries.list(params));
    return {
        forecasts: list.data,
        isLoading: list.isLoading,
        isError: list.isError,
        isFetching: list.isFetching,
        refetch: list.refetch,
    };
}

export function useForecastQuery(params: QueryForecastDTO) {
    const query = useForecast(params);
    return {
        data: query.forecasts?.items ?? [],
        meta: query.forecasts,
        ...query,
    };
}

/* ─── TABLE STATE ─────────────────────────────────────────────────────────── */

export function useForecastTableState(sharedHorizon?: number) {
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

    const sortBy = search.sortBy ?? "sku";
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

/* ─── CACHE INVALIDATION ──────────────────────────────────────────────────── */

function useInvalidateForecast() {
    const qc = useQueryClient();
    return useCallback(
        () => {
            void invalidateRecipeBom(qc);
            void qc.invalidateQueries({
                predicate: (query) =>
                    (query.queryKey[0] === forecastKeys.all[0] ||
                        query.queryKey[0] === forecastOthersKeys.all[0]) &&
                    query.queryKey[1] !== "run",
                type: "all",
            });
        },
        [qc],
    );
}

/* ─── ACTION ──────────────────────────────────────────────────────────────── */

export function useActionRunForecast() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();
    const [jobId, setJobId] = useState<string | null>(null);
    const mutation = useMutation<
        ResponseForecastRunEnqueueDTO,
        ApiClientError,
        Pick<RequestForecastDTO, "item_id" | "horizon" | "model_used"> &
            Required<Pick<RequestForecastDTO, "start_month" | "start_year">>
    >({
        mutationKey: ["forecast", "run"],
        mutationFn: (body) => forecastService.run(body),
        onSuccess: (data) => {
            // Every global run reuses one job id (`forecast-run-global`), so a cached terminal status of
            // an earlier run would read as this run's result. Drop it before the dialog polls again.
            qc.removeQueries({ queryKey: forecastKeys.runStatus(data.jobId), exact: true });
            setJobId(data.jobId);
            setNotif({ title: "Run Forecast", message: "Forecast run masuk antrean" });
        },
        onError: (err) => setError({ message: err.message || "Gagal menjalankan forecast" }),
    });
    const clearJob = useCallback(() => setJobId(null), []);
    return { ...mutation, jobId, clearJob };
}

export function useForecastRunStatus(jobId: string | null) {
    const invalidate = useInvalidateForecast();
    const query = useQuery({
        ...forecastQueries.runStatus(jobId ?? ""),
        enabled: jobId !== null,
    });
    useEffect(() => {
        // Failed runs can retain already committed chunks. Each terminal
        // transition (including a retry or another job) refreshes the read views.
        if (jobId !== null && (query.data?.state === "completed" || query.data?.state === "failed")) invalidate();
    }, [jobId, query.data?.state, invalidate]);
    return query;
}

export function useActionFinalizeForecast() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateForecast();
    return useMutation<
        ResponseForecastCountDTO,
        ApiClientError,
        Required<Pick<RequestForecastDTO, "month" | "year">>
    >({
        mutationKey: ["forecast", "finalize"],
        mutationFn: (body) => forecastService.finalize(body),
        onSuccess: (data) => {
            setNotif({ title: "Finalize", message: `${data.count} periode di-lock` });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal finalize periode" }),
    });
}

export function useActionUnfinalizeForecast() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateForecast();
    return useMutation<
        ResponseForecastCountDTO,
        ApiClientError,
        Required<Pick<RequestForecastDTO, "month" | "year">>
    >({
        mutationKey: ["forecast", "unfinalize"],
        mutationFn: (body) => forecastService.unfinalize(body),
        onSuccess: (data) => {
            setNotif({ title: "Unfinalize", message: data.count > 0 ? `${data.count} forecast dibuka kembali` : "Tidak ada forecast finalized pada periode ini" });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal unfinalize periode" }),
    });
}

export function useActionDeleteForecastPeriod() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateForecast();
    return useMutation<
        ResponseForecastResetDTO,
        ApiClientError,
        Required<Pick<QueryForecastDTO, "month" | "year">>
    >({
        mutationKey: ["forecast", "delete-period"],
        mutationFn: (params) => forecastService.deleteByPeriod(params),
        onSuccess: () => {
            setNotif({ title: "Hapus Periode", message: "Forecast periode dihapus" });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal menghapus periode" }),
    });
}

export function useActionResetForecast() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateForecast();
    return useMutation<ResponseForecastResetDTO, ApiClientError, { item_id: string; month: number; year: number }>({
        mutationKey: ["forecast", "reset"],
        mutationFn: ({ item_id, month, year }) => forecastService.resetByFg(item_id, { month, year }),
        onSuccess: (data) => {
            setNotif({
                title: "Reset Forecast",
                message: data.skipped_count > 0
                    ? "Periode ini sudah finalized, tidak ada yang direset"
                    : "Data forecast FG ini direset",
            });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal reset forecast" }),
    });
}

export function useActionBulkResetForecast() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateForecast();
    return useMutation<
        ResponseForecastResetDTO,
        ApiClientError,
        Required<Pick<RequestForecastDTO, "item_ids" | "month" | "year">>
    >({
        mutationKey: ["forecast", "bulk-reset"],
        mutationFn: (body) => forecastService.bulkReset(body),
        onSuccess: (data) => {
            setNotif({
                title: "Bulk Reset",
                message: data.skipped_count > 0
                    ? `${data.forecast} forecast direset, ${data.skipped_count} FG dilewati (sudah finalized)`
                    : `${data.forecast} forecast direset`,
            });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal bulk reset forecast" }),
    });
}

/* ─── WRITE ───────────────────────────────────────────────────────────────── */

export function useFormForecastManualUpdate() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateForecast();
    return useMutation<
        ResponseForecastMutationDTO,
        ApiClientError,
        Required<Pick<RequestForecastDTO, "item_id" | "month" | "year">> &
            (
                | {
                      final_forecast: NonNullable<RequestForecastDTO["final_forecast"]>;
                      additional_ratio?: never;
                  }
                | {
                      final_forecast?: never;
                      additional_ratio: NonNullable<RequestForecastDTO["additional_ratio"]>;
                  }
            )
    >({
        mutationKey: ["forecast", "manual-update"],
        mutationFn: (body) => forecastService.manualUpdate(body),
        onSuccess: () => {
            setNotif({ title: "Manual Override", message: "Forecast diperbarui" });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal memperbarui forecast" }),
    });
}

export function useFormForecastSafetyRatio() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateForecast();
    return useMutation<
        ResponseForecastMutationDTO,
        ApiClientError,
        Required<Pick<RequestForecastDTO, "item_id" | "month" | "year" | "add_ss_ratio">>
    >({
        mutationKey: ["forecast", "safety-ratio"],
        mutationFn: (body) => forecastService.upsertSafetyRatio(body),
        onSuccess: () => {
            setNotif({ title: "%SAFETY", message: "Safety ratio diperbarui" });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal memperbarui safety ratio" }),
    });
}
