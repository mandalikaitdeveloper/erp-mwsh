import type { QueryItemCategoryDTO, ResponseItemCategoryDTO } from "@erp/shared/item/category/category.schema";
import { apiFetch } from "@/lib/api";

const BASE = "/item/category";

// ─── READ (lookup, not paged) ──────────────────────────────────────
export const list = (params: QueryItemCategoryDTO = {}): Promise<ResponseItemCategoryDTO[]> =>
  apiFetch(BASE, { searchParams: params });
