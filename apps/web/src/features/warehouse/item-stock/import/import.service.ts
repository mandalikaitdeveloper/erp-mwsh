import { RequestExecuteItemStockImportSchema, RequestPreviewItemStockImportSchema, ResponseEnqueueItemStockImportSchema, ResponseItemStockImportPreviewSchema, ResponseItemStockImportStatusSchema, type RequestPreviewItemStockImportDTO, type ResponseEnqueueItemStockImportDTO, type ResponseItemStockImportPreviewDTO, type ResponseItemStockImportStatusDTO } from "@erp/shared/warehouse/item-stock/import/import.schema";
import { apiFetch, apiFetchBlob } from "@/lib/api";

type ItemStockType = "fg" | "rm";
const base = (type: ItemStockType) => `/warehouse/item-stock/${type}/import`;

export async function preview(type: ItemStockType, file: File, request: RequestPreviewItemStockImportDTO): Promise<ResponseItemStockImportPreviewDTO> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("location_slug", RequestPreviewItemStockImportSchema.parse(request).location_slug);
  return ResponseItemStockImportPreviewSchema.parse(await apiFetch<unknown>(`${base(type)}/preview`, { method: "POST", formData }));
}
export const getPreview = async (type: ItemStockType, id: string): Promise<ResponseItemStockImportPreviewDTO> => ResponseItemStockImportPreviewSchema.parse(await apiFetch<unknown>(`${base(type)}/preview/${id}`));
export const execute = async (type: ItemStockType, id: string): Promise<ResponseEnqueueItemStockImportDTO> => ResponseEnqueueItemStockImportSchema.parse(await apiFetch<unknown>(`${base(type)}/execute`, { method: "POST", json: RequestExecuteItemStockImportSchema.parse({ import_id: id }) }));
export const getStatus = async (type: ItemStockType, id: string): Promise<ResponseItemStockImportStatusDTO> => ResponseItemStockImportStatusSchema.parse(await apiFetch<unknown>(`${base(type)}/status/${id}`));
export const template = (type: ItemStockType): Promise<Blob> => apiFetchBlob(`${base(type)}/template`);
