import { queryOptions } from "@tanstack/react-query";
import type { QueryItemStockTabDTO } from "@erp/shared/warehouse/item-stock/tab/tab.schema";
import * as tabService from "./tab.service";

// The root key of the Detail Gudang tab. Adjust invalidates it too, because the tab shows the same balances.
export const ITEM_STOCK_TAB_QUERY_ROOT = "warehouse.item-stock.tab";

export const warehouseItemStockTabQueries = {
    list: (accountScope: string, slug: string, query: QueryItemStockTabDTO) =>
        queryOptions({
            queryKey: [ITEM_STOCK_TAB_QUERY_ROOT, accountScope, slug, query],
            queryFn: () => tabService.list(slug, query),
        }),
};
