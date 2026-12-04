import { useCallback, useMemo } from "react";
import { createFileRoute, Link, type SearchSchemaInput } from "@tanstack/react-router";
import { z } from "zod";
import { zQueryNumber } from "@erp/shared/lib/boundary";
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

// F2: the history page of the tab Stock Opname. A value that is not a positive integer falls back to page 1.
const OpnamePageSchema = zQueryNumber.pipe(z.number().int().min(1)).catch(1);

// An invalid stock key falls back to its default, like opname_page (#694).
function parseStockSearch(search: Record<string, unknown>): QueryWarehouseStockDTO {
    const result = QueryWarehouseStockSchema.safeParse(search);
    if (result.success) return result.data;
    const invalidKeys = new Set<PropertyKey>(result.error.issues.map((issue) => issue.path[0]));
    const kept = Object.fromEntries(Object.entries(search).filter(([key]) => !invalidKeys.has(key)));
    const retry = QueryWarehouseStockSchema.safeParse(kept);
    return retry.success ? retry.data : QueryWarehouseStockSchema.parse({});
}

export const Route = createFileRoute("/(application)/warehouse/$slug/")({
    // `tab` and `opname_page` are page state; the Stok section owns the other keys (FD04).
    validateSearch: (search: Record<string, unknown> & SearchSchemaInput) => ({
        ...parseStockSearch(search),
        tab: WarehouseDetailTabSchema.parse(search.tab),
        opname_page: OpnamePageSchema.parse(search.opname_page),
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
    const opnamePage = search.opname_page;
    // Keep one stable stock query object per URL change; a fresh object each render would churn the hooks.
    const query = useMemo<QueryWarehouseStockDTO>(() => {
        const { tab: _tab, opname_page: _opnamePage, ...stock } = search;
        return stock;
    }, [search]);
    const go = Route.useNavigate();
    // The Stok section never sees `tab` or `opname_page`, so they never reach the stock API request.
    // A stock change keeps the opname page in the URL.
    const navigate = useCallback(
        (search: QueryWarehouseStockDTO, replace = false) => {
            void go({ search: { ...search, tab, opname_page: opnamePage }, replace });
        },
        [go, tab, opnamePage],
    );
    const onTabChange = useCallback(
        (next: WarehouseDetailTab) => {
            void go({ search: (prev) => ({ ...prev, tab: next }), replace: true });
        },
        [go],
    );
    // A page change pushes a history entry, so Back returns to the previous page (FD04).
    const onOpnamePageChange = useCallback(
        (next: number) => {
            void go({ search: (prev) => ({ ...prev, opname_page: next }) });
        },
        [go],
    );
    return (
        <WarehouseDetail
            slug={slug}
            query={query}
            navigate={navigate}
            tab={tab}
            onTabChange={onTabChange}
            opnamePage={opnamePage}
            onOpnamePageChange={onOpnamePageChange}
        />
    );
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
