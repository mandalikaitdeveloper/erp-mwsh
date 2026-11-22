import { queryOptions } from "@tanstack/react-query";
import type { QueryStockTransferDTO, QueryStockTransferItemOptionDTO, QueryStockTransferPrintDTO, QueryStockTransferWarehouseOptionDTO } from "@erp/shared/warehouse/transfer/transfer.schema";
import * as transferService from "./transfer.service";

export const warehouseTransferKeys = {
  all: ["warehouse.transfer"] as const,
  lists: () => [...warehouseTransferKeys.all, "list"] as const,
  list: (query: Partial<QueryStockTransferDTO>) => [...warehouseTransferKeys.lists(), query] as const,
  details: () => [...warehouseTransferKeys.all, "detail"] as const,
  detail: (slug: string) => [...warehouseTransferKeys.details(), slug] as const,
  print: (slug: string, query: QueryStockTransferPrintDTO) => [...warehouseTransferKeys.detail(slug), "print", query] as const,
  warehouses: (query: QueryStockTransferWarehouseOptionDTO) => [...warehouseTransferKeys.all, "warehouse-options", query] as const,
  itemOptions: (query: QueryStockTransferItemOptionDTO) => [...warehouseTransferKeys.all, "item-options", query] as const,
};

export const transferQueries = {
  list: (query: Partial<QueryStockTransferDTO>) => queryOptions({
    queryKey: warehouseTransferKeys.list(query), queryFn: () => transferService.list(query), staleTime: 30_000,
  }),
  detail: (slug: string) => queryOptions({
    queryKey: warehouseTransferKeys.detail(slug), queryFn: () => transferService.detail(slug),
  }),
  print: (slug: string, query: QueryStockTransferPrintDTO) => queryOptions({
    queryKey: warehouseTransferKeys.print(slug, query),
    queryFn: () => transferService.printData(slug, query),
  }),
  warehouses: (query: QueryStockTransferWarehouseOptionDTO) => queryOptions({
    queryKey: warehouseTransferKeys.warehouses(query), queryFn: () => transferService.warehouseOptions(query),
  }),
  itemOptions: (query: QueryStockTransferItemOptionDTO) => queryOptions({
    queryKey: warehouseTransferKeys.itemOptions(query), queryFn: () => transferService.itemOptions(query),
  }),
};
