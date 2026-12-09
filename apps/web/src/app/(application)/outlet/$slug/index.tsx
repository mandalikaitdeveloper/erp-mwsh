import { useCallback } from "react";
import { createFileRoute, type SearchSchemaInput } from "@tanstack/react-router";
import { parseListSearch } from "@/lib/list-search";
import { startQuery } from "@/lib/loader-prefetch";
import { QueryOutletStockDetailSchema, type QueryOutletStockDetailDTO } from "@erp/shared/outlet/stock/stock.schema";
import { requirePermission } from "@/features/auth/require-permission";
import { currentUserAtom, isSuperAdminAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@/shared/permissions";
import { outletQueries } from "@/features/outlet/outlet.queries";
import { outletStockQueries } from "@/features/outlet/stock/stock.queries";
import { shouldFetchOutletStock } from "@/features/outlet/stock/stock-access";
import { OutletDetail } from "@/features/outlet/components/detail";
import { OutletDetailError, OutletDetailPending } from "@/features/outlet/components/outlet-detail-states";

export const Route = createFileRoute("/(application)/outlet/$slug/")({
    validateSearch: (search: Record<string, unknown> & SearchSchemaInput) => parseListSearch(QueryOutletStockDetailSchema, search),
    beforeLoad: ({ context }) =>
        requirePermission(context.store, [PERMISSIONS.outlet.read, PERMISSIONS.outlet.stockRead]),
    loaderDeps: ({ search }) => ({ search }),
    loader: async ({ context, params, deps }) => {
        const user = context.store.get(currentUserAtom);
        if (!user) return;
        const superAdmin = context.store.get(isSuperAdminAtom);
        const perms = user.permissions ?? [];
        const canInfo = superAdmin || perms.includes(PERMISSIONS.outlet.read);
        const canStock = superAdmin || perms.includes(PERMISSIONS.outlet.stockRead);
        const info = canInfo ? await context.queryClient.query({ ...outletQueries.detail(params.slug), staleTime: "static" }) : undefined;
        if (shouldFetchOutletStock({ canInfo, canStock, deletedAt: info?.deleted_at })) {
            startQuery(context.queryClient, outletStockQueries.detail(user.id, params.slug, deps.search));
        }
    },
    component: OutletDetailPage,
    pendingComponent: OutletDetailPending,
    errorComponent: OutletDetailError,
});

function OutletDetailPage() {
    const { slug } = Route.useParams();
    const query = Route.useSearch();
    const go = Route.useNavigate();
    const navigate = useCallback((search: QueryOutletStockDetailDTO, replace = false) => { void go({ search, replace }); }, [go]);
    return <OutletDetail slug={slug} query={query} navigate={navigate} />;
}
