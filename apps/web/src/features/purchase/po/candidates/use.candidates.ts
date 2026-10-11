import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import type { ApiClientError } from "@/lib/api";
import { candidatesKeys, candidatesQueries } from "./candidates.queries";
import { purchasePoKeys } from "../po.queries";
import * as candidatesService from "./candidates.service";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type {
    RequestPurchaseRmCandidateApproveDTO,
    RequestPurchaseRmCandidateCorrectionDeleteDTO,
    RequestPurchaseRmCandidateCorrectionDTO,
    RequestPurchaseRmCandidateDraftActionDTO,
    ResponsePurchaseRmCandidateCorrectionDeleteDTO,
    ResponsePurchaseRmCandidateCorrectionDTO,
    ResponsePurchaseRmCandidateWorkOrderDTO,
} from "@erp/shared/purchase/po/candidates/candidates.schema";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";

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

/** Work Order state is shared with Forecast RM, so both caches refresh after a write. */
function useInvalidateCandidateWorkOrder() {
    const queryClient = useQueryClient();
    return () => void Promise.all([
        queryClient.invalidateQueries({ queryKey: candidatesKeys.all, type: "all" }),
        queryClient.invalidateQueries({ queryKey: forecastRmKeys.all, type: "all" }),
    ]);
}

export function useActionApproveCandidateWorkOrder(scope: PurchaseOrderCategoryDTO) {
    const invalidate = useInvalidateCandidateWorkOrder();
    return useMutation<ResponsePurchaseRmCandidateWorkOrderDTO, ApiClientError, { rmSlug: string; body: RequestPurchaseRmCandidateApproveDTO }>({
        mutationFn: ({ rmSlug, body }) => candidatesService.approveCandidateWorkOrder(scope, rmSlug, body),
        onSuccess: invalidate,
    });
}

export function useActionDeleteCandidateCorrection(scope: PurchaseOrderCategoryDTO) {
    const invalidate = useInvalidateCandidateWorkOrder();
    return useMutation<ResponsePurchaseRmCandidateCorrectionDeleteDTO, ApiClientError, { rmSlug: string; body: RequestPurchaseRmCandidateCorrectionDeleteDTO }>({
        mutationFn: ({ rmSlug, body }) => candidatesService.deleteCandidateCorrection(scope, rmSlug, body),
        onSuccess: invalidate,
    });
}

export function useFormCandidateCorrection(scope: PurchaseOrderCategoryDTO) {
    const invalidate = useInvalidateCandidateWorkOrder();
    return useMutation<ResponsePurchaseRmCandidateCorrectionDTO, ApiClientError, { rmSlug: string; body: RequestPurchaseRmCandidateCorrectionDTO }>({
        mutationFn: ({ rmSlug, body }) => candidatesService.saveCandidateCorrection(scope, rmSlug, body),
        onSuccess: invalidate,
    });
}
