import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiErrorCode, type ApiClientError } from "@/lib/api";
import { PURCHASE_TRACKING_ERROR_CODE } from "@erp/shared/purchase/tracking/tracking.schema";
import type {
    RequestPurchaseRejectFollowupDTO,
    ResponsePurchaseRejectFollowupDecisionDTO,
} from "@erp/shared/purchase/po/reject-followup/reject-followup.schema";
import { purchaseTrackingKeys } from "@/features/purchase/tracking/tracking.queries";
import { invalidateRecommendationQueries } from "@/features/forecast/recommendation/recommendation.queries";
import { poQueries, purchasePoKeys } from "./po.queries";
import * as poService from "./po.service";
import { useDecisionIdempotencyKey } from "./use.po";

export type RejectFollowupVariables = {
    slug: string;
    followupSlug: string;
    body: Omit<RequestPurchaseRejectFollowupDTO, "idempotency_key">;
};

/** The link of one photo of a baris cacat. Mount it while the photo is open (lot-inspection AB12). */
export const useRejectPhotoLink = (slug: string, photoSlug: string) =>
    useQuery({ ...poQueries.rejectPhoto(slug, photoSlug), refetchOnWindowFocus: false });

/**
 * Tindak Lanjut REJECT. One command key per dialog open (FS10): the same payload reuses the key, a changed payload or a
 * success renews it, and a 409 `IDEMPOTENCY_CONFLICT` releases it (the server holds the key for another payload). The outcome moves the PO Open quantity, so PO, tracking, and Recommendation caches refresh.
 */
export function useFormRejectFollowup(open: boolean) {
    const queryClient = useQueryClient();
    const { keyFor, reset } = useDecisionIdempotencyKey(open);
    return useMutation<ResponsePurchaseRejectFollowupDecisionDTO, ApiClientError, RejectFollowupVariables>({
        mutationKey: [...purchasePoKeys.all, "reject-followup"],
        mutationFn: ({ slug, followupSlug, body }) =>
            poService.decideRejectFollowup(slug, followupSlug, {
                ...body,
                idempotency_key: keyFor(JSON.stringify([slug, followupSlug, body])),
            }),
        onSuccess: () => {
            reset();
            void queryClient.invalidateQueries({ queryKey: purchasePoKeys.all, type: "all" });
            void queryClient.invalidateQueries({ queryKey: purchaseTrackingKeys.all, type: "all" });
            // A REPLACE reopens PO quantity, so the Recommendation unit shows an open PO blocker again (BR16, BR22).
            void invalidateRecommendationQueries(queryClient);
        },
        onError: (error) => {
            if (error.status === 409 && apiErrorCode(error) === PURCHASE_TRACKING_ERROR_CODE.IDEMPOTENCY_CONFLICT) reset();
        },
    });
}
