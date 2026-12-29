import {
    ResponseRecommendationPurchaseEstimateSchema,
    type QueryRecommendationPurchaseEstimateDTO,
    type ResponseRecommendationPurchaseEstimateDTO,
} from "@erp/shared/forecast/recommendation/recommendation.schema";
import { apiFetch } from "@/lib/api";

const BASE = "/forecast/recommendation";

/** The purchase estimate of one unit and one month: no page window (README C7). The parse turns the rate dates into `Date`. */
export const read = (query: QueryRecommendationPurchaseEstimateDTO): Promise<ResponseRecommendationPurchaseEstimateDTO> =>
    apiFetch<unknown>(`${BASE}/unit/purchase-estimate`, {
        searchParams: { kind: query.kind, key: query.key, month: query.month, year: query.year },
    }).then((response) => ResponseRecommendationPurchaseEstimateSchema.parse(response));
