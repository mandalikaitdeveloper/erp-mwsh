import { queryOptions } from "@tanstack/react-query";
import type { QueryItemStockConditionDTO } from "@erp/shared/warehouse/item-stock/condition/condition.schema";
import * as service from "./condition.service";
export const CONDITION_QUERY_ROOT = "warehouse.item-stock.condition";
export const conditionQueries = {
 list: (scope: string, query: QueryItemStockConditionDTO) => queryOptions({ queryKey: [CONDITION_QUERY_ROOT, scope, "list", query], queryFn: () => service.list(query) }),
 detail: (scope: string, slug: string) => queryOptions({ queryKey: [CONDITION_QUERY_ROOT, scope, "detail", slug], queryFn: () => service.detail(slug) }),
};
