import { queryOptions } from "@tanstack/react-query";
import type { QueryItemStockDTO, QueryItemStockSummaryDTO } from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import * as stockService from "./stock.service";
import type { ItemStockType } from "./stock.service";

// The root key of the item stock screens. Adjust invalidates it with type "all" (FD05).
export const ITEM_STOCK_QUERY_ROOT = "warehouse.item-stock";

// The account scope keeps one user's cache apart from another user's on the same browser.
export const itemStockQueries = {
    list: (accountScope: string, type: ItemStockType, query: QueryItemStockDTO) =>
        queryOptions({
            queryKey: [ITEM_STOCK_QUERY_ROOT, accountScope, type, "list", query],
            queryFn: () => stockService.list(type, query),
        }),
    summary: (accountScope: string, type: ItemStockType, query: QueryItemStockSummaryDTO) =>
        queryOptions({
            queryKey: [ITEM_STOCK_QUERY_ROOT, accountScope, type, "summary", query],
            queryFn: () => stockService.summary(type, query),
        }),
    locations: (accountScope: string, type: ItemStockType) =>
        queryOptions({
            queryKey: [ITEM_STOCK_QUERY_ROOT, accountScope, type, "locations"],
            queryFn: () => stockService.locations(type),
        }),
};
