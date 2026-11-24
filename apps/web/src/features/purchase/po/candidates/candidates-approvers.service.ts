import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import { ResponseApproversSchema, type QueryApproversDTO, type ResponseApproversDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { apiFetch } from "@/lib/api";

const BASE = "/purchase/po/candidates";

const categoryPath = (category: PurchaseOrderCategoryDTO): string =>
    category === "FRAGRANCE" ? "fragrance" : `general/${category.toLowerCase()}`;

export const listApprovers = (category: PurchaseOrderCategoryDTO, params: QueryApproversDTO): Promise<ResponseApproversDTO> =>
    apiFetch<unknown>(`${BASE}/${categoryPath(category)}/approvers`, { searchParams: params })
        .then((response) => ResponseApproversSchema.parse(response));
