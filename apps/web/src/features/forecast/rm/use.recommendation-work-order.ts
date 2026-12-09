import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiClientError } from "@/lib/api";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";
import type {
    RequestPurchaseRmCandidateApproveDTO,
    RequestPurchaseRmCandidateCorrectionDeleteDTO,
    RequestPurchaseRmCandidateCorrectionDTO,
    ResponsePurchaseRmCandidateCorrectionDeleteDTO,
    ResponsePurchaseRmCandidateCorrectionDTO,
    ResponsePurchaseRmCandidateWorkOrderDTO,
} from "@erp/shared/purchase/po/candidates/candidates.schema";
import { forecastRmKeys } from "./rm.queries";
import * as forecastRmService from "./rm.service";

/** A Work Order or correction change moves both the Recommendation list and the Purchase candidate pages. */
function useInvalidateRecommendation() {
    const queryClient = useQueryClient();
    return () => void Promise.all([
        queryClient.invalidateQueries({ queryKey: forecastRmKeys.all, type: "all" }),
        queryClient.invalidateQueries({ queryKey: candidatesKeys.all, type: "all" }),
    ]);
}

export function useActionApproveRmWorkOrder() {
    const invalidate = useInvalidateRecommendation();
    return useMutation<ResponsePurchaseRmCandidateWorkOrderDTO, ApiClientError, { item_id: string; body: RequestPurchaseRmCandidateApproveDTO }>({
        mutationFn: ({ item_id, body }) => forecastRmService.approveItemWorkOrder(item_id, body),
        onSuccess: invalidate,
    });
}

export function useFormRmCorrection() {
    const invalidate = useInvalidateRecommendation();
    return useMutation<ResponsePurchaseRmCandidateCorrectionDTO, ApiClientError, { item_id: string; body: RequestPurchaseRmCandidateCorrectionDTO }>({
        mutationFn: ({ item_id, body }) => forecastRmService.saveItemCorrection(item_id, body),
        onSuccess: invalidate,
    });
}

export function useActionDeleteRmCorrection() {
    const invalidate = useInvalidateRecommendation();
    return useMutation<ResponsePurchaseRmCandidateCorrectionDeleteDTO, ApiClientError, { item_id: string; body: RequestPurchaseRmCandidateCorrectionDeleteDTO }>({
        mutationFn: ({ item_id, body }) => forecastRmService.deleteItemCorrection(item_id, body),
        onSuccess: invalidate,
    });
}
