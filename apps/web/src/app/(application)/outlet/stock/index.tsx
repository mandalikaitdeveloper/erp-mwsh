import { useCallback } from "react";
import { createFileRoute, type SearchSchemaInput } from "@tanstack/react-router";
import { QueryOutletStockSchema, type QueryOutletStockDTO } from "@erp/shared/outlet/stock/stock.schema";
import { parseListSearch } from "@/lib/list-search";
import { startQuery } from "@/lib/loader-prefetch";
import { requirePermission } from "@/features/auth/require-permission";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@/shared/permissions";
import { outletStockQueries } from "@/features/outlet/stock/stock.queries";
import { OutletStockSummary } from "@/features/outlet/stock/components/summary-table";

export const Route = createFileRoute("/(application)/outlet/stock/")({
    validateSearch: (search: Record<string, unknown> & SearchSchemaInput) => parseListSearch(QueryOutletStockSchema, search),
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.outlet.stockRead),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => {
        const user = context.store.get(currentUserAtom);
        if (!user) return;
        startQuery(context.queryClient, outletStockQueries.list(user.id, deps.search));
    },
    component: OutletStockPage,
});

function OutletStockPage() {
    const query = Route.useSearch();
    const go = Route.useNavigate();
    const navigate = useCallback((search: QueryOutletStockDTO, replace = false) => { void go({ search, replace }); }, [go]);
    return <OutletStockSummary query={query} navigate={navigate} />;
}
