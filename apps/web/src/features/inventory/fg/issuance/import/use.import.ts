import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { ISSUANCE_QUERY_ROOT } from "../issuance.queries";
import * as importService from "./import.service";
import { importQueries } from "./import.queries";
import type {
    ResponseFGIssuanceImportPreviewDTO,
    ResponseEnqueueFGIssuanceImportDTO,
    ResponseFGIssuanceImportStatusDTO,
    RequestExecuteFGIssuanceImportDTO,
} from "./import.schema";

export function useFormFGIssuanceImportUpload() {
    return useMutation<ResponseFGIssuanceImportPreviewDTO, ApiClientError, File>({
        mutationKey: ["fg-issuance-import", "preview"],
        mutationFn: (file) => importService.preview(file),
    });
}

export function useFormFGIssuanceImportExecute() {
    const setNotif = useSetAtom(notificationAtom);
    const queryClient = useQueryClient();

    return useMutation<ResponseEnqueueFGIssuanceImportDTO, ApiClientError, RequestExecuteFGIssuanceImportDTO>({
        mutationKey: ["fg-issuance-import", "execute"],
        mutationFn: (body) => importService.execute(body),
        onSuccess: () => {
            setNotif({ title: "Import Pengeluaran FG", message: "Import telah diantrean" });
            queryClient.invalidateQueries({ queryKey: [...ISSUANCE_QUERY_ROOT], type: "all" });
        },
    });
}

const TERMINAL_STATES = new Set<ResponseFGIssuanceImportStatusDTO["state"]>([
    "completed",
    "failed",
    "unknown",
]);

export function useFGIssuanceImportStatus(importId: string | undefined) {
    return useQuery({
        ...(importId
            ? importQueries.status(importId)
            : {
                  queryKey: ["fg-issuance-import", "status", "idle"],
                  queryFn: skipToken,
              }),
        refetchInterval: (query) => {
            const state = query.state.data?.state;
            return state && TERMINAL_STATES.has(state) ? false : 1500;
        },
    });
}
