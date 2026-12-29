import { ResponseRecommendationPurchaseEstimateSchema, type ResponseRecommendationPurchaseEstimateDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";

export const ESTIMATE_QUERY = { kind: "RM_GROUP", key: "FFO", month: 3, year: 2027 } as const;

/** The estimate of one unit as the server sends it, after the shared schema parse. */
export const estimateResponse: ResponseRecommendationPurchaseEstimateDTO = ResponseRecommendationPurchaseEstimateSchema.parse({
    unit: ESTIMATE_QUERY,
    label: "FFO Maret 2027",
    unit_options: [{ unit: ESTIMATE_QUERY, label: "FFO", kind_group: "RM_GROUP" }],
    flow: "RECOMMENDATION",
    stage: "APPROVED",
    legacy_finished: null,
    rows_state: "AVAILABLE",
    maker: null,
    approver: null,
    maker_stale: false,
    rows: [],
    totals: { by_currency: [], idr_total: 0, missing_rate_currencies: [], rate_sources: [], row_count: 0, priced_count: 0, unpriced_count: 0 },
});
