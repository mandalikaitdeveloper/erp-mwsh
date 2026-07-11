import { queryOptions } from "@tanstack/react-query";
import * as stockService from "./stock.service";
import type { QueryFGStockDTO } from "./stock.schema";

export const fgStockQueries = {
    list: (params: QueryFGStockDTO) =>
        queryOptions({ queryKey: ["monitoring.fg.stock", params], queryFn: () => stockService.list(params) }),
    summary: () =>
        queryOptions({ queryKey: ["monitoring.fg.stock.summary"], queryFn: () => stockService.summary() }),
};
