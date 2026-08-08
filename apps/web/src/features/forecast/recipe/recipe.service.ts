import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import type {
    QueryFGRecipeDTO,
    RequestFGRecipeDTO,
    ResponseFGRecipeDTO,
} from "@erp/shared/forecast/recipe/recipe.schema";

type QueryParams = Record<string, string | number | boolean | null | undefined>;

const BASE = "/forecast/recipe";

const toParams = (query: QueryFGRecipeDTO): QueryParams => ({
    search: query.search,
    page: query.page != null ? Number(query.page) : undefined,
    take: query.take != null ? Number(query.take) : undefined,
    sortBy: query.sortBy,
    sortOrder: query.sortOrder,
});

export const list = (
    params: QueryFGRecipeDTO = {},
): Promise<PaginatedResponse<ResponseFGRecipeDTO, QueryFGRecipeDTO>> =>
    apiFetch<PaginatedResponse<ResponseFGRecipeDTO, QueryFGRecipeDTO>>(BASE, { searchParams: toParams(params) });

export const detail = (fgSlug: string): Promise<ResponseFGRecipeDTO> =>
    apiFetch<ResponseFGRecipeDTO>(`${BASE}/${fgSlug}`);

export const upsert = (fgSlug: string, body: RequestFGRecipeDTO): Promise<ResponseFGRecipeDTO> =>
    apiFetch<ResponseFGRecipeDTO>(`${BASE}/${fgSlug}`, { method: "PUT", json: body });

export const destroy = (fgSlug: string): Promise<{ message: string }> =>
    apiFetch<{ message: string }>(`${BASE}/${fgSlug}`, { method: "DELETE" });
