import { queryOptions } from "@tanstack/react-query";
import * as fragranceService from "./fragrance.service";
import type { QueryFragranceDTO } from "./fragrance.schema";

export const FRAGRANCE_SUPPLIER_KEY = "fragrance-suppliers";

// Distinct query-key namespace from the supplier master ("suppliers") so the two
// lists never share cache entries or cross-invalidate.
export const fragranceQueries = {
    list: (params: QueryFragranceDTO) =>
        queryOptions({
            queryKey: [FRAGRANCE_SUPPLIER_KEY, params],
            queryFn: () => fragranceService.list(params),
        }),
    detail: (slug: string) =>
        queryOptions({
            queryKey: [FRAGRANCE_SUPPLIER_KEY, slug],
            queryFn: () => fragranceService.detail(slug),
        }),
};
