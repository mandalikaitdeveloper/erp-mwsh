// apps/web/src/features/inventory/fg/stock/import/import.service.ts
import { apiFetch, apiFetchBlob } from "@/lib/api";
import type {
  ResponseFGStockImportDTO,
  ResponseFGStockImportPreviewDTO,
  ResponseEnqueueFGStockImportDTO,
  ResponseFGStockImportStatusDTO,
  RequestExecuteFGStockImportDTO,
} from "@erp/shared/inventory/fg/stock/import/import.schema";

const BASE = "/inventory/fg/stock/import";

export const preview = (file: File): Promise<ResponseFGStockImportDTO> => {
  const fd = new FormData();
  fd.append("file", file);
  return apiFetch(`${BASE}/preview`, { method: "POST", formData: fd });
};

export const getPreview = (
  importId: string,
): Promise<ResponseFGStockImportPreviewDTO> =>
  apiFetch(`${BASE}/preview/${importId}`);

export const execute = (
  body: RequestExecuteFGStockImportDTO,
): Promise<ResponseEnqueueFGStockImportDTO> =>
  apiFetch(`${BASE}/execute`, {
    method: "POST",
    json: body,
  });

export const downloadTemplate = (): Promise<Blob> =>
  apiFetchBlob(`${BASE}/template`, { headers: { Accept: "text/csv" } });

export const getStatus = (
  importId: string,
): Promise<ResponseFGStockImportStatusDTO> =>
  apiFetch(`${BASE}/status/${importId}`);
