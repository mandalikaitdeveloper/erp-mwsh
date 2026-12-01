import { useEffect, useRef } from "react";
import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import type { RefreshSession } from "@/features/auth/auth.refresh-lock";
import { RM_ISSUANCE_DISABLED_CODE } from "@/features/auth/rm-issuance-mode";
import { useRmIssuanceDisabled } from "@/features/auth/use.rm-issuance-disabled";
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
    const disabled = useRmIssuanceDisabled();

    return useMutation<ResponseRMIssuanceImportPreviewDTO, ApiClientError, File, RefreshSession>({
        mutationKey: ["rm-issuance-import", "preview"],
        mutationFn: (file) => importService.preview(file),
        onMutate: () => disabled.begin(),
        // BR3: a preview while FG Forecast is active answers 409; the page turns into the info page.
        onError: (error, _file, requestedBy) => {
            disabled.fromError(error, requestedBy);
        },
    });
}

export function useFormRMIssuanceImportExecute() {
    const setNotif = useSetAtom(notificationAtom);
    const disabled = useRmIssuanceDisabled();

    return useMutation<ResponseEnqueueRMIssuanceImportDTO, ApiClientError, RequestExecuteRMIssuanceImportDTO, RefreshSession>({
        mutationKey: ["rm-issuance-import", "execute"],
        mutationFn: (body) => importService.execute(body),
        onMutate: () => disabled.begin(),
        onSuccess: () => {
            setNotif({ title: "Import Pengeluaran RM", message: "Import telah diantrean" });
        },
        // BR3: an execute while FG Forecast is active answers 409 without a job.
        onError: (error, _body, requestedBy) => {
            disabled.fromError(error, requestedBy);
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
    // BR3, AC36: the worker rejected the job because FG Forecast turned active. The status says so with HTTP 200, so the answer is
    // handled in the query function, bound to the session that started the request: the flag turns false once per import,
    // whatever it was before (an authoritative false, N6). No effect reads the status to fetch. The query function is the only
    // handler, so every mount must run it: a cached failed status of an earlier mount or session never skips it (FT05).
    const statusQuery = importId ? rmImportQueries.status(importId) : undefined;
    const query = useQuery({
        ...(importId && statusQuery
            ? {
                  ...statusQuery,
                  queryFn: async () => {
                      const requestedBy = disabled.begin();
                      const status = await importService.getStatus(importId);
                      if (status.state === "failed" && status.failedReason === RM_ISSUANCE_DISABLED_CODE && disabledImportId.current !== importId) {
                          disabledImportId.current = importId;
                          disabled.fromWorker(requestedBy);
                      }
                      return status;
                  },
              }
            : {
                  queryKey: ["rm-issuance-import", "status", "idle"],
                  queryFn: skipToken,
              }),
        staleTime: 0,
        refetchOnMount: "always",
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
