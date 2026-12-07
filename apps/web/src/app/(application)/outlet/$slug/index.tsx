import { useCallback } from "react";
import { createFileRoute, Link, type SearchSchemaInput } from "@tanstack/react-router";
import { AlertTriangle } from "lucide-react";
import { parseListSearch } from "@/lib/list-search";
import { startQuery } from "@/lib/loader-prefetch";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ApiClientError } from "@/lib/api";
import { QueryOutletStockDetailSchema, type QueryOutletStockDetailDTO } from "@erp/shared/outlet/stock/stock.schema";
import { requirePermission } from "@/features/auth/require-permission";
import { currentUserAtom, isSuperAdminAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@/shared/permissions";
import { outletQueries } from "@/features/outlet/outlet.queries";
import { outletStockQueries } from "@/features/outlet/stock/stock.queries";
import { shouldFetchOutletStock } from "@/features/outlet/stock/stock-access";
import { OutletDetail } from "@/features/outlet/components/detail";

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
        const info = canInfo ? await context.queryClient.ensureQueryData(outletQueries.detail(params.slug)) : undefined;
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

function OutletDetailPending() {
    return (
        <div className="flex flex-col gap-5">
            <div className="h-4 w-32 bg-muted rounded animate-pulse" />
            <Card className="rounded-md border-border shadow-none">
                <CardContent className="p-6">
                    <div className="h-6 w-1/3 bg-muted rounded animate-pulse" />
                </CardContent>
            </Card>
        </div>
    );
}

function OutletDetailError({ error }: { error: unknown }) {
    const notFound = error instanceof ApiClientError && error.status === 404;
    return (
        <div className="flex flex-col items-center justify-center gap-3 py-24">
            <AlertTriangle className="h-8 w-8 text-muted-foreground" />
            <p className="text-sm font-bold text-foreground">
                {notFound ? "Outlet tidak ditemukan" : "Gagal memuat data outlet"}
            </p>
            <Button asChild variant="outline" size="sm">
                <Link to="/outlet">Kembali ke Daftar</Link>
            </Button>
        </div>
    );
}
