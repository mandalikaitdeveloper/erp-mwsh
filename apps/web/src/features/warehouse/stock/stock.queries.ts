import { queryOptions } from "@tanstack/react-query";
import type { QueryWarehouseStockDTO } from "@erp/shared/warehouse/stock/stock.schema";
import * as stockService from "./stock.service";

export const WAREHOUSE_STOCK_QUERY_ROOT = "warehouse-stock";

export const warehouseStockQueries = {
    list: (accountScope: string, slug: string, query: QueryWarehouseStockDTO) =>
        queryOptions({
            queryKey: [WAREHOUSE_STOCK_QUERY_ROOT, accountScope, slug, query],
            queryFn: () => stockService.list(slug, query),
            staleTime: 30_000,
        }),
};
