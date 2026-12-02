import { useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import type { RequestPreviewItemStockImportDTO, ResponseEnqueueItemStockImportDTO, ResponseItemStockImportPreviewDTO } from "@erp/shared/warehouse/item-stock/import/import.schema";
import { apiErrorCode, type ApiClientError } from "@/lib/api";
import { downloadBlob } from "@/lib/utils";
import { errorAtom } from "@/shared/store";
import { ITEM_STOCK_QUERY_ROOT } from "../stock/stock.queries";
import { itemStockImportQueries } from "./import.queries";
import { itemStockImportTemplateFileName } from "./import-view";
import * as service from "./import.service";

type ItemStockType = "fg" | "rm";
export function useActionItemStockImport(type: ItemStockType) {
  const setError = useSetAtom(errorAtom);
  const preview = useMutation<ResponseItemStockImportPreviewDTO, ApiClientError, { file: File; request: RequestPreviewItemStockImportDTO }>({ mutationFn: ({ file, request }) => service.preview(type, file, request) });
  const execute = useMutation<ResponseEnqueueItemStockImportDTO, ApiClientError, string>({ mutationFn: (id) => service.execute(type, id) });
  const template = useMutation<Blob, ApiClientError, void>({
    mutationFn: () => service.template(type),
    onSuccess: (blob) => downloadBlob(blob, itemStockImportTemplateFileName(type)),
    onError: (error) => {
      let message = "Template gagal diunduh. Coba lagi.";
      if (error.status === 429) message = "Terlalu banyak permintaan impor. Tunggu sebentar, lalu coba lagi.";
      if (error.status === 400 && apiErrorCode(error) === "IMPORT_TEMPLATE_TOO_LARGE") {
        message = "Template tidak bisa dibuat: item aktif lebih dari 10.000.";
      }
      setError({ message });
    },
  });
  return { preview, execute, template };
}
export function useItemStockImportPreview(type: ItemStockType, id: string) { return useQuery(itemStockImportQueries.preview(type, id)); }
export function useItemStockImportStatus(type: ItemStockType, id: string) {
  const qc = useQueryClient();
  const query = useQuery(itemStockImportQueries.status(type, id));
  const done = query.data?.state === "DONE";
  const failed = query.data?.state === "FAILED";
  const invalidated = useRef(new Set<string>());
  useEffect(() => {
    if (!id || !(done || failed) || invalidated.current.has(id)) return;
    invalidated.current.add(id);
    void qc.invalidateQueries({ queryKey: [ITEM_STOCK_QUERY_ROOT], type: "all" });
  }, [id, done, failed, qc]);
  return { ...query, done, failed };
}
