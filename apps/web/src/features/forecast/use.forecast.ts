import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient, skipToken } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebounce } from "@/shared/hooks";
import { notificationAtom, errorAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import type {
    QueryForecastDTO,
    RequestForecastDTO,
    ResponseForecastRunDTO,
    ResponseForecastCountDTO,
    ResponseForecastResetDTO,
    ResponseForecastMutationDTO,
    ResponseForecastSettingDTO,
    RequestForecastSettingDTO,
} from "@erp/shared/forecast/forecast.schema";
import { forecastQueries } from "./forecast.queries";
import * as forecastService from "./forecast.service";

const ROUTE_ID = "/(application)/forecast/";
const ROUTE_PATH = "/forecast/";

export function useForecast(params?: QueryForecastDTO) {
    const query = params ?? {};
    const list = useQuery({
        queryKey: forecastQueries.list(query).queryKey,
        queryFn: params ? forecastQueries.list(params).queryFn : skipToken,
    });
    return {
        forecasts: list.data,
        isLoading: list.isLoading,
        isError: list.isError,
        isFetching: list.isFetching,
    };
}

export function useForecastSetting() {
    return useQuery(forecastQueries.setting());
}

export function useForecastTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = useSearch({ from: ROUTE_ID });

    const [searchInput, setSearchInput] = useState(search.search ?? "");
    const debouncedSearch = useDebounce(searchInput, 500);
    useEffect(() => {
        navigate({ from: ROUTE_PATH, search: (prev) => ({ ...prev, search: debouncedSearch || undefined, page: 1 }) });
    }, [debouncedSearch, navigate]);

    return {
        search: searchInput,
        setSearch: setSearchInput,
        queryParams: search,
        setPage: (p: number) => navigate({ from: ROUTE_PATH, search: (prev) => ({ ...prev, page: p }) }),
    };
}

/* ─── CACHE INVALIDATION ──────────────────────────────────────────────────── */

function useInvalidateForecast() {
    const qc = useQueryClient();
    return () => qc.invalidateQueries({ queryKey: ["forecast"], type: "all" });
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
    return useMutation<ResponseForecastResetDTO, ApiClientError, string>({
        mutationKey: ["forecast", "reset"],
        mutationFn: (fg_id) => forecastService.resetByFg(fg_id),
        onSuccess: () => {
            setNotif({ title: "Reset Forecast", message: "Data forecast FG ini direset" });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal reset forecast" }),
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
            Pick<RequestForecastDTO, "final_forecast" | "additional_ratio">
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
