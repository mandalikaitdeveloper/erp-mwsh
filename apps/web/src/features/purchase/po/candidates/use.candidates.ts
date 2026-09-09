import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import type { ApiClientError } from "@/lib/api";
import { candidatesKeys, candidatesQueries } from "./candidates.queries";
import { purchasePoKeys } from "../po.queries";
import * as candidatesService from "./candidates.service";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { RequestPurchaseRmCandidateDraftActionDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";

/** Supplier comparison for one RM; disabled until an `rmSlug` is selected. */
export function useRmCandidateSuppliers(scope: PurchaseOrderCategoryDTO, rmSlug: string | null) {
    const options = candidatesQueries.suppliers(scope, rmSlug ?? "");
    return useQuery({
        queryKey: options.queryKey,
        queryFn: rmSlug === null ? skipToken : options.queryFn,
    });
}

export function useActionAddRmCandidateToPo(scope: PurchaseOrderCategoryDTO) {
    const queryClient = useQueryClient();
    return useMutation<ResponsePurchaseOrderDTO, ApiClientError, { rmSlug: string; body: RequestPurchaseRmCandidateDraftActionDTO }>({
        mutationFn: ({ rmSlug, body }) => candidatesService.addCandidateToDraft(scope, rmSlug, body),
        onSuccess: () => {
            void Promise.all([
                queryClient.invalidateQueries({ queryKey: candidatesKeys.all, type: "all" }),
                queryClient.invalidateQueries({ queryKey: purchasePoKeys.all, type: "all" }),
            ]);
        },
    });
}
