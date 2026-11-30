import { useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import type {
  QueryItemIssuanceImportTemplateDTO,
  RequestPreviewItemIssuanceImportDTO,
  ResponseEnqueueItemIssuanceImportDTO,
  ResponseItemIssuanceImportPreviewDTO,
} from "@erp/shared/item/issuance/import/import.schema";
import { apiErrorCode, type ApiClientError } from "@/lib/api";
import type { RefreshSession } from "@/features/auth/auth.refresh-lock";
import { RM_ISSUANCE_DISABLED_CODE } from "@/features/auth/rm-issuance-mode";
import { useRmIssuanceDisabled } from "@/features/auth/use.rm-issuance-disabled";
import { downloadBlob } from "@/lib/utils";
import { errorAtom, notificationAtom } from "@/shared/store";
import { ITEM_ISSUANCE_KEY } from "../issuance.queries";
import type { ItemIssuanceType } from "../issuance.service";
import { issuanceImportTemplateFileName } from "./import-view";
import { itemIssuanceImportQueries } from "./import.queries";
import * as importService from "./import.service";

const EXECUTE_FAILED_MESSAGE = "Import belum dijalankan. Coba lagi.";
const PREVIEW_FAILED_MESSAGE = "File belum bisa diproses. Periksa format file lalu unggah lagi.";
const TEMPLATE_FAILED_MESSAGE = "Template gagal diunduh. Coba lagi.";

/** A header error is shown on the page with its message, which names the bad column (AC13, AC16b). */
export const INVALID_CSV_FORMAT = "INVALID_CSV_FORMAT";

// ─── ACTION (preview upload and execute) ───────────────────────────
export function useActionItemIssuanceImport(type: ItemIssuanceType) {
  const setNotif = useSetAtom(notificationAtom);
  const setError = useSetAtom(errorAtom);
  const disabled = useRmIssuanceDisabled();

  const preview = useMutation<
    ResponseItemIssuanceImportPreviewDTO,
    ApiClientError,
    { file: File; request: RequestPreviewItemIssuanceImportDTO },
    RefreshSession | undefined
  >({
    mutationKey: ["item.issuance.import", type, "preview"],
    mutationFn: ({ file, request }) => importService.preview(type, file, request),
    // BR3: an RM preview while FG Forecast is active answers 409. FG is not affected, so only RM reads the session.
    onMutate: () => (type === "rm" ? disabled.begin() : undefined),
    // The page shows a header error as an Alert; the mode rejection has its own toast; every other failure is a toast.
    onError: (err, _vars, requestedBy) => {
      if (type === "rm" && disabled.fromError(err, requestedBy)) return;
      if (apiErrorCode(err) !== INVALID_CSV_FORMAT) setError({ message: PREVIEW_FAILED_MESSAGE });
    },
  });

  const execute = useMutation<ResponseEnqueueItemIssuanceImportDTO, ApiClientError, string, RefreshSession | undefined>({
    mutationKey: ["item.issuance.import", type, "execute"],
    mutationFn: (importId) => importService.execute(type, importId),
    // BR3: an RM execute while FG Forecast is active answers 409 without a job.
    onMutate: () => (type === "rm" ? disabled.begin() : undefined),
    onSuccess: () => setNotif({ title: "Import", message: "Import diproses di latar belakang" }),
    onError: (err, _importId, requestedBy) => {
      if (type === "rm" && disabled.fromError(err, requestedBy)) return;
      setError({ message: EXECUTE_FAILED_MESSAGE });
    },
  });

  // "Unduh Template": the server builds the CSV; the client saves it under the server file name (BR13).
  const template = useMutation<Blob, ApiClientError, QueryItemIssuanceImportTemplateDTO["mode"]>({
    mutationKey: ["item.issuance.import", type, "template"],
    mutationFn: (mode) => importService.template(type, mode),
    onSuccess: (blob, mode) => downloadBlob(blob, issuanceImportTemplateFileName(type, mode)),
    onError: () => setError({ message: TEMPLATE_FAILED_MESSAGE }),
  });

  return { preview, execute, template };
}

// ─── READ (preview of the import id in the URL, after a reload) ────
export function useItemIssuanceImportPreview(type: ItemIssuanceType, importId: string) {
  return useQuery(itemIssuanceImportQueries.preview(type, importId));
}

// ─── READ (job status) ─────────────────────────────────────────────
// The status query polls until the job is completed or failed (see import.queries.ts).
export function useItemIssuanceImportStatus(type: ItemIssuanceType, importId: string) {
  const qc = useQueryClient();
  const disabled = useRmIssuanceDisabled();
  const disabledImportId = useRef<string | undefined>(undefined);
  // BR3, AC9: the worker rejected an RM job because FG Forecast turned active. The status says so with HTTP 200 and `failed_code`,
  // so the answer is handled in the query function, bound to the session that started the request (N6): the flag turns false once
  // per import, whatever it was before. The query function is the only handler, so every mount of an RM status runs it: a cached
  // failed status of an earlier mount or session never skips it (FT05). FG keeps the plain factory.
  const statusQuery = itemIssuanceImportQueries.status(type, importId);
  const query = useQuery(
    type === "rm" && importId
      ? {
          ...statusQuery,
          queryFn: async () => {
            const requestedBy = disabled.begin();
            const status = await importService.getStatus(type, importId);
            if (status.state === "failed" && status.failed_code === RM_ISSUANCE_DISABLED_CODE && disabledImportId.current !== importId) {
              disabledImportId.current = importId;
              disabled.fromWorker(requestedBy);
            }
            return status;
          },
          staleTime: 0,
          refetchOnMount: "always",
        }
      : statusQuery,
  );
  const state = query.data?.state;
  const done = state === "completed";
  const failed = state === "failed";
  const terminal = done || failed;

  // Invalidate once per import id. A failed job still invalidates: earlier batches are already written (FD05).
  const invalidated = useRef(new Set<string>());
  useEffect(() => {
    if (!terminal || invalidated.current.has(importId)) return;
    invalidated.current.add(importId);
    void qc.invalidateQueries({ queryKey: [ITEM_ISSUANCE_KEY], type: "all" });
  }, [terminal, importId, qc]);

  return { ...query, done, failed };
}
