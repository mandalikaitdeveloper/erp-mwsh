import { queryOptions, skipToken } from "@tanstack/react-query";
import { importStatusPollInterval } from "@/lib/import-status-poll";
import * as importService from "./import.service";
import type { ItemImportRoute } from "./import.service";

export const ITEM_IMPORT_KEY = "item.import";

export const itemImportQueries = {
  preview: (type: ItemImportRoute, importId: string) =>
    queryOptions({
      queryKey: [ITEM_IMPORT_KEY, type, "preview", importId],
      queryFn: importId ? () => importService.getPreview(type, importId) : skipToken,
      retry: false,
    }),
  status: (type: ItemImportRoute, importId: string) =>
    queryOptions({
      queryKey: [ITEM_IMPORT_KEY, type, "status", importId],
      queryFn: importId ? () => importService.getStatus(type, importId) : skipToken,
      retry: false,
      refetchInterval: (query) => importStatusPollInterval(query.state),
    }),
};
