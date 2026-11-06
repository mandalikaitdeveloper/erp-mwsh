import { queryOptions } from "@tanstack/react-query";
import * as projectionService from "./projection.service";
import type { QueryProdevProjectionDTO } from "@erp/shared/prodev/projection.schema";
import type { QueryProdevRecommendationDTO } from "@erp/shared/prodev/recommendation.schema";

export const PRODEV_KEY = "prodev";

// Paged lists use the 30 s stale time from the module docs (ui.md, list loading mode).
export const projectionQueries = {
    list: (params: QueryProdevProjectionDTO) =>
        queryOptions({
            queryKey: [PRODEV_KEY, "list", params] as const,
            queryFn: () => projectionService.list(params),
            staleTime: 30_000,
        }),
    detail: (id: string) =>
        queryOptions({
            queryKey: [PRODEV_KEY, "detail", id] as const,
            queryFn: () => projectionService.detail(id),
        }),
    sales: (id: string) =>
        queryOptions({
            queryKey: [PRODEV_KEY, "sales", id] as const,
            queryFn: () => projectionService.sales(id),
        }),
    bom: (id: string) =>
        queryOptions({
            queryKey: [PRODEV_KEY, "bom", id] as const,
            queryFn: () => projectionService.bom(id),
        }),
    forecast: (id: string) =>
        queryOptions({
            queryKey: [PRODEV_KEY, "forecast", id] as const,
            queryFn: () => projectionService.forecast(id),
        }),
    recommendation: (id: string, params: QueryProdevRecommendationDTO) =>
        queryOptions({
            queryKey: [PRODEV_KEY, "recommendation", id, params] as const,
            queryFn: () => projectionService.recommendation(id, params),
            staleTime: 30_000,
        }),
};
