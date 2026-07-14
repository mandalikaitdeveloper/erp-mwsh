import { queryOptions } from "@tanstack/react-query";
import * as stockService from "./stock.service";
import type { QueryRMStockDTO } from "./stock.schema";

export const rmStockQueries = {
    list: (params: QueryRMStockDTO) =>
        queryOptions({ queryKey: ["monitoring.rm.stock", params], queryFn: () => stockService.list(params) }),
    summary: () =>
        queryOptions({ queryKey: ["monitoring.rm.stock.summary"], queryFn: () => stockService.summary() }),
};
