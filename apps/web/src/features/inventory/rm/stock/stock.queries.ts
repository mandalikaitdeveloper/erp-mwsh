import { queryOptions } from "@tanstack/react-query";
import * as stockService from "./stock.service";
import type { QueryRMStockDTO, QueryRMStockSummaryDTO } from "@erp/shared/inventory/rm/stock/stock.schema";

export const INVENTORY_RM_STOCK_KEY = "inventory.rm.stock";
export const INVENTORY_RM_STOCK_SUMMARY_KEY = "inventory.rm.stock.summary";

export const stockQueries = {
    list: (params: QueryRMStockDTO) =>
        queryOptions({
            queryKey: [INVENTORY_RM_STOCK_KEY, params],
            queryFn: () => stockService.list(params),
        }),
    summary: (params: QueryRMStockSummaryDTO) =>
        queryOptions({
            queryKey: [INVENTORY_RM_STOCK_SUMMARY_KEY, params],
            queryFn: () => stockService.summary(params),
            staleTime: 30_000,
        }),
};
