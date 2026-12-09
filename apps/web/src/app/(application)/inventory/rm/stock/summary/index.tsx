import { createFileRoute } from "@tanstack/react-router";
import { parseListSearch } from "@/lib/list-search";
import { QueryRMStockSummarySchema } from "@erp/shared/inventory/rm/stock/stock.schema";
import { stockQueries } from "@/features/inventory/rm/stock/stock.queries";
import { RMStockSummaryPage } from "@/features/inventory/rm/stock/components/stock-summary";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { startQuery } from "@/lib/loader-prefetch";

export const Route = createFileRoute("/(application)/inventory/rm/stock/summary/")({
    validateSearch: (search) => parseListSearch(QueryRMStockSummarySchema, search),
    beforeLoad: ({ context }) =>
        requirePermission(context.store, PERMISSIONS.inventory.rmStockRead),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => {
        startQuery(context.queryClient, stockQueries.summary(deps.search));
    },
    component: RMStockSummaryPage,
});
