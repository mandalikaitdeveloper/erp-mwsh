import { createFileRoute } from "@tanstack/react-router";
import { parseListSearch } from "@/lib/list-search";
import { stockQueries } from "@/features/inventory/fg/stock/stock.queries";
import { QueryFGStockSchema } from "@erp/shared/inventory/fg/stock/stock.schema";
import { FGStockList } from "@/features/inventory/fg/stock/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { startQuery } from "@/lib/loader-prefetch";

export const Route = createFileRoute("/(application)/inventory/fg/stock/")({
    validateSearch: (search) => parseListSearch(QueryFGStockSchema, search),
    loaderDeps: ({ search }) => ({ search }),
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.inventory.fgStockRead),
    loader: ({ context, deps }) => {
        startQuery(context.queryClient, stockQueries.list(deps.search));
    },
    component: () => <FGStockList />,
});
