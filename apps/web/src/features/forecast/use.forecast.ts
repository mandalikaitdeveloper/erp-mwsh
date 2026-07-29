import { useEffect, useState, useCallback, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebounce } from "@/shared/hooks";
import { notificationAtom, errorAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import {
    QueryForecastSchema,
    type QueryForecastDTO,
    type RequestForecastDTO,
    type ResponseForecastRunDTO,
    type ResponseForecastCountDTO,
    type ResponseForecastResetDTO,
    type ResponseForecastMutationDTO,
    type ResponseForecastSettingDTO,
    type RequestForecastSettingDTO,
} from "@erp/shared/forecast/forecast.schema";
import type { z } from "zod";
import { forecastQueries, forecastKeys, getCurrentPeriod } from "./forecast.queries";
import * as forecastService from "./forecast.service";

const ROUTE_ID = "/(application)/forecast/";
const ROUTE_PATH = "/forecast/";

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

export function useForecastSetting() {
    return useQuery(forecastQueries.setting());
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

export function useForecastTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = useSearch({ from: ROUTE_ID }) as z.infer<typeof QueryForecastSchema>;

    const patch = useCallback(
        (next: Partial<QueryForecastDTO>) =>
            navigate({ search: (prev) => ({ ...prev, ...next }) }),
        [navigate],
    );

    const [searchInput, setSearchInput] = useState(search.search ?? "");
    const debouncedSearch = useDebounce(searchInput, 500);
    useEffect(() => {
        const current = search.search ?? "";
        if (debouncedSearch === current) return;
        patch({ search: debouncedSearch || undefined, page: 1 });
    }, [debouncedSearch, search.search, patch]);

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

    const horizon = search.horizon ?? 4;
    const currentPeriod = getCurrentPeriod();
    const start_month = search.start_month ?? currentPeriod.month;
    const start_year = search.start_year ?? currentPeriod.year;

    const setStatus = useCallback(
        (status: QueryForecastDTO["status"] | null) => patch({ status: status ?? undefined, page: 1 }),
        [patch],
    );
    const setPageSize = useCallback((take: number) => patch({ take, page: 1 }), [patch]);
    const setHorizon = useCallback((horizon: number) => patch({ horizon, page: 1 }), [patch]);
    const setStartPeriod = useCallback(
        (start_month: number, start_year: number) =>
            patch({ start_month, start_year, page: 1 }),
        [patch],
    );

    const queryParams = useMemo<z.infer<typeof QueryForecastSchema>>(
        () => ({
            page: search.page ?? 1,
            take: search.take ?? 25,
            search: search.search ?? undefined,
            sortBy,
            sortOrder,
            horizon: search.horizon ?? 4,
            start_month: search.start_month ?? undefined,
            start_year: search.start_year ?? undefined,
            status: search.status,
            month: search.month,
            year: search.year,
        }),
        [search, sortBy, sortOrder],
    );

    return {
        search: searchInput,
        setSearch: setSearchInput,
        sortBy,
        sortOrder,
        onSort,
        status: search.status,
        setStatus,
        queryParams,
        horizon,
        start_month,
        start_year,
        setPage: (p: number) => patch({ page: p }),
        setPageSize,
        setHorizon,
        setStartPeriod,
    };
}

/* ─── CACHE INVALIDATION ──────────────────────────────────────────────────── */

function useInvalidateForecast() {
    const qc = useQueryClient();
    return () => qc.invalidateQueries({ queryKey: forecastKeys.all, type: "all" });
}

/* ─── ACTION ──────────────────────────────────────────────────────────────── */

export function useActionRunForecast() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateForecast();
    return useMutation<
        ResponseForecastRunDTO,
        ApiClientError,
        Pick<RequestForecastDTO, "fg_id" | "horizon" | "model_used"> &
            Required<Pick<RequestForecastDTO, "start_month" | "start_year">>
    >({
        mutationKey: ["forecast", "run"],
        mutationFn: (body) => forecastService.run(body),
        onSuccess: (data) => {
            setNotif({ title: "Run Forecast", message: `${data.processed_record_count} record diproses` });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal menjalankan forecast" }),
    });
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
    return useMutation<ResponseForecastResetDTO, ApiClientError, { fg_id: string; month: number; year: number }>({
        mutationKey: ["forecast", "reset"],
        mutationFn: ({ fg_id, month, year }) => forecastService.resetByFg(fg_id, { month, year }),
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
        Required<Pick<RequestForecastDTO, "fg_ids" | "month" | "year">>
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
        Required<Pick<RequestForecastDTO, "fg_id" | "month" | "year">> &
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
        Required<Pick<RequestForecastDTO, "fg_id" | "month" | "year" | "add_ss_ratio">>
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

export function useFormForecastSettings() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateForecast();
    return useMutation<ResponseForecastSettingDTO, ApiClientError, RequestForecastSettingDTO>({
        mutationKey: ["forecast", "settings"],
        mutationFn: (body) => forecastService.updateSetting(body),
        onSuccess: () => {
            setNotif({ title: "Pengaturan Forecast", message: "Pengaturan disimpan" });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal menyimpan pengaturan" }),
    });
}
