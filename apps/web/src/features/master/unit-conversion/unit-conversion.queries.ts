import { infiniteQueryOptions, queryOptions, skipToken } from "@tanstack/react-query";
import { nextListPage } from "@erp/shared/lib/boundary";
import type { QueryUnitConversionDTO, QueryConvertUnitDTO } from "@erp/shared/master/unit-conversion/unit-conversion.schema";
import * as service from "./unit-conversion.service";

export const UNIT_CONVERSION_KEY = "master.unit-conversion";
export const UNIT_CONVERSION_PAGE_SIZE = 20;
export const unitConversionQueries = {
    infiniteList: (params: Omit<QueryUnitConversionDTO, "page" | "take">) => infiniteQueryOptions({
        queryKey: [UNIT_CONVERSION_KEY, "list", params],
        initialPageParam: 1,
        queryFn: ({ pageParam }) => service.list({ ...params, page: pageParam, take: UNIT_CONVERSION_PAGE_SIZE }),
        getNextPageParam: (lastPage) => nextListPage(lastPage),
        maxPages: 10,
        staleTime: 30_000,
    }),
    detail: (id: number | null) => queryOptions({
        queryKey: [UNIT_CONVERSION_KEY, "detail", id],
        queryFn: id === null ? skipToken : () => service.detail(id),
    }),
    convert: (id: number | null, params: QueryConvertUnitDTO | null) => queryOptions({
        queryKey: [UNIT_CONVERSION_KEY, "convert", id, params],
        queryFn: id === null || params === null ? skipToken : () => service.convert(id, params),
    }),
};
