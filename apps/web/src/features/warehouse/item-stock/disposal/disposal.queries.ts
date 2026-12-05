import { queryOptions } from "@tanstack/react-query";
import type { QueryItemStockDisposalDTO, QueryItemStockDisposalItemOptionDTO } from "@erp/shared/warehouse/item-stock/disposal/disposal.schema";
import * as service from "./disposal.service";
export const DISPOSAL_QUERY_ROOT = "warehouse.item-stock.disposal";
export const disposalQueries = {
 list: (scope: string, query: QueryItemStockDisposalDTO) => queryOptions({ queryKey: [DISPOSAL_QUERY_ROOT, scope, "list", query], queryFn: () => service.list(query) }),
 itemOptions: (scope: string, query: QueryItemStockDisposalItemOptionDTO) => queryOptions({ queryKey: [DISPOSAL_QUERY_ROOT, scope, "item-options", query], queryFn: () => service.itemOptions(query) }),
 detail: (scope: string, slug: string) => queryOptions({ queryKey: [DISPOSAL_QUERY_ROOT, scope, "detail", slug], queryFn: () => service.detail(slug) }),
};
