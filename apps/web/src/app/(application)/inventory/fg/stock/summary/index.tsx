import { createFileRoute } from "@tanstack/react-router";
import { parseListSearch } from "@/lib/list-search";
import { QueryFGStockSummarySchema } from "@erp/shared/inventory/fg/stock/stock.schema";
import { stockQueries } from "@/features/inventory/fg/stock/stock.queries";
import { FGStockSummaryPage } from "@/features/inventory/fg/stock/components/stock-summary";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { startQuery } from "@/lib/loader-prefetch";

export const Route = createFileRoute("/(application)/inventory/fg/stock/summary/")({
    validateSearch: (search) => parseListSearch(QueryFGStockSummarySchema, search),
    beforeLoad: ({ context }) =>
        requirePermission(context.store, PERMISSIONS.inventory.fgStockRead),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => {
        startQuery(context.queryClient, stockQueries.summary(deps.search));
    },
    component: FGStockSummaryPage,
});
