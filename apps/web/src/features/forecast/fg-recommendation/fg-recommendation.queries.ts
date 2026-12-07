import { queryOptions } from "@tanstack/react-query";
import type { QueryFgRecommendationDTO } from "@erp/shared/forecast/fg-recommendation/fg-recommendation.schema";
import * as service from "./fg-recommendation.service";

export const FG_RECOMMENDATION_KEY = "forecast.fg-recommendation";
export const fgRecommendationQueries = {
  list: (query: QueryFgRecommendationDTO) => queryOptions({ queryKey: [FG_RECOMMENDATION_KEY, query], queryFn: () => service.list(query) }),
};
