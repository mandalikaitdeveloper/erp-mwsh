import { queryOptions } from "@tanstack/react-query";
import * as stockService from "./stock.service";
import type { QueryFGStockDTO, QueryFGStockSummaryDTO } from "@erp/shared/inventory/fg/stock/stock.schema";

export const INVENTORY_FG_STOCK_KEY = "inventory.fg.stock";
export const INVENTORY_FG_STOCK_SUMMARY_KEY = "inventory.fg.stock.summary";

export const stockQueries = {
    list: (params: QueryFGStockDTO) =>
        queryOptions({
            queryKey: [INVENTORY_FG_STOCK_KEY, params],
            queryFn: () => stockService.list(params),
        }),
    summary: (params: QueryFGStockSummaryDTO) =>
        queryOptions({
            queryKey: [INVENTORY_FG_STOCK_SUMMARY_KEY, params],
            queryFn: () => stockService.summary(params),
            staleTime: 30_000,
        }),
};
