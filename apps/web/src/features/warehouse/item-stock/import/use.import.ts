import { useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAtomValue, useSetAtom } from "jotai";
import type {
  RequestPreviewItemStockImportDTO,
  ResponseEnqueueItemStockImportDTO,
  ResponseItemStockImportPreviewDTO,
} from "@erp/shared/warehouse/item-stock/import/import.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import { ITEM_STOCK_QUERY_ROOT } from "@/features/warehouse/item-stock/stock/stock.queries";
import { ITEM_STOCK_TAB_QUERY_ROOT } from "@/features/warehouse/item-stock/tab/tab.queries";
import { apiErrorCode, type ApiClientError } from "@/lib/api";
import { downloadBlob } from "@/lib/utils";
import { errorAtom } from "@/shared/store";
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

// The account scope keeps one user's cache apart from another's (the import endpoints are owner scoped).
function useImportAccountScope(): string {
  return useAtomValue(currentUserAtom)?.id ?? "";
}

// ─── ACTION (preview upload, execute, template download) ───────────
export function useActionItemStockImport(type: ItemStockType) {
  const qc = useQueryClient();
  const accountScope = useImportAccountScope();
  const setError = useSetAtom(errorAtom);

  const preview = useMutation<
    ResponseItemStockImportPreviewDTO,
    ApiClientError,
    { file: File; request: RequestPreviewItemStockImportDTO }
  >({
    mutationFn: ({ file, request }) => service.preview(type, file, request),
    // The upload answer is the preview. Step 2 reads it from the cache; GET /preview/:id runs only on a reload (FD06).
    onSuccess: (data) => {
      qc.setQueryData(itemStockImportQueries.preview(accountScope, type, data.import_id).queryKey, data);
    },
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
  const accountScope = useImportAccountScope();
  return useQuery(itemStockImportQueries.preview(accountScope, type, importId));
}

// ─── READ (job status) ─────────────────────────────────────────────
// The status query polls until the job is DONE or FAILED (see import.queries.ts).
export function useItemStockImportStatus(type: ItemStockType, importId: string) {
  const qc = useQueryClient();
  const accountScope = useImportAccountScope();
  const query = useQuery(itemStockImportQueries.status(accountScope, type, importId));
  const done = query.data?.state === "DONE";
  const failed = query.data?.state === "FAILED";

  // Invalidate once per import id. A failed job still invalidates: earlier chunks are already posted (FD05).
  // The Detail Gudang tab "Stok" has its own root and shows the same balances.
  const invalidated = useRef(new Set<string>());
  useEffect(() => {
    if (!importId || !(done || failed) || invalidated.current.has(importId)) return;
    invalidated.current.add(importId);
    void qc.invalidateQueries({ queryKey: [ITEM_STOCK_QUERY_ROOT], type: "all" });
    void qc.invalidateQueries({ queryKey: [ITEM_STOCK_TAB_QUERY_ROOT], type: "all" });
  }, [importId, done, failed, qc]);

  return { ...query, done, failed };
}
