import { queryOptions } from "@tanstack/react-query";
import * as stockService from "./stock.service";
import type { QueryRMStockDTO } from "@erp/shared/inventory/rm/stock/stock.schema";

export const stockQueries = {
    list: (params: QueryRMStockDTO) =>
        queryOptions({
            queryKey: ["inventory.rm.stock", params],
            queryFn: () => stockService.list(params),
        }),
    summary: () =>
        queryOptions({
            queryKey: ["inventory.rm.stock.summary"],
            queryFn: () => stockService.summary(),
            staleTime: 30_000,
        }),
};
