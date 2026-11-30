import { apiFetch } from "@/lib/api";
import {
    ResponseEnqueueProductionRecipeImportSchema,
    ResponseProductionRecipeImportPreviewSchema,
    ResponseProductionRecipeImportStatusSchema,
    type ProductionRecipeImportModeDTO,
    type RequestProductionRecipeImportDTO,
    type ResponseEnqueueProductionRecipeImportDTO,
    type ResponseProductionRecipeImportPreviewDTO,
    type ResponseProductionRecipeImportStatusDTO,
} from "@erp/shared/production/recipe/import/import.schema";

const BASE = "/production/recipe/import";

export const preview = async (file: File): Promise<ResponseProductionRecipeImportPreviewDTO> => {
    const formData = new FormData();
    formData.append("file", file);
    return ResponseProductionRecipeImportPreviewSchema.parse(await apiFetch<unknown>(`${BASE}/preview`, { method: "POST", formData }));
};

export const getPreview = async (importId: string): Promise<ResponseProductionRecipeImportPreviewDTO> =>
    ResponseProductionRecipeImportPreviewSchema.parse(await apiFetch<unknown>(`${BASE}/preview/${importId}`));

// The job starts in the worker. The answer holds the job state, and the page polls the status after it.
// A lost answer throws ApiOutcomeUnknownError: the job may be queued already (FS12).
export const execute = async (importId: string, mode: ProductionRecipeImportModeDTO): Promise<ResponseEnqueueProductionRecipeImportDTO> => {
    const body: RequestProductionRecipeImportDTO = { import_id: importId, mode };
    return ResponseEnqueueProductionRecipeImportSchema.parse(await apiFetch<unknown>(`${BASE}/execute`, {
        method: "POST",
        json: body,
        throwOnUnknownOutcome: true,
    }));
};

export const getStatus = async (importId: string): Promise<ResponseProductionRecipeImportStatusDTO> =>
    ResponseProductionRecipeImportStatusSchema.parse(await apiFetch<unknown>(`${BASE}/status/${importId}`));
