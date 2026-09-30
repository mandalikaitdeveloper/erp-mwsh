import { apiFetch } from "@/lib/api";
import {
  ResponseEnqueueFGRecipeImportSchema,
  ResponseFGRecipeImportPreviewSchema,
  ResponseFGRecipeImportStatusSchema,
  type RequestFGRecipeImportDTO,
  type ResponseEnqueueFGRecipeImportDTO,
  type ResponseFGRecipeImportPreviewDTO,
  type ResponseFGRecipeImportStatusDTO,
} from "@erp/shared/forecast/recipe/import/import.schema";

const BASE = "/forecast/recipe/import";

export const preview = async (file: File): Promise<ResponseFGRecipeImportPreviewDTO> => {
  const formData = new FormData();
  formData.append("file", file);
  const response: unknown = await apiFetch<unknown>(`${BASE}/preview`, { method: "POST", formData });
  return ResponseFGRecipeImportPreviewSchema.parse(response);
};

export const getPreview = async (importId: string): Promise<ResponseFGRecipeImportPreviewDTO> => {
  const response: unknown = await apiFetch<unknown>(`${BASE}/preview/${importId}`);
  return ResponseFGRecipeImportPreviewSchema.parse(response);
};

export const execute = async (body: RequestFGRecipeImportDTO): Promise<ResponseEnqueueFGRecipeImportDTO> => {
  const response: unknown = await apiFetch<unknown>(`${BASE}/execute`, { method: "POST", json: body });
  return ResponseEnqueueFGRecipeImportSchema.parse(response);
};

export const getStatus = async (importId: string): Promise<ResponseFGRecipeImportStatusDTO> => {
  const response: unknown = await apiFetch<unknown>(`${BASE}/status/${importId}`);
  return ResponseFGRecipeImportStatusSchema.parse(response);
};
