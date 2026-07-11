import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import * as importService from "./import.service";
import type { ResponseFGStockImportDTO } from "./import.schema";

export function useFGStockImportStatus(import_id: string, enabled: boolean) {
    return useQuery({
        queryKey: ["fg.stock.import.status", import_id],
        queryFn: () => importService.status(import_id),
        enabled,
        refetchInterval: (q) => {
            const s = q.state.data?.state;
            return s === "completed" || s === "failed" ? false : 3000;
        },
    });
}

export function useFGStockImportActions() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();

    const upload = useMutation<ResponseFGStockImportDTO, ApiClientError, File>({
        mutationFn: (f) => importService.preview(f),
    });

    const execute = useMutation<{ import_id: string; jobId: string; state: string }, ApiClientError, { import_id: string; location_id: number }>({
        mutationFn: ({ import_id, location_id }) => importService.execute(import_id, location_id),
        onSuccess: () => {
            setNotif({ title: "Import Stok FG", message: "Import sedang diproses" });
            qc.invalidateQueries({ queryKey: ["monitoring.fg.stock"], type: "all" });
        },
    });

    return { upload, execute };
}
