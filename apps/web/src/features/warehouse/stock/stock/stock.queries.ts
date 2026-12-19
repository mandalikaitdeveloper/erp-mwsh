import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { forecastKeys } from "@/features/forecast/forecast.queries";
import { forecastOthersKeys } from "@/features/forecast/others/others.queries";
import { ITEM_STOCK_TAB_QUERY_ROOT } from "../tab/tab.queries";
import type { QueryItemStockDTO, QueryItemStockLocationsDTO, QueryItemStockSummaryDTO } from "@erp/shared/warehouse/stock/stock/stock.schema";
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
    // The purpose key keeps the position 3 "locations" (the stock read keys skip it) and sits apart from the default lookup.
    locations: (accountScope: string, type: ItemStockType, purpose?: QueryItemStockLocationsDTO["purpose"]) =>
        queryOptions({
            queryKey: purpose
                ? [ITEM_STOCK_QUERY_ROOT, accountScope, type, "locations", purpose]
                : [ITEM_STOCK_QUERY_ROOT, accountScope, type, "locations"],
            queryFn: () => (purpose ? stockService.locations(type, purpose) : stockService.locations(type)),
        }),
};

// A QC decision posts item stock, so the stock screens, the Detail Gudang tab, and the forecast views reload (FD05).
export const invalidateItemStockCaches = async (queryClient: QueryClient): Promise<void> => {
    await Promise.all([
        queryClient.invalidateQueries({ queryKey: [ITEM_STOCK_QUERY_ROOT], type: "all" }),
        queryClient.invalidateQueries({ queryKey: [ITEM_STOCK_TAB_QUERY_ROOT], type: "all" }),
        queryClient.invalidateQueries({ queryKey: forecastKeys.all, type: "all" }),
        queryClient.invalidateQueries({ queryKey: forecastOthersKeys.all, type: "all" }),
    ]);
};
