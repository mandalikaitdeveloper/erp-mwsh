import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { periodQueries } from "./period.queries";
import * as periodService from "./period.service";
import type {
    QueryPeriodMovementsDTO,
    QueryPeriodSnapshotDTO,
    RequestClosePeriodDTO,
    ResponseClosePeriodDTO,
} from "./period.schema";

export function usePeriodList(location_id: number) {
    const q = useQuery(periodQueries.list(location_id));
    return { data: q.data ?? [], isLoading: q.isLoading, isFetching: q.isFetching };
}

export function usePeriodSnapshot(location_id: number, params: QueryPeriodSnapshotDTO, enabled: boolean) {
    return useQuery({ ...periodQueries.snapshot(location_id, params), enabled: enabled && location_id > 0 });
}

export function usePeriodMovements(location_id: number, params: QueryPeriodMovementsDTO, enabled: boolean) {
    return useQuery({ ...periodQueries.movements(location_id, params), enabled: enabled && location_id > 0 });
}

export function useClosePeriod() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();

    return useMutation<ResponseClosePeriodDTO, ApiClientError, RequestClosePeriodDTO>({
        mutationFn: (body) => periodService.close(body),
        onSuccess: (res) => {
            setNotif({
                title: "Periode Ditutup",
                message: `Periode ${res.month}/${res.year} ditutup — ${res.snapshot_count} item snapshot tersimpan.`,
            });
            qc.invalidateQueries({ queryKey: ["inventory.period"], type: "all" });
        },
        onError: (err) => {
            setNotif({
                title: "Gagal Tutup Periode",
                message: err.message ?? "Terjadi kesalahan saat menutup periode.",
            });
        },
    });
}
