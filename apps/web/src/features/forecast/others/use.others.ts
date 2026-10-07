import { useCallback, useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { notificationAtom, errorAtom } from "@/shared/store";
import { ApiClientError } from "@/lib/api";
import { invalidateRecipeBom } from "@/lib/recipe-bom-cache";
import {
    type QueryForecastDTO,
    type RequestForecastDTO,
    type ResponseForecastCountDTO,
    type ResponseForecastMutationDTO,
    type ResponseForecastResetDTO,
} from "@erp/shared/forecast/forecast.schema";
import { forecastOthersQueries, forecastOthersKeys } from "./others.queries";
import { forecastKeys, getCurrentPeriod } from "@/features/forecast/forecast.queries";
import * as forecastService from "@/features/forecast/forecast.service";

const ROUTE_ID = "/(application)/forecast/others";
const ROUTE_PATH = "/forecast/others";

/* ─── READ ──────────────────────────────────────────────────────────────── */

export function useForecastOthers(params: QueryForecastDTO) {
    const list = useQuery(forecastOthersQueries.list(params));
    return {
        forecasts: list.data,
        isLoading: list.isLoading,
        isError: list.isError,
        isFetching: list.isFetching,
        refetch: list.refetch,
    };
}

export function useForecastOthersQuery(params: QueryForecastDTO) {
    const query = useForecastOthers(params);
    return {
        data: query.forecasts?.items ?? [],
        meta: query.forecasts,
        ...query,
    };
}

/* ─── TABLE STATE ─────────────────────────────────────────────────────────── */

export function useForecastOthersTableState() {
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
            const nextSortBy = (["code", "need_produce"] as const).find((option) => option === key);
            if (!nextSortBy) return;
            const nextSortOrder = sortBy === key && sortOrder === "asc" ? "desc" : "asc";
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
    const setHorizon = useCallback((h: number) => patch({ horizon: h, page: 1 }), [patch]);
    const setStartPeriod = useCallback(
        (m: number, y: number) => patch({ start_month: m, start_year: y, page: 1 }),
        [patch],
    );

    const queryParams = useMemo<QueryForecastDTO>(
        () => ({
            is_others: true,
            page: search.page ?? 1,
            take: search.take ?? 25,
            search: search.search ?? undefined,
            sortBy,
            sortOrder,
            horizon,
            start_month,
            start_year,
            status: search.status,
        }),
        [search, sortBy, sortOrder, horizon, start_month, start_year],
    );

    return {
        search: searchInput,
        setSearch,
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

// The Others and regular FG pages use separate query namespaces over FG forecasts.
function useInvalidateForecastOthers() {
    const qc = useQueryClient();
    return useCallback(() => {
        void invalidateRecipeBom(qc);
        void qc.invalidateQueries({ queryKey: forecastOthersKeys.all, type: "all" });
        void qc.invalidateQueries({ queryKey: forecastKeys.all, type: "all" });
    }, [qc]);
}

/* ─── WRITE ───────────────────────────────────────────────────────────────── */

export function useFormForecastOthersManualUpdate() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateForecastOthers();
    return useMutation<
        ResponseForecastMutationDTO,
        ApiClientError,
        Required<Pick<RequestForecastDTO, "fg_slug" | "month" | "year">> &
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
        mutationFn: (body) => forecastService.manualUpdate(body),
        onSuccess: () => {
            setNotif({ title: "Forecast Others", message: "Forecast Others diperbarui" });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal memperbarui forecast Others" }),
    });
}

export function useActionBulkResetForecastOthers() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateForecastOthers();
    return useMutation<
        ResponseForecastResetDTO,
        ApiClientError,
        Required<Pick<RequestForecastDTO, "fg_slugs" | "month" | "year">>
    >({
        mutationFn: forecastService.bulkResetOthers,
        onSuccess: (data) => {
            setNotif({ title: "Bulk Reset Others", message: `${data.forecast} forecast direset, ${data.skipped_count} FG dilewati` });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal bulk reset Forecast Others" }),
    });
}

export function useFormForecastOthersSafetyPercentage() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateForecastOthers();
    return useMutation<
        ResponseForecastMutationDTO,
        ApiClientError,
        Required<Pick<RequestForecastDTO, "fg_slug" | "safety_percentage">>
    >({
        mutationFn: (body) => forecastService.updateOthersSafetyPercentage(body),
        onSuccess: () => {
            setNotif({ title: "% Safety", message: "% Safety disimpan" });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal menyimpan % Safety" }),
    });
}

export function useActionFinalizeForecastOthers() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateForecastOthers();
    return useMutation<
        ResponseForecastCountDTO,
        ApiClientError,
        Required<Pick<RequestForecastDTO, "month" | "year">>
    >({
        mutationKey: ["forecast-others", "finalize"],
        mutationFn: (body) => forecastService.finalizeOthers(body),
        onSuccess: (data) => {
            setNotif({ title: "Finalize Others", message: `${data.count} forecast Others dikunci` });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal finalize Forecast Others" }),
    });
}

export function useActionUnfinalizeForecastOthers() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateForecastOthers();
    return useMutation<
        ResponseForecastCountDTO,
        ApiClientError,
        Required<Pick<RequestForecastDTO, "month" | "year">>
    >({
        mutationKey: ["forecast-others", "unfinalize"],
        mutationFn: (body) => forecastService.unfinalizeOthers(body),
        onSuccess: (data) => {
            setNotif({ title: "Unfinalize Others", message: data.count > 0 ? `${data.count} forecast Others dibuka kembali` : "Tidak ada forecast Others finalized pada periode ini" });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal unfinalize Forecast Others" }),
    });
}
