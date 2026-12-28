import { nextListPage } from "@erp/shared/lib/boundary";
import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import type {
    QueryStockOpnameDTO,
    QueryStockOpnameCorrectionDTO,
    QueryStockOpnameItemOptionDTO,
    QueryStockOpnameItemDTO,
    QueryStockOpnamePicOptionDTO,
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
            getNextPageParam: (lastPage) => nextListPage(lastPage),
            maxPages: STOCK_OPNAME_ITEMS_MAX_PAGES,
            staleTime: options?.staleTime ?? 30_000,
        }),
    // Approve dialog list (BR32, N4): no maxPages, so every loaded page stays and the count matches the checkbox.
    extremeItems: (slug: string) =>
        infiniteQueryOptions({
            queryKey: [STOCK_OPNAME_KEY, "extreme-items", slug],
            initialPageParam: 1,
            queryFn: ({ pageParam }) =>
                stockOpnameService.items(slug, {
                    extreme_only: true,
                    sortBy: "abs_difference",
                    sortOrder: "desc",
                    page: pageParam,
                    take: STOCK_OPNAME_ITEMS_TAKE,
                }),
            getNextPageParam: (lastPage) => nextListPage(lastPage),
            staleTime: 0,
        }),
    corrections: (slug: string, params: Partial<QueryStockOpnameCorrectionDTO> = {}) => {
        const query = { page: 1, ...params, take: 25 };
        return queryOptions({ queryKey: [STOCK_OPNAME_KEY, "corrections", slug, query], queryFn: () => stockOpnameService.corrections(slug, query), staleTime: 30_000 });
    },
    itemOptions: (slug: string, params: Partial<QueryStockOpnameItemOptionDTO> = {}) =>
        queryOptions({ queryKey: [STOCK_OPNAME_KEY, "item-options", slug, params], queryFn: () => stockOpnameService.itemOptions(slug, params), staleTime: 10_000 }),
    picOptions: (params: QueryStockOpnamePicOptionDTO) =>
        queryOptions({
            queryKey: [STOCK_OPNAME_KEY, "pic-options", params],
            queryFn: () => stockOpnameService.picOptions(params),
            staleTime: 30_000,
        }),
};
