import { useQuery } from "@tanstack/react-query";
import type { QueryRecommendationPurchaseEstimateDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { purchaseEstimateQueries } from "./purchase-estimate.queries";

/** READ: the purchase estimate of one unit and one month. */
export function usePurchaseEstimate(query: QueryRecommendationPurchaseEstimateDTO) {
    return useQuery(purchaseEstimateQueries.detail(query));
}
