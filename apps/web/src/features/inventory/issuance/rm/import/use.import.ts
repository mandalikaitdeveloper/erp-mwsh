import { useEffect, useRef } from "react";
import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { RM_ISSUANCE_QUERY_ROOT } from "../issuance.queries";
import { RM_ISSUANCE_DISABLED_CODE } from "../issuance-mode";
import { useRmIssuanceDisabled } from "../use.issuance";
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
    const disabled = useRmIssuanceDisabled();

    return useMutation<ResponseRMIssuanceImportPreviewDTO, ApiClientError, File>({
        mutationKey: ["rm-issuance-import", "preview"],
        mutationFn: (file) => importService.preview(file),
        // BR3: a preview while FG Forecast is active answers 409; the page turns into the info page.
        onError: (error) => {
            disabled.fromError(error);
        },
    });
}

export function useFormRMIssuanceImportExecute() {
    const setNotif = useSetAtom(notificationAtom);
    const disabled = useRmIssuanceDisabled();

    return useMutation<ResponseEnqueueRMIssuanceImportDTO, ApiClientError, RequestExecuteRMIssuanceImportDTO>({
        mutationKey: ["rm-issuance-import", "execute"],
        mutationFn: (body) => importService.execute(body),
        onSuccess: () => {
            setNotif({ title: "Import Pengeluaran RM", message: "Import telah diantrean" });
        },
        // BR3: an execute while FG Forecast is active answers 409 without a job.
        onError: (error) => {
            disabled.fromError(error);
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
    const disabled = useRmIssuanceDisabled();
    const invalidatedImportId = useRef<string | undefined>(undefined);
    const disabledImportId = useRef<string | undefined>(undefined);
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

    // BR3, AC36: the worker rejected the job because FG Forecast turned active. The status says so with HTTP 200, so the flag
    // turns false once per import, whatever it was before (an authoritative false, N6).
    const workerRejected = query.data?.state === "failed" && query.data.failedReason === RM_ISSUANCE_DISABLED_CODE;
    useEffect(() => {
        if (!workerRejected || disabledImportId.current === importId) return;
        disabledImportId.current = importId;
        disabled.fromWorker();
    }, [workerRejected, importId, disabled.fromWorker]);

    return query;
}

export type {
    ResponseRMIssuanceImportPreviewDTO,
    ResponseEnqueueRMIssuanceImportDTO,
    ResponseRMIssuanceImportStatusDTO,
};
