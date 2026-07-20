import { queryOptions } from "@tanstack/react-query";
import * as stockService from "./stock.service";
import type { QueryRMStockDTO, QueryRMStockSummaryDTO } from "@erp/shared/inventory/rm/stock/stock.schema";

export const stockQueries = {
    list: (params: QueryRMStockDTO) =>
        queryOptions({
            queryKey: ["inventory.rm.stock", params],
            queryFn: () => stockService.list(params),
        }),
    summary: (params: QueryRMStockSummaryDTO) =>
        queryOptions({
            queryKey: ["inventory.rm.stock.summary", params],
            queryFn: () => stockService.summary(params),
            staleTime: 30_000,
        }),
};
