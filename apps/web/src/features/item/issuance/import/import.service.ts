import {
  QueryItemIssuanceImportTemplateSchema,
  RequestExecuteItemIssuanceImportSchema,
  ResponseEnqueueItemIssuanceImportSchema,
  ResponseItemIssuanceImportPreviewSchema,
  ResponseItemIssuanceImportStatusSchema,
  type QueryItemIssuanceImportTemplateDTO,
  type RequestPreviewItemIssuanceImportDTO,
  type ResponseEnqueueItemIssuanceImportDTO,
  type ResponseItemIssuanceImportPreviewDTO,
  type ResponseItemIssuanceImportStatusDTO,
} from "@erp/shared/item/issuance/import/import.schema";
import { apiFetch, apiFetchBlob } from "@/lib/api";
import type { ItemIssuanceType } from "../issuance.service";

// `/api/app/item/issuance/{type}/import/...` (docs/modules/item/issuance/api.md → CSV and import format).
const base = (type: ItemIssuanceType) => `/item/issuance/${type}/import`;

/**
 * Preview upload (BR8). The multipart form holds the file, the period, and, for a single-mode file, the channel.
 * A multi-mode file sends no channel: the API answers 400 when it holds one.
 */
export const preview = async (
  type: ItemIssuanceType,
  file: File,
  request: RequestPreviewItemIssuanceImportDTO,
): Promise<ResponseItemIssuanceImportPreviewDTO> => {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("year", String(request.year));
  formData.append("month", String(request.month));
  if (request.channel_code !== undefined) formData.append("channel_code", request.channel_code);
  const response = await apiFetch<unknown>(`${base(type)}/preview`, { method: "POST", formData });
  return ResponseItemIssuanceImportPreviewSchema.parse(response);
};

export const getPreview = async (type: ItemIssuanceType, importId: string): Promise<ResponseItemIssuanceImportPreviewDTO> =>
  ResponseItemIssuanceImportPreviewSchema.parse(await apiFetch<unknown>(`${base(type)}/preview/${importId}`));

// Period and channel come from the stored preview, so the body holds only the id.
export const execute = async (type: ItemIssuanceType, importId: string): Promise<ResponseEnqueueItemIssuanceImportDTO> => {
  const json = RequestExecuteItemIssuanceImportSchema.parse({ import_id: importId });
  return ResponseEnqueueItemIssuanceImportSchema.parse(await apiFetch<unknown>(`${base(type)}/execute`, { method: "POST", json }));
};

export const getStatus = async (type: ItemIssuanceType, importId: string): Promise<ResponseItemIssuanceImportStatusDTO> =>
  ResponseItemIssuanceImportStatusSchema.parse(await apiFetch<unknown>(`${base(type)}/status/${importId}`));

// The client saves the CSV under a name built from constants (import-view.ts → issuanceImportTemplateFileName). The server sends the same name in Content-Disposition.
export const template = (type: ItemIssuanceType, mode: QueryItemIssuanceImportTemplateDTO["mode"]): Promise<Blob> =>
  apiFetchBlob(`${base(type)}/template`, { searchParams: QueryItemIssuanceImportTemplateSchema.parse({ mode }) });
