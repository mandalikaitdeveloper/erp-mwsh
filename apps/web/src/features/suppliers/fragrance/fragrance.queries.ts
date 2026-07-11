import { queryOptions } from "@tanstack/react-query";
import * as fragranceService from "./fragrance.service";
import type { QueryFragranceDTO } from "./fragrance.schema";

// Distinct query-key namespace from the supplier master ("suppliers") so the two
// lists never share cache entries or cross-invalidate.
export const fragranceQueries = {
    list: (params: QueryFragranceDTO) =>
        queryOptions({
            queryKey: ["fragrance-suppliers", params],
            queryFn: () => fragranceService.list(params),
        }),
    detail: (slug: string) =>
        queryOptions({
            queryKey: ["fragrance-suppliers", slug],
            queryFn: () => fragranceService.detail(slug),
        }),
};
