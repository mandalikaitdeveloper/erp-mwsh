import { apiFetch } from "@/lib/api";
import type { QueryRMCategoryDTO, ResponseRMCategoryDTO } from "./rm-category.schema";

const BASE = "/master/rm-category";

export type RMCategoryListResult = {
    items: ResponseRMCategoryDTO[];
    total: number;
    page: number;
    take: number;
};

type QueryParams = Record<string, string | number | boolean | null | undefined>;
const toParams = (q: QueryRMCategoryDTO = {}): QueryParams => ({
    search: q.search,
    page: q.page,
    take: q.take,
});

export const list = (params: QueryRMCategoryDTO = {}): Promise<RMCategoryListResult> =>
    apiFetch(BASE, { searchParams: toParams(params) });
