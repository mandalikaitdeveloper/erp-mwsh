import { useCallback, useMemo } from "react";
import { createFileRoute, Link, type SearchSchemaInput } from "@tanstack/react-router";
import { QueryWarehouseStockSchema, type QueryWarehouseStockDTO } from "@erp/shared/warehouse/stock/stock.schema";
import { AlertTriangle } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ApiClientError } from "@/lib/api";
import { warehouseQueries } from "@/features/warehouse/warehouse.queries";
import { WarehouseDetail } from "@/features/warehouse/components/detail";
import { WarehouseDetailTabSchema, type WarehouseDetailTab } from "@/features/warehouse/warehouse-detail-tabs";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { buildWarehouseReadKey } from "@erp/shared/rbac/scoped-keys";

export const Route = createFileRoute("/(application)/warehouse/$slug/")({
    // `tab` is page state; the Stok section owns the other keys (FD04).
    validateSearch: (search: Record<string, unknown> & SearchSchemaInput) => ({
        ...QueryWarehouseStockSchema.parse(search),
        tab: WarehouseDetailTabSchema.parse(search.tab),
    }),
    loader: ({ context, params }) =>
        context.queryClient.ensureQueryData(warehouseQueries.detail(params.slug)),
    beforeLoad: ({ context, params }) =>
        requirePermission(context.store, PERMISSIONS.warehouse.read, {
            orScopedKey: () => buildWarehouseReadKey(params.slug),
        }),
    component: WarehouseDetailPage,
    pendingComponent: WarehouseDetailPending,
    errorComponent: WarehouseDetailError,
});

function WarehouseDetailPage() {
    const { slug } = Route.useParams();
    const search = Route.useSearch();
    const tab = search.tab;
    // Keep one stable stock query object per URL change; a fresh object each render would churn the hooks.
    const query = useMemo<QueryWarehouseStockDTO>(() => {
        const { tab: _tab, ...stock } = search;
        return stock;
    }, [search]);
    const go = Route.useNavigate();
    // The Stok section never sees `tab`, so it never reaches the stock API request.
    const navigate = useCallback(
        (search: QueryWarehouseStockDTO, replace = false) => {
            void go({ search: { ...search, tab }, replace });
        },
        [go, tab],
    );
    const onTabChange = useCallback(
        (next: WarehouseDetailTab) => {
            void go({ search: (prev) => ({ ...prev, tab: next }), replace: true });
        },
        [go],
    );
    return <WarehouseDetail slug={slug} query={query} navigate={navigate} tab={tab} onTabChange={onTabChange} />;
}

function WarehouseDetailPending() {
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

function WarehouseDetailError({ error }: { error: unknown }) {
    const notFound = error instanceof ApiClientError && error.status === 404;
    return (
        <div className="flex flex-col items-center justify-center gap-3 py-24">
            <AlertTriangle className="h-8 w-8 text-muted-foreground" />
            <p className="text-sm font-bold text-foreground">
                {notFound ? "Gudang tidak ditemukan" : "Gagal memuat data gudang"}
            </p>
            <Button asChild variant="outline" size="sm">
                <Link to="/warehouse">Kembali ke Daftar</Link>
            </Button>
        </div>
    );
}
