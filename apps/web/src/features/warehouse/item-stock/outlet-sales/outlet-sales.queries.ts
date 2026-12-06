import { queryOptions, skipToken } from "@tanstack/react-query";
import type { QueryItemStockSalesImportDTO, QueryItemStockSalesImportLineDTO } from "@erp/shared/warehouse/item-stock/outlet-sales/outlet-sales.schema";
import { ApiClientError } from "@/lib/api";
import * as service from "./outlet-sales.service";

// One root for the document reads (list, import, lines). A write invalidates it with type "all" (FD05). The outlet item stock root is a different array element.
export const OUTLET_SALES_QUERY_ROOT = "warehouse.item-stock.outlet-sales";
// The wizard reads (preview, status) have their own root: a refresh of the documents must not refetch the status that ends the wizard.
export const OUTLET_SALES_RUN_QUERY_ROOT = "warehouse.item-stock.outlet-sales-run";

const POLL_INTERVAL_MS = 1000;
// The poll stops on an answer that retrying cannot change: no session, no right, no job, or the rate limit (FS08).
const POLL_STOP_STATUSES = [401, 403, 404, 429];

// The list, the import, and its lines set no staleTime, as the S7f Daftar: the global default applies (ui.md S7g, paged list, L396).
// The account scope keeps one user's cache apart from another's: the preview and the status are owner scoped on the server.
export const outletSalesQueries = {
    list: (scope: string, query: QueryItemStockSalesImportDTO) =>
        queryOptions({ queryKey: [OUTLET_SALES_QUERY_ROOT, scope, "list", query], queryFn: () => service.list(query) }),
    detail: (scope: string, slug: string) =>
        queryOptions({ queryKey: [OUTLET_SALES_QUERY_ROOT, scope, "detail", slug], queryFn: () => service.detail(slug) }),
    lines: (scope: string, slug: string, query: QueryItemStockSalesImportLineDTO) =>
        queryOptions({ queryKey: [OUTLET_SALES_QUERY_ROOT, scope, "lines", slug, query], queryFn: () => service.lines(slug, query) }),
    // The preview of one import id never changes, so a seeded or loaded preview is never read again.
    preview: (scope: string, importId: string) =>
        queryOptions({
            queryKey: [OUTLET_SALES_RUN_QUERY_ROOT, scope, "preview", importId],
            queryFn: scope && importId ? () => service.getPreview(importId) : skipToken,
            staleTime: Infinity,
            retry: false,
        }),
    status: (scope: string, importId: string) =>
        queryOptions({
            queryKey: [OUTLET_SALES_RUN_QUERY_ROOT, scope, "status", importId],
            queryFn: scope && importId ? () => service.getStatus(importId) : skipToken,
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
