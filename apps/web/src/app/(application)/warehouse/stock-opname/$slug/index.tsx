import { createFileRoute, Link, type SearchSchemaInput } from "@tanstack/react-router";
import { parseListSearch } from "@/lib/list-search";
import { AlertTriangle } from "lucide-react";
import { QueryStockOpnameItemSchema } from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiClientError } from "@/lib/api";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { stockOpnameQueries } from "@/features/warehouse/stock-opname/stock-opname.queries";
import { StockOpnameDetail } from "@/features/warehouse/stock-opname/components/detail";

export const Route = createFileRoute("/(application)/warehouse/stock-opname/$slug/")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.warehouse.opnameRead),
    validateSearch: (search: Record<string, unknown> & SearchSchemaInput) =>
        parseListSearch(QueryStockOpnameItemSchema, search),
    loader: ({ context, params }) =>
        context.queryClient.query({
            ...stockOpnameQueries.detail(params.slug),
            staleTime: "static",
        }),
    pendingComponent: StockOpnameDetailPending,
    errorComponent: StockOpnameDetailError,
    component: StockOpnameDetailPage,
});

function StockOpnameDetailPage() {
    const { slug } = Route.useParams();
    return <StockOpnameDetail slug={slug} />;
}

function StockOpnameDetailPending() {
    return (
        <div className="flex w-full flex-col gap-5">
            <Skeleton className="h-4 w-32" />
            <Card className="rounded-md border-border shadow-none">
                <CardContent className="flex flex-col gap-3 p-6">
                    <Skeleton className="h-7 w-56" />
                    <Skeleton className="h-4 w-40" />
                </CardContent>
            </Card>
        </div>
    );
}

function StockOpnameDetailError({ error }: { error: unknown }) {
    const notFound = error instanceof ApiClientError && error.status === 404;
    return (
        <div className="flex flex-col items-center justify-center gap-3 py-24">
            <AlertTriangle className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm font-bold text-foreground">
                {notFound ? "Stock opname tidak ditemukan" : "Gagal memuat data stock opname"}
            </p>
            <Button asChild variant="outline" size="sm">
                <Link to="/warehouse/stock-opname">Kembali ke Daftar</Link>
            </Button>
        </div>
    );
}
