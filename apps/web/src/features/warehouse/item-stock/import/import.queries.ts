import { queryOptions, skipToken } from "@tanstack/react-query";
import { ApiClientError } from "@/lib/api";
import * as service from "./import.service";

type ItemStockType = "fg" | "rm";

export const ITEM_STOCK_IMPORT_KEY = "warehouse.item-stock.import";

const POLL_INTERVAL_MS = 1000;
// The poll stops on an answer that retrying cannot change: no session, no right, no job, or the rate limit (FS08).
const POLL_STOP_STATUSES = [401, 403, 404, 429];

// Preview and status are owner scoped on the server. The account scope keeps one user's cache apart from another's.
export const itemStockImportQueries = {
  // The preview of one import id never changes, so a seeded or loaded preview is never read again.
  preview: (accountScope: string, type: ItemStockType, id: string) =>
    queryOptions({
      queryKey: [ITEM_STOCK_IMPORT_KEY, accountScope, type, "preview", id],
      queryFn: accountScope && id ? () => service.getPreview(type, id) : skipToken,
      staleTime: Infinity,
      retry: false,
    }),
  status: (accountScope: string, type: ItemStockType, id: string) =>
    queryOptions({
      queryKey: [ITEM_STOCK_IMPORT_KEY, accountScope, type, "status", id],
      queryFn: accountScope && id ? () => service.getStatus(type, id) : skipToken,
      retry: false,
      refetchInterval: (query) => {
        const state = query.state.data?.state;
        if (state === "DONE" || state === "FAILED") return false;
        const error = query.state.error;
        if (error instanceof ApiClientError && POLL_STOP_STATUSES.includes(error.status)) return false;
        return POLL_INTERVAL_MS;
      },
    }),
};
