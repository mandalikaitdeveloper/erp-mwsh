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

  const preview = useMutation<ResponseItemIssuanceImportPreviewDTO, ApiClientError, { file: File; request: RequestPreviewItemIssuanceImportDTO }>({
    mutationKey: ["item.issuance.import", type, "preview"],
    mutationFn: ({ file, request }) => importService.preview(type, file, request),
    // The page shows a header error as an Alert; every other failure is a toast.
    onError: (err) => {
      if (apiErrorCode(err) !== INVALID_CSV_FORMAT) setError({ message: PREVIEW_FAILED_MESSAGE });
    },
  });

  const execute = useMutation<ResponseEnqueueItemIssuanceImportDTO, ApiClientError, string>({
    mutationKey: ["item.issuance.import", type, "execute"],
    mutationFn: (importId) => importService.execute(type, importId),
    onSuccess: () => setNotif({ title: "Import", message: "Import diproses di latar belakang" }),
    onError: () => setError({ message: EXECUTE_FAILED_MESSAGE }),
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
  const query = useQuery(itemIssuanceImportQueries.status(type, importId));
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
