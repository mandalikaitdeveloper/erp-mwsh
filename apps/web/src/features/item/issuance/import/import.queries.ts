import { queryOptions, skipToken } from "@tanstack/react-query";
import { importStatusPollInterval } from "@/lib/import-status-poll";
import type { ItemIssuanceType } from "../issuance.service";
import * as importService from "./import.service";

export const ITEM_ISSUANCE_IMPORT_KEY = "item.issuance.import";

export const itemIssuanceImportQueries = {
  preview: (type: ItemIssuanceType, importId: string) =>
    queryOptions({
      queryKey: [ITEM_ISSUANCE_IMPORT_KEY, type, "preview", importId],
      queryFn: importId ? () => importService.getPreview(type, importId) : skipToken,
      retry: false,
    }),
  status: (type: ItemIssuanceType, importId: string) =>
    queryOptions({
      queryKey: [ITEM_ISSUANCE_IMPORT_KEY, type, "status", importId],
      queryFn: importId ? () => importService.getStatus(type, importId) : skipToken,
      retry: false,
      refetchInterval: (query) => importStatusPollInterval(query.state),
    }),
};
