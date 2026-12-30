import { queryOptions } from "@tanstack/react-query";
import type { QueryRecommendationPurchaseEstimateDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { recommendationKeys } from "../recommendation.queries";
import * as purchaseEstimateService from "./purchase-estimate.service";

/**
 * The key nests under the Recommendation root, so `invalidateRecommendationReads` refreshes the estimate after an approval,
 * a Revise, or a Work Order write. The four unit params split the key.
 */
export const purchaseEstimateKeys = {
    detail: (query: QueryRecommendationPurchaseEstimateDTO) => [...recommendationKeys.all, "purchase-estimate", query] as const,
};

export const purchaseEstimateQueries = {
    // No paging: the table shows every row of the unit (ui.md → List loading mode). Fresh for 30 s.
    detail: (query: QueryRecommendationPurchaseEstimateDTO) =>
        queryOptions({ queryKey: purchaseEstimateKeys.detail(query), queryFn: () => purchaseEstimateService.read(query), staleTime: 30_000 }),
};
