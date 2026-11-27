import { queryOptions, skipToken } from "@tanstack/react-query";
import { ApiClientError } from "@/lib/api";
import type { ItemImportStatusDTO } from "@erp/shared/item/import/import.schema";
import * as importService from "./import.service";
import type { ItemImportRoute } from "./import.service";

export const ITEM_IMPORT_KEY = "item.import";

const POLL_INTERVAL_MS = 1000;

// Polls while the job is queued or running. Stops at completed and failed (FD10 gate: skipToken, not enabled).
// Stops on 401, 403, and 429 (FS08). A 5xx keeps polling, because a transient error can recover.
export function statusPollInterval(state: { data?: ItemImportStatusDTO; error: unknown }): number | false {
  const jobState = state.data?.state;
  if (jobState === "completed" || jobState === "failed") return false;
  if (state.error instanceof ApiClientError && [401, 403, 429].includes(state.error.status)) return false;
  return POLL_INTERVAL_MS;
}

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
      refetchInterval: (query) => statusPollInterval(query.state),
    }),
};
