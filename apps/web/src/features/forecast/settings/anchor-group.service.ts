import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import type {
    QueryRmAnchorGroupDTO,
    QueryRmAnchorGroupPreviewDTO,
    RequestRmAnchorGroupDTO,
    ResponseRmAnchorGroupDTO,
    ResponseRmAnchorGroupPreviewDTO,
} from "@erp/shared/forecast/rm/anchor-group.schema";
import type {
    QueryFGRecipeDTO,
    ResponseFGRecipeMaterialOptionDTO,
} from "@erp/shared/forecast/recipe/recipe.schema";
import {
    QueryFGRecipeSchema,
    ResponseFGRecipeMaterialListSchema,
} from "@erp/shared/forecast/recipe/recipe.schema";

const BASE = "/forecast/rm/anchor-groups";

type QueryParams = Record<string, string | number | boolean | null | undefined>;

const toMaterialParams = (query: QueryFGRecipeDTO): QueryParams => ({
    search: query.search,
    category_slug: query.category_slug,
    size: query.size,
    recipe_state: query.recipe_state,
    page: query.page != null ? Number(query.page) : undefined,
    take: query.take != null ? Number(query.take) : undefined,
    sortBy: query.sortBy,
    sortOrder: query.sortOrder,
    ...(query.start_month === undefined ? {} : { start_month: query.start_month }),
    ...(query.start_year === undefined ? {} : { start_year: query.start_year }),
    ...(query.horizon === undefined ? {} : { horizon: query.horizon }),
});

export const list = (
    params: QueryRmAnchorGroupDTO = {},
): Promise<PaginatedResponse<ResponseRmAnchorGroupDTO, QueryRmAnchorGroupDTO>> =>
    apiFetch<PaginatedResponse<ResponseRmAnchorGroupDTO, QueryRmAnchorGroupDTO>>(BASE, { searchParams: params });

export const materials = async (
    params: QueryFGRecipeDTO = {},
): Promise<PaginatedResponse<ResponseFGRecipeMaterialOptionDTO, QueryFGRecipeDTO>> => {
    const query = QueryFGRecipeSchema.parse(params);
    const response: unknown = await apiFetch<unknown>(
        `${BASE}/lookup/materials`,
        { searchParams: toMaterialParams(query) },
    );
    return ResponseFGRecipeMaterialListSchema.parse(response);
};

export const detail = (id: number): Promise<ResponseRmAnchorGroupDTO> =>
    apiFetch<ResponseRmAnchorGroupDTO>(`${BASE}/${id}`);

export const create = (body: RequestRmAnchorGroupDTO): Promise<ResponseRmAnchorGroupDTO> =>
    apiFetch<ResponseRmAnchorGroupDTO>(BASE, { method: "POST", json: body });

export const update = (id: number, body: RequestRmAnchorGroupDTO): Promise<ResponseRmAnchorGroupDTO> =>
    apiFetch<ResponseRmAnchorGroupDTO>(`${BASE}/${id}`, { method: "PUT", json: body });

export const remove = (id: number): Promise<void> =>
    apiFetch<void>(`${BASE}/${id}`, { method: "DELETE" });

export const deleteGroup = remove;
export { remove as delete };

export const preview = (
    id: number,
    params: QueryRmAnchorGroupPreviewDTO,
): Promise<ResponseRmAnchorGroupPreviewDTO> =>
    apiFetch<ResponseRmAnchorGroupPreviewDTO>(`${BASE}/${id}/preview`, { searchParams: params });
