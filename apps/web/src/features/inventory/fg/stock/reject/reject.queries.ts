import { queryOptions } from "@tanstack/react-query";
import type { QueryRejectFGDTO } from "@erp/shared/inventory/fg/stock/reject/reject.schema";
import * as rejectService from "./reject.service";

export const INVENTORY_FG_STOCK_REJECT_KEY = "inventory.fg.stock.reject";

export const rejectQueries = {
    list: (params: QueryRejectFGDTO) =>
        queryOptions({
            queryKey: [INVENTORY_FG_STOCK_REJECT_KEY, params],
            queryFn: () => rejectService.list(params),
        }),
    detail: (slug: string) =>
        queryOptions({
            queryKey: [INVENTORY_FG_STOCK_REJECT_KEY, slug],
            queryFn: () => rejectService.detail(slug),
        }),
};
