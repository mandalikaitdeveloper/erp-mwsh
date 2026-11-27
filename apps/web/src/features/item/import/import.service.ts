import { apiFetch } from "@/lib/api";
import {
  ITEM_IMPORT_MODE,
  ItemImportPreviewResponseSchema,
  ItemImportStatusSchema,
  type ItemImportPreviewResponseDTO,
  type ItemImportStatusDTO,
  type RequestExecuteItemImportDTO,
} from "@erp/shared/item/import/import.schema";

// URL segment of the item type: `/api/app/item/{type}/import/...` (docs/modules/item/api.md).
export type ItemImportRoute = "fg" | "rm";
// BR23: `update` (default) or `skip`.
export type ItemImportMode = (typeof ITEM_IMPORT_MODE)[number];

const base = (type: ItemImportRoute) => `/item/${type}/import`;

export const preview = async (type: ItemImportRoute, file: File): Promise<ItemImportPreviewResponseDTO> => {
  const formData = new FormData();
  formData.append("file", file);
  const response = await apiFetch<unknown>(`${base(type)}/preview`, { method: "POST", formData });
  return ItemImportPreviewResponseSchema.parse(response);
};

export const getPreview = async (type: ItemImportRoute, importId: string): Promise<ItemImportPreviewResponseDTO> =>
  ItemImportPreviewResponseSchema.parse(await apiFetch<unknown>(`${base(type)}/preview/${importId}`));

// The contract defines no body for the 202 answer. The client reads none of it and polls the status.
export const execute = (type: ItemImportRoute, importId: string, mode: ItemImportMode): Promise<void> => {
  const body: RequestExecuteItemImportDTO = { import_id: importId, mode };
  return apiFetch<void>(`${base(type)}/execute`, { method: "POST", json: body });
};

export const getStatus = async (type: ItemImportRoute, importId: string): Promise<ItemImportStatusDTO> =>
  ItemImportStatusSchema.parse(await apiFetch<unknown>(`${base(type)}/status/${importId}`));
