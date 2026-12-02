import { queryOptions, skipToken } from "@tanstack/react-query";
import { ApiClientError } from "@/lib/api";
import * as service from "./import.service";

type ItemStockType = "fg" | "rm";
export const ITEM_STOCK_IMPORT_KEY = "warehouse.item-stock.import";
export const itemStockImportQueries = {
  preview: (type: ItemStockType, id: string) => queryOptions({ queryKey: [ITEM_STOCK_IMPORT_KEY, type, "preview", id], queryFn: id ? () => service.getPreview(type, id) : skipToken, retry: false }),
  status: (type: ItemStockType, id: string) => queryOptions({ queryKey: [ITEM_STOCK_IMPORT_KEY, type, "status", id], queryFn: id ? () => service.getStatus(type, id) : skipToken, retry: false, refetchInterval: (query) => {
    if (query.state.data?.state === "DONE" || query.state.data?.state === "FAILED") return false;
    if (query.state.error instanceof ApiClientError && [401, 403, 404, 429].includes(query.state.error.status)) return false;
    return 1000;
  } }),
};
