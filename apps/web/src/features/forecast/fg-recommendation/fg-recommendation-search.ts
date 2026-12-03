import { QueryFgRecommendationSchema, type QueryFgRecommendationDTO } from "@erp/shared/forecast/fg-recommendation/fg-recommendation.schema";

export type FgRecommendationSearch = QueryFgRecommendationDTO;
export function parseFgRecommendationSearch(search: Record<string, unknown>, now = new Date()): FgRecommendationSearch {
  return QueryFgRecommendationSchema.parse({ start_month: now.getUTCMonth() + 1, start_year: now.getUTCFullYear(), ...search });
}
