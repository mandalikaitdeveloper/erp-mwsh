import { apiFetch, apiFetchBlob } from "@/lib/api";
import {
    RequestProductionRecipeReportSchema,
    ResponseProductionRecipeComponentSchema,
    ResponseProductionRecipeDeleteSchema,
    ResponseProductionRecipeListSchema,
    ResponseProductionRecipeLookupListSchema,
    ResponseProductionRecipeReportSchema,
    ResponseProductionRecipeSchema,
    type QueryProductionRecipeComponentDTO,
    type QueryProductionRecipeDTO,
    type QueryProductionRecipeLookupDTO,
    type RequestProductionRecipeReportDTO,
    type RequestSaveProductionRecipeDTO,
    type ResponseProductionRecipeComponentDTO,
    type ResponseProductionRecipeDeleteDTO,
    type ResponseProductionRecipeDTO,
    type ResponseProductionRecipeListDTO,
    type ResponseProductionRecipeLookupListDTO,
    type ResponseProductionRecipeReportDTO,
} from "@erp/shared/production/recipe/recipe.schema";

const BASE = "/production/recipe";

export const list = async (params: QueryProductionRecipeDTO = {}): Promise<ResponseProductionRecipeListDTO> =>
    ResponseProductionRecipeListSchema.parse(await apiFetch<unknown>(BASE, { searchParams: params }));

export const detail = async (itemId: string): Promise<ResponseProductionRecipeDTO> =>
    ResponseProductionRecipeSchema.parse(await apiFetch<unknown>(`${BASE}/${itemId}`));

// The outcome flag: a lost answer throws ApiOutcomeUnknownError, so the sheet shows the uncertain state (ui.md).
export const save = async (itemId: string, body: RequestSaveProductionRecipeDTO): Promise<ResponseProductionRecipeDTO> =>
    ResponseProductionRecipeSchema.parse(await apiFetch<unknown>(`${BASE}/${itemId}`, {
        method: "PUT",
        json: body,
        throwOnUnknownOutcome: true,
    }));

// A lost answer throws ApiOutcomeUnknownError, so the dialog shows the uncertain state (FS12).
export const destroy = async (itemId: string): Promise<ResponseProductionRecipeDeleteDTO> =>
    ResponseProductionRecipeDeleteSchema.parse(await apiFetch<unknown>(`${BASE}/${itemId}`, { method: "DELETE", throwOnUnknownOutcome: true }));

export const lookupComponents = async (params: QueryProductionRecipeLookupDTO = {}): Promise<ResponseProductionRecipeLookupListDTO> =>
    ResponseProductionRecipeLookupListSchema.parse(await apiFetch<unknown>(`${BASE}/lookup/components`, { searchParams: params }));

export const componentDetail = async (itemId: string, params: QueryProductionRecipeComponentDTO = {}): Promise<ResponseProductionRecipeComponentDTO> =>
    ResponseProductionRecipeComponentSchema.parse(await apiFetch<unknown>(`${BASE}/components/${itemId}`, { searchParams: params }));

export const exportCsv = (body: RequestProductionRecipeReportDTO): Promise<Blob> =>
    apiFetchBlob(`${BASE}/report/csv`, { method: "POST", json: RequestProductionRecipeReportSchema.parse(body) });

export const report = async (body: RequestProductionRecipeReportDTO): Promise<ResponseProductionRecipeReportDTO> =>
    ResponseProductionRecipeReportSchema.parse(await apiFetch<unknown>(`${BASE}/report/print`, {
        method: "POST",
        json: RequestProductionRecipeReportSchema.parse(body),
    }));
