import { queryOptions } from "@tanstack/react-query";
import * as stockService from "./stock.service";
import type { QueryFGStockDTO, QueryFGStockSummaryDTO } from "@erp/shared/inventory/fg/stock/stock.schema";

export const stockQueries = {
    list: (params: QueryFGStockDTO) =>
        queryOptions({
            queryKey: ["inventory.fg.stock", params],
            queryFn: () => stockService.list(params),
        }),
    summary: (params: QueryFGStockSummaryDTO) =>
        queryOptions({
            queryKey: ["inventory.fg.stock.summary", params],
            queryFn: () => stockService.summary(params),
            staleTime: 30_000,
        }),
};
