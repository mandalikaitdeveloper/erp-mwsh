import { useRef } from "react";
import { useMutation } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import type { QueryForecastDTO } from "@erp/shared/forecast/forecast.schema";
import type { ApiClientError } from "@/lib/api";
import { errorAtom } from "@/shared/store";
import * as forecastService from "./forecast.service";

export function useActionForecastExport(onDownload: (blob: Blob, params: QueryForecastDTO) => void) {
    const setError = useSetAtom(errorAtom);
    const pending = useRef(false);
    const mutation = useMutation<Blob, ApiClientError, QueryForecastDTO>({
        mutationKey: ["forecast", "export"],
        mutationFn: (params) => forecastService.exportCsv(params),
        onSuccess: (blob, params) => onDownload(blob, params),
        onError: (error) => setError({ message: error instanceof Error && error.message ? error.message : "Gagal mengekspor forecast" }),
        onSettled: () => { pending.current = false; },
    });
    const exportCsv = (params: QueryForecastDTO) => {
        if (pending.current) return;
        pending.current = true;
        mutation.mutate(params);
    };
    return { exportCsv, isPending: mutation.isPending };
}
