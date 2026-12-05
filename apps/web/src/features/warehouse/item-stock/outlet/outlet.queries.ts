import { queryOptions } from "@tanstack/react-query";
import type { QueryItemStockOutletCardDTO, QueryItemStockOutletDTO, QueryItemStockOutletOptionDTO } from "@erp/shared/warehouse/item-stock/outlet/outlet.schema";
import * as service from "./outlet.service";

// One root for the outlet item stock reads. A write invalidates it with type "all" (FD05). The Warehouse root is a different array element.
export const OUTLET_ITEM_STOCK_QUERY_ROOT = "warehouse.item-stock.outlet";

// No staleTime, as the S7e item stock lists: the global default applies. The account scope keeps one user's cache apart from another's.
export const outletItemStockQueries = {
    list: (scope: string, query: QueryItemStockOutletDTO) => queryOptions({ queryKey: [OUTLET_ITEM_STOCK_QUERY_ROOT, scope, "list", query], queryFn: () => service.list(query) }),
    options: (scope: string, query: QueryItemStockOutletOptionDTO) => queryOptions({ queryKey: [OUTLET_ITEM_STOCK_QUERY_ROOT, scope, "options", query], queryFn: () => service.options(query) }),
    card: (scope: string, itemId: string, query: QueryItemStockOutletCardDTO) => queryOptions({ queryKey: [OUTLET_ITEM_STOCK_QUERY_ROOT, scope, "card", itemId, query], queryFn: () => service.card(itemId, query) }),
    condition: (scope: string, slug: string) => queryOptions({ queryKey: [OUTLET_ITEM_STOCK_QUERY_ROOT, scope, "condition", slug], queryFn: () => service.conditionDetail(slug) }),
};
