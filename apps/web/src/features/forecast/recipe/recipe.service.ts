import { apiFetch, apiFetchBlob } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import type {
    QueryFGRecipeDTO,
    RequestFGRecipeDTO,
    ResponseFGRecipeDTO,
    ResponseFGRecipeMaterialOptionDTO,
    QueryFGRecipeExportDTO,
    ResponseFGRecipeReportDTO,
} from "@erp/shared/forecast/recipe/recipe.schema";
import {
    QueryFGRecipeSchema,
    QueryFGRecipeExportSchema,
    ResponseFGRecipeReportSchema,
    ResponseFGRecipeMaterialOptionSchema,
} from "@erp/shared/forecast/recipe/recipe.schema";

type QueryParams = Record<string, string | number | boolean | null | undefined>;

const BASE = "/forecast/recipe";

const toParams = (query: QueryFGRecipeDTO): QueryParams => ({
    search: query.search,
    recipe_state: query.recipe_state,
    page: query.page != null ? Number(query.page) : undefined,
    take: query.take != null ? Number(query.take) : undefined,
    sortBy: query.sortBy,
    sortOrder: query.sortOrder,
});

export const list = (
    params: QueryFGRecipeDTO = {},
): Promise<PaginatedResponse<ResponseFGRecipeDTO, QueryFGRecipeDTO>> =>
    apiFetch<PaginatedResponse<ResponseFGRecipeDTO, QueryFGRecipeDTO>>(BASE, { searchParams: toParams(params) });

export const materials = async (
    params: QueryFGRecipeDTO = {},
): Promise<PaginatedResponse<ResponseFGRecipeMaterialOptionDTO, QueryFGRecipeDTO>> => {
    const query = QueryFGRecipeSchema.parse(params);
    const response = await apiFetch<PaginatedResponse<ResponseFGRecipeMaterialOptionDTO, QueryFGRecipeDTO>>(
        `${BASE}/lookup/materials`,
        { searchParams: toParams(query) },
    );
    return { ...response, items: ResponseFGRecipeMaterialOptionSchema.array().parse(response.items) };
};

export const detail = (fgSlug: string): Promise<ResponseFGRecipeDTO> =>
    apiFetch<ResponseFGRecipeDTO>(`${BASE}/${fgSlug}`);

export const upsert = (fgSlug: string, body: RequestFGRecipeDTO): Promise<ResponseFGRecipeDTO> =>
    apiFetch<ResponseFGRecipeDTO>(`${BASE}/${fgSlug}`, { method: "PUT", json: body });

export const destroy = (fgSlug: string): Promise<{ message: string }> =>
    apiFetch<{ message: string }>(`${BASE}/${fgSlug}`, { method: "DELETE" });

export const exportCsv = (query: QueryFGRecipeExportDTO): Promise<Blob> => {
    const validated = QueryFGRecipeExportSchema.parse(query);
    return apiFetchBlob(`${BASE}/export/csv`, {
        searchParams: {
            recipe_state: validated.recipe_state,
            search: validated.search,
            sortBy: validated.sortBy,
            sortOrder: validated.sortOrder,
        },
        headers: { Accept: "text/csv" },
    });
};

export const exportRows = async (query: QueryFGRecipeExportDTO): Promise<ResponseFGRecipeReportDTO[]> => {
    const validated = QueryFGRecipeExportSchema.parse(query);
    const response: unknown = await apiFetch<unknown>(`${BASE}/export/print`, {
        searchParams: {
            recipe_state: validated.recipe_state,
            search: validated.search,
            sortBy: validated.sortBy,
            sortOrder: validated.sortOrder,
        },
    });
    return ResponseFGRecipeReportSchema.array().parse(response);
};
