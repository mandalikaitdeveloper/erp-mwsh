import { useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import type {
  RequestPreviewItemStockImportDTO,
  ResponseEnqueueItemStockImportDTO,
  ResponseItemStockImportPreviewDTO,
} from "@erp/shared/warehouse/item-stock/import/import.schema";
import { apiErrorCode, type ApiClientError } from "@/lib/api";
import { downloadBlob } from "@/lib/utils";
import { errorAtom } from "@/shared/store";
import { ITEM_STOCK_QUERY_ROOT } from "../stock/stock.queries";
import { itemStockImportQueries } from "./import.queries";
import { IMPORT_RATE_LIMIT_MESSAGE, itemStockImportTemplateFileName } from "./import-view";
import * as service from "./import.service";

type ItemStockType = "fg" | "rm";

const TEMPLATE_FAILED_MESSAGE = "Template gagal diunduh. Coba lagi.";
const TEMPLATE_TOO_LARGE_MESSAGE = "Template tidak bisa dibuat: item aktif lebih dari 10.000.";

// The server text is not shown: the message says what happened and what to do (DS-W03, FS06).
function templateErrorMessage(error: ApiClientError): string {
  if (error.status === 429) return IMPORT_RATE_LIMIT_MESSAGE;
  if (error.status === 400 && apiErrorCode(error) === "IMPORT_TEMPLATE_TOO_LARGE") return TEMPLATE_TOO_LARGE_MESSAGE;
  return TEMPLATE_FAILED_MESSAGE;
}

// ─── ACTION (preview upload, execute, template download) ───────────
export function useActionItemStockImport(type: ItemStockType) {
  const setError = useSetAtom(errorAtom);

  const preview = useMutation<
    ResponseItemStockImportPreviewDTO,
    ApiClientError,
    { file: File; request: RequestPreviewItemStockImportDTO }
  >({
    mutationFn: ({ file, request }) => service.preview(type, file, request),
  });

  const execute = useMutation<ResponseEnqueueItemStockImportDTO, ApiClientError, string>({
    mutationFn: (importId) => service.execute(type, importId),
  });

  const template = useMutation<Blob, ApiClientError, void>({
    mutationFn: () => service.template(type),
    onSuccess: (blob) => downloadBlob(blob, itemStockImportTemplateFileName(type)),
    onError: (error) => setError({ message: templateErrorMessage(error) }),
  });

  return { preview, execute, template };
}

// ─── READ (preview of the import id in the URL, after a reload) ────
export function useItemStockImportPreview(type: ItemStockType, importId: string) {
  return useQuery(itemStockImportQueries.preview(type, importId));
}

// ─── READ (job status) ─────────────────────────────────────────────
// The status query polls until the job is DONE or FAILED (see import.queries.ts).
export function useItemStockImportStatus(type: ItemStockType, importId: string) {
  const qc = useQueryClient();
  const query = useQuery(itemStockImportQueries.status(type, importId));
  const done = query.data?.state === "DONE";
  const failed = query.data?.state === "FAILED";

  // Invalidate once per import id. A failed job still invalidates: earlier chunks are already posted (FD05).
  const invalidated = useRef(new Set<string>());
  useEffect(() => {
    if (!importId || !(done || failed) || invalidated.current.has(importId)) return;
    invalidated.current.add(importId);
    void qc.invalidateQueries({ queryKey: [ITEM_STOCK_QUERY_ROOT], type: "all" });
  }, [importId, done, failed, qc]);

  return { ...query, done, failed };
}
