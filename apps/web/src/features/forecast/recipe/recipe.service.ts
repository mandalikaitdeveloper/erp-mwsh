import { RequestFGRecipeTableReportSchema, ResponseFGRecipeTableReportSchema, type RequestFGRecipeTableReportDTO, type ResponseFGRecipeTableReportDTO } from "@erp/shared/forecast/recipe/recipe.schema";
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
    ResponseFGRecipeSchema,
    ResponseFGRecipeListSchema,
    ResponseFGRecipeMaterialListSchema,
    ResponseFGRecipeDeleteSchema,
} from "@erp/shared/forecast/recipe/recipe.schema";

type QueryParams = Record<string, string | number | boolean | null | undefined>;

const BASE = "/forecast/recipe";

const toParams = (query: QueryFGRecipeDTO): QueryParams => ({
    search: query.search,
    category_slug: query.category_slug,
    size: query.size,
    fg_status: query.fg_status,
    recipe_state: query.recipe_state,
    page: query.page != null ? Number(query.page) : undefined,
    take: query.take != null ? Number(query.take) : undefined,
    sortBy: query.sortBy,
    sortOrder: query.sortOrder,
    ...(query.start_month === undefined ? {} : { start_month: query.start_month }),
    ...(query.start_year === undefined ? {} : { start_year: query.start_year }),
    ...(query.horizon === undefined ? {} : { horizon: query.horizon }),
});

export const list = async (
    params: QueryFGRecipeDTO = {},
): Promise<PaginatedResponse<ResponseFGRecipeDTO, QueryFGRecipeDTO>> =>
    ResponseFGRecipeListSchema.parse(await apiFetch<unknown>(BASE, { searchParams: toParams(params) }));

export const materials = async (
    params: QueryFGRecipeDTO = {},
): Promise<PaginatedResponse<ResponseFGRecipeMaterialOptionDTO, QueryFGRecipeDTO>> => {
    const query = QueryFGRecipeSchema.parse(params);
    const response: unknown = await apiFetch<unknown>(
        `${BASE}/lookup/materials`,
        { searchParams: toParams(query) },
    );
    return ResponseFGRecipeMaterialListSchema.parse(response);
};

export const detail = async (fgSlug: string): Promise<ResponseFGRecipeDTO> =>
    ResponseFGRecipeSchema.parse(await apiFetch<unknown>(`${BASE}/${fgSlug}`));

export const upsert = async (fgSlug: string, body: RequestFGRecipeDTO): Promise<ResponseFGRecipeDTO> =>
    ResponseFGRecipeSchema.parse(await apiFetch<unknown>(`${BASE}/${fgSlug}`, { method: "PUT", json: body }));

export const destroy = async (fgSlug: string): Promise<{ message: string }> =>
    ResponseFGRecipeDeleteSchema.parse(await apiFetch<unknown>(`${BASE}/${fgSlug}`, { method: "DELETE" }));

export const exportCsv = (query: QueryFGRecipeExportDTO): Promise<Blob> => {
    const validated = QueryFGRecipeExportSchema.parse(query);
    return apiFetchBlob(`${BASE}/export/csv`, {
        searchParams: {
            recipe_state: validated.recipe_state,
            search: validated.search,
            category_slug: validated.category_slug,
            size: validated.size,
            fg_status: validated.fg_status,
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
            category_slug: validated.category_slug,
            size: validated.size,
            fg_status: validated.fg_status,
            sortBy: validated.sortBy,
            sortOrder: validated.sortOrder,
        },
    });
    return ResponseFGRecipeReportSchema.array().parse(response);
};

export const exportReportCsv = async (body: RequestFGRecipeTableReportDTO): Promise<Blob> =>
    apiFetchBlob(`/forecast/recipe/report/csv`, { method: "POST", json: RequestFGRecipeTableReportSchema.parse(body) });

export const report = async (body: RequestFGRecipeTableReportDTO): Promise<ResponseFGRecipeTableReportDTO> =>
    ResponseFGRecipeTableReportSchema.parse(await apiFetch<unknown>(`/forecast/recipe/report/print`, { method: "POST", json: RequestFGRecipeTableReportSchema.parse(body) }));
