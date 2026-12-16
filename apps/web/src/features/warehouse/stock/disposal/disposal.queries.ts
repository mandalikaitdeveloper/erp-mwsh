import { queryOptions } from "@tanstack/react-query";
import type { QueryItemStockDisposalDTO, QueryItemStockDisposalItemOptionDTO } from "@erp/shared/warehouse/stock/disposal/disposal.schema";
import * as service from "./disposal.service";
import type { ItemStockType } from "./disposal.service";
export const DISPOSAL_QUERY_ROOT = "warehouse.item-stock.disposal";
export const disposalQueries = {
 // The item type is in every key: an FG and an RM document never share a cache entry. The RM list keeps the FG mode, page size, and staleTime (L396).
 list: (scope: string, type: ItemStockType, query: QueryItemStockDisposalDTO) => queryOptions({ queryKey: [DISPOSAL_QUERY_ROOT, scope, type, "list", query], queryFn: () => service.list(type, query) }),
 itemOptions: (scope: string, type: ItemStockType, query: QueryItemStockDisposalItemOptionDTO) => queryOptions({ queryKey: [DISPOSAL_QUERY_ROOT, scope, type, "item-options", query], queryFn: () => service.itemOptions(type, query) }),
 detail: (scope: string, type: ItemStockType, slug: string) => queryOptions({ queryKey: [DISPOSAL_QUERY_ROOT, scope, type, "detail", slug], queryFn: () => service.detail(type, slug) }),
};
