import {
  RequestExecuteItemStockImportSchema,
  RequestPreviewItemStockImportSchema,
  ResponseEnqueueItemStockImportSchema,
  ResponseItemStockImportPreviewSchema,
  ResponseItemStockImportStatusSchema,
  type RequestPreviewItemStockImportDTO,
  type ResponseEnqueueItemStockImportDTO,
  type ResponseItemStockImportPreviewDTO,
  type ResponseItemStockImportStatusDTO,
} from "@erp/shared/warehouse/item-stock/import/import.schema";
import { apiFetch, apiFetchBlob } from "@/lib/api";

type ItemStockType = "fg" | "rm";

const base = (type: ItemStockType) => `/warehouse/item-stock/${type}/import`;

export async function preview(
  type: ItemStockType,
  file: File,
  request: RequestPreviewItemStockImportDTO,
): Promise<ResponseItemStockImportPreviewDTO> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("location_slug", RequestPreviewItemStockImportSchema.parse(request).location_slug);
  const body = await apiFetch<unknown>(`${base(type)}/preview`, { method: "POST", formData });
  return ResponseItemStockImportPreviewSchema.parse(body);
}

export async function getPreview(type: ItemStockType, id: string): Promise<ResponseItemStockImportPreviewDTO> {
  const body = await apiFetch<unknown>(`${base(type)}/preview/${id}`);
  return ResponseItemStockImportPreviewSchema.parse(body);
}

export async function execute(type: ItemStockType, id: string): Promise<ResponseEnqueueItemStockImportDTO> {
  const json = RequestExecuteItemStockImportSchema.parse({ import_id: id });
  const body = await apiFetch<unknown>(`${base(type)}/execute`, { method: "POST", json });
  return ResponseEnqueueItemStockImportSchema.parse(body);
}

export async function getStatus(type: ItemStockType, id: string): Promise<ResponseItemStockImportStatusDTO> {
  const body = await apiFetch<unknown>(`${base(type)}/status/${id}`);
  return ResponseItemStockImportStatusSchema.parse(body);
}

export const template = (type: ItemStockType): Promise<Blob> => apiFetchBlob(`${base(type)}/template`);
