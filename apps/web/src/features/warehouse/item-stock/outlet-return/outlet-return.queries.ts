import { queryOptions } from "@tanstack/react-query";
import type { QueryItemStockOutletReturnDTO } from "@erp/shared/warehouse/item-stock/outlet-return/outlet-return.schema";
import * as service from "./outlet-return.service";
export const OUTLET_RETURN_QUERY_ROOT = "warehouse.item-stock.outlet-return";
export const outletReturnQueries = {
 list: (scope: string, query: QueryItemStockOutletReturnDTO) => queryOptions({ queryKey: [OUTLET_RETURN_QUERY_ROOT, scope, "list", query], queryFn: () => service.list(query) }),
 detail: (scope: string, slug: string) => queryOptions({ queryKey: [OUTLET_RETURN_QUERY_ROOT, scope, "detail", slug], queryFn: () => service.detail(slug) }),
 outletOptions: (scope: string, locationSlug: string) => queryOptions({ queryKey: [OUTLET_RETURN_QUERY_ROOT, scope, "outlet-options", locationSlug], queryFn: () => service.outletOptions(locationSlug) }),
};
