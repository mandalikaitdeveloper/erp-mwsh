// apps/web/src/features/inventory/rm/stock/import/import.service.ts
import { apiFetch } from "@/lib/api";
import type {
  ResponseRMStockImportDTO,
  ResponseRMStockImportPreviewDTO,
  ResponseEnqueueRMStockImportDTO,
  ResponseRMStockImportStatusDTO,
} from "@erp/shared/inventory/rm/stock/import/import.schema";

const BASE = "/inventory/rm/stock/import";

export const preview = (file: File): Promise<ResponseRMStockImportDTO> => {
  const fd = new FormData();
  fd.append("file", file);
  return apiFetch(`${BASE}/preview`, { method: "POST", formData: fd });
};

export const getPreview = (
  importId: string,
): Promise<ResponseRMStockImportPreviewDTO> =>
  apiFetch(`${BASE}/preview/${importId}`);

export const execute = (
  importId: string,
): Promise<ResponseEnqueueRMStockImportDTO> =>
  apiFetch(`${BASE}/execute`, {
    method: "POST",
    json: { import_id: importId },
  });

export const getStatus = (
  importId: string,
): Promise<ResponseRMStockImportStatusDTO> =>
  apiFetch(`${BASE}/status/${importId}`);
