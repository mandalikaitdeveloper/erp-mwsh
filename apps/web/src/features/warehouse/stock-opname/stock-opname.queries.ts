import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import type {
    QueryStockOpnameDTO,
    QueryStockOpnameItemDTO,
    QueryStockOpnamePjOptionDTO,
} from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import * as stockOpnameService from "./stock-opname.service";

export const STOCK_OPNAME_KEY = "warehouse.stock-opname";

export const STOCK_OPNAME_LIST_TAKE = 25;
export const STOCK_OPNAME_ITEMS_TAKE = 100;
export const STOCK_OPNAME_ITEMS_MAX_PAGES = 10;

export const stockOpnameQueries = {
    list: (params: Partial<QueryStockOpnameDTO> = {}) =>
        queryOptions({
            queryKey: [STOCK_OPNAME_KEY, "list", params],
            queryFn: () => stockOpnameService.list(params),
            staleTime: 30_000,
        }),
    detail: (slug: string) =>
        queryOptions({
            queryKey: [STOCK_OPNAME_KEY, "detail", slug],
            queryFn: () => stockOpnameService.detail(slug),
            staleTime: 30_000,
        }),
    items: (
        slug: string,
        params: Omit<Partial<QueryStockOpnameItemDTO>, "page" | "take"> = {},
        options?: { staleTime?: number },
    ) =>
        infiniteQueryOptions({
            queryKey: [STOCK_OPNAME_KEY, "items", slug, params],
            initialPageParam: 1,
            queryFn: ({ pageParam }) =>
                stockOpnameService.items(slug, { ...params, page: pageParam, take: STOCK_OPNAME_ITEMS_TAKE }),
            getNextPageParam: (lastPage) =>
                lastPage.page * lastPage.take < lastPage.total ? lastPage.page + 1 : undefined,
            maxPages: STOCK_OPNAME_ITEMS_MAX_PAGES,
            staleTime: options?.staleTime ?? 30_000,
        }),
    pjOptions: (params: QueryStockOpnamePjOptionDTO) =>
        queryOptions({
            queryKey: [STOCK_OPNAME_KEY, "pj-options", params],
            queryFn: () => stockOpnameService.pjOptions(params),
            staleTime: 30_000,
        }),
};
