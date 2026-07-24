import { useEffect, useRef } from "react";
import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { RM_ISSUANCE_QUERY_ROOT } from "../issuance.queries";
import * as importService from "./import.service";
import { rmImportQueries } from "./import.queries";
import type {
    ResponseRMIssuanceImportPreviewDTO,
    ResponseEnqueueRMIssuanceImportDTO,
    ResponseRMIssuanceImportStatusDTO,
    RequestExecuteRMIssuanceImportDTO,
} from "@erp/shared/inventory/issuance/rm/import/import.schema";

export type RMIssuanceImportResult = { applied: number; skipped: number; warnings: string[] };

export function useFormRMIssuanceImportUpload() {
    return useMutation<ResponseRMIssuanceImportPreviewDTO, ApiClientError, File>({
        mutationKey: ["rm-issuance-import", "preview"],
        mutationFn: (file) => importService.preview(file),
    });
}

export function useFormRMIssuanceImportExecute() {
    const setNotif = useSetAtom(notificationAtom);

    return useMutation<ResponseEnqueueRMIssuanceImportDTO, ApiClientError, RequestExecuteRMIssuanceImportDTO>({
        mutationKey: ["rm-issuance-import", "execute"],
        mutationFn: (body) => importService.execute(body),
        onSuccess: () => {
            setNotif({ title: "Import Pengeluaran RM", message: "Import telah diantrean" });
        },
    });
}

const TERMINAL_STATES = new Set<ResponseRMIssuanceImportStatusDTO["state"]>([
    "completed",
    "failed",
    "unknown",
]);

export function useRMIssuanceImportStatus(importId: string | undefined) {
    const queryClient = useQueryClient();
    const invalidatedImportId = useRef<string | undefined>(undefined);
    const query = useQuery({
        ...(importId
            ? rmImportQueries.status(importId)
            : {
                  queryKey: ["rm-issuance-import", "status", "idle"],
                  queryFn: skipToken,
              }),
        refetchInterval: (query) => {
            const state = query.state.data?.state;
            return state && TERMINAL_STATES.has(state) ? false : 1500;
        },
    });

    useEffect(() => {
        if (query.data?.state !== "completed" || invalidatedImportId.current === importId) return;
        invalidatedImportId.current = importId;
        void queryClient.invalidateQueries({ queryKey: [...RM_ISSUANCE_QUERY_ROOT, "list"], type: "all" });
        void queryClient.invalidateQueries({ queryKey: [...RM_ISSUANCE_QUERY_ROOT, "rekap"], type: "all" });
    }, [importId, query.data?.state, queryClient]);

    return query;
}

export type {
    ResponseRMIssuanceImportPreviewDTO,
    ResponseEnqueueRMIssuanceImportDTO,
    ResponseRMIssuanceImportStatusDTO,
};
