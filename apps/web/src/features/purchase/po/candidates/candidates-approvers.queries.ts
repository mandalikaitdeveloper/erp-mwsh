import { queryOptions } from "@tanstack/react-query";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import type { QueryApproversDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import * as approversService from "./candidates-approvers.service";
import { candidatesKeys } from "./candidates.queries";

// Under the candidates root, so the existing candidate invalidation also refreshes the approvers.
export const candidatesApproversKeys = {
    all: [...candidatesKeys.all, "approvers"] as const,
    list: (category: PurchaseOrderCategoryDTO, params: QueryApproversDTO) => [...candidatesApproversKeys.all, category, params] as const,
};

export const candidatesApproversQueries = {
    list: (category: PurchaseOrderCategoryDTO, params: QueryApproversDTO) =>
        queryOptions({
            queryKey: candidatesApproversKeys.list(category, params),
            queryFn: () => approversService.listApprovers(category, params),
        }),
};
