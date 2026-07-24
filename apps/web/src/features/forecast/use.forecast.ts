import { useState } from "react";
import { useQuery, useMutation, useQueryClient, skipToken } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { useDebounce } from "@/shared/hooks";
import { notificationAtom, errorAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { forecastQueries } from "./forecast.queries";
import * as forecastService from "./forecast.service";
import type {
    RunForecastRequestDTO, UpdateManualForecastRequestDTO, UpsertSafetyRatioRequestDTO,
    FinalizeForecastRequestDTO, DeleteForecastByPeriodQueryDTO, ForecastSettingRequestDTO,
    ForecastSettingResponseDTO,
} from "@erp/shared/forecast/forecast.schema";
import type { QueryForecastDTO } from "./forecast.schema";

export function useForecast(params?: QueryForecastDTO) {
    const list = useQuery({
        queryKey: forecastQueries.list(params as QueryForecastDTO).queryKey,
        queryFn: params ? forecastQueries.list(params).queryFn : skipToken,
    });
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

export function useForecastTableState() {
    const [searchInput, setSearchInput] = useState("");
    const debouncedSearch = useDebounce(searchInput, 500);

    const queryParams: QueryForecastDTO = { search: debouncedSearch || undefined };

    return {
        search: searchInput,
        setSearch: setSearchInput,
        queryParams,
        setPage: (_p: number) => {},
    };
}

function useInvalidateForecast() {
    const qc = useQueryClient();
    return () => qc.invalidateQueries({ queryKey: ["forecast"], type: "all" });
}

export function useActionRunForecast() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateForecast();
    return useMutation<{ processed_records: number; skipped_fgs: string[] }, ApiClientError, RunForecastRequestDTO>({
        mutationKey: ["forecast", "run"],
        mutationFn: (body) => forecastService.run(body),
        onSuccess: (data) => {
            setNotif({ title: "Run Forecast", message: `${data.processed_records} FG diproses` });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal menjalankan forecast" }),
    });
}

export function useFormForecastManualUpdate() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateForecast();
    return useMutation<{ message: string }, ApiClientError, UpdateManualForecastRequestDTO>({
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
    return useMutation<{ message: string }, ApiClientError, UpsertSafetyRatioRequestDTO>({
        mutationKey: ["forecast", "safety-ratio"],
        mutationFn: (body) => forecastService.upsertSafetyRatio(body),
        onSuccess: () => {
            setNotif({ title: "%SAFETY", message: "Safety ratio diperbarui" });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal memperbarui safety ratio" }),
    });
}

export function useActionFinalizeForecast() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateForecast();
    return useMutation<{ count: number }, ApiClientError, FinalizeForecastRequestDTO>({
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
    return useMutation<{ count: number }, ApiClientError, DeleteForecastByPeriodQueryDTO>({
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
    return useMutation<{ forecast: number; safety_stock: number }, ApiClientError, string>({
        mutationKey: ["forecast", "reset"],
        mutationFn: (fg_id) => forecastService.resetByFg(fg_id),
        onSuccess: () => {
            setNotif({ title: "Reset Forecast", message: "Data forecast FG ini direset" });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal reset forecast" }),
    });
}

export function useFormForecastSettings() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateForecast();
    return useMutation<ForecastSettingResponseDTO, ApiClientError, ForecastSettingRequestDTO>({
        mutationKey: ["forecast", "settings"],
        mutationFn: (body) => forecastService.updateSetting(body),
        onSuccess: () => {
            setNotif({ title: "Pengaturan Forecast", message: "Pengaturan disimpan" });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal menyimpan pengaturan" }),
    });
}
