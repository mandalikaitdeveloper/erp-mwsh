import { queryOptions } from "@tanstack/react-query";
import type { QueryOutletStockDTO, QueryOutletStockDetailDTO } from "@erp/shared/outlet/stock/stock.schema";
import * as stockService from "./stock.service";

export const OUTLET_STOCK_QUERY_ROOT = ["outlet-stock"] as const;

export const outletStockQueries = {
    list: (accountScope: string, query: QueryOutletStockDTO) =>
        queryOptions({
            queryKey: [...OUTLET_STOCK_QUERY_ROOT, accountScope, "list", query],
            queryFn: () => stockService.list(query),
        }),
    detail: (accountScope: string, slug: string, query: QueryOutletStockDetailDTO) =>
        queryOptions({
            queryKey: [...OUTLET_STOCK_QUERY_ROOT, accountScope, "detail", slug, query],
            queryFn: () => stockService.detail(slug, query),
            retry: false,
        }),
};
