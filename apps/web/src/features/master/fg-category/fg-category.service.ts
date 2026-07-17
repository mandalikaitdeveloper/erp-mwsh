import { apiFetch } from "@/lib/api";
import type { QueryFGCategoryDTO, ResponseFGCategoryDTO } from "./fg-category.schema";

const BASE = "/master/fg-category";

export type FGCategoryListResult = {
    items: ResponseFGCategoryDTO[];
    total: number;
    page: number;
    take: number;
};

export const list = (params: QueryFGCategoryDTO = {}): Promise<FGCategoryListResult> =>
    apiFetch(BASE, { searchParams: params });
