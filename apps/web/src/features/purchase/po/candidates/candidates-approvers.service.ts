import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import type { QueryApproversDTO, ResponseApproversDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { apiFetch } from "@/lib/api";

const BASE = "/purchase/po/candidates";

const categoryPath = (category: PurchaseOrderCategoryDTO): string =>
    category === "FRAGRANCE" ? "fragrance" : `general/${category.toLowerCase()}`;

export const listApprovers = (category: PurchaseOrderCategoryDTO, params: QueryApproversDTO): Promise<ResponseApproversDTO> =>
    apiFetch<ResponseApproversDTO>(`${BASE}/${categoryPath(category)}/approvers`, { searchParams: params });
