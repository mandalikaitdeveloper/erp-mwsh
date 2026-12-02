import { queryOptions } from "@tanstack/react-query";
import type { QueryItemStockRejectDTO } from "@erp/shared/warehouse/item-stock/reject/reject.schema";
import * as service from "./reject.service";
export const REJECT_QUERY_ROOT = "warehouse.item-stock.reject";
export const rejectQueries = {
 list: (scope: string, query: QueryItemStockRejectDTO) => queryOptions({ queryKey: [REJECT_QUERY_ROOT, scope, "list", query], queryFn: () => service.list(query) }),
 detail: (scope: string, slug: string) => queryOptions({ queryKey: [REJECT_QUERY_ROOT, scope, "detail", slug], queryFn: () => service.detail(slug) }),
};
