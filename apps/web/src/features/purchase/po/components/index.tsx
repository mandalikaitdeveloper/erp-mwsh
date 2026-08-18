import { useMemo, useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { Search, Plus, AlertTriangle, FileText } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { usePurchaseOrderQuery, usePurchaseOrderTableState } from "../use.po";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { PurchaseOrderStatusBadge } from "./po-status-badge";
import { PurchaseOrderListTable } from "./po-list-table";
import { PurchaseOrderListCard } from "./po-list-card";
import { PurchaseOrderFilters } from "./po-filters";
import { PurchaseOrderDrawerButton } from "./form/po-editor-drawer";
import { RmOrderCandidatesCard } from "../rm-candidates/components/rm-candidates-card";
import type { PurchaseOrderTableState } from "../use.po";
import type { ResponsePurchaseOrderListRowDTO } from "../po.service";
import { QueryPurchaseOrderSchema, type QueryPurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";

export { PurchaseOrderCreatePage } from "./po-create-lazy";
export { PurchaseOrderDetailPage } from "./po-detail-lazy";
export { PurchaseOrderEditPage } from "./po-edit-lazy";

export function PurchaseOrderEmptyState() {
    return (
        <div className="flex flex-col items-center justify-center gap-3 px-4 py-16 text-center">
            <div className="rounded-md bg-primary/10 p-3 ring-1 ring-primary/20">
                <FileText className="size-6 text-primary" aria-hidden />
            </div>
            <div className="space-y-1">
                <p className="text-sm font-bold text-foreground">Belum ada Purchase Order</p>
                <p className="text-xs text-muted-foreground">Buat PO baru atau sesuaikan filter.</p>
            </div>
        </div>
    );
}

export function PurchaseOrderListError({ onRetry }: { onRetry: () => void }) {
    return (
        <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
            <AlertTriangle className="h-10 w-10 text-destructive" aria-hidden />
            <p className="text-sm font-semibold">Gagal memuat daftar PO</p>
            <Button variant="outline" size="sm" onClick={onRetry}>
                Coba lagi
            </Button>
        </div>
    );
}

export function PurchaseOrderListSkeleton() {
    return <TableSkeleton />;
}

export function PurchaseOrderListPage() {
    usePageTitle("Purchase Order");
    const navigate = useNavigate({ from: "/purchase/po/" });
    const searchValues = useSearch({ from: "/(application)/purchase/po/" }) as QueryPurchaseOrderDTO;
    const table = usePurchaseOrderTableState({
        mode: "open",
        searchValues,
        onPatch: (next) => {
            void navigate({ search: (current) => QueryPurchaseOrderSchema.parse({ ...current, ...next }) });
        },
    });
    const { data, meta, isLoading, isError, isFetching, refetch } = usePurchaseOrderQuery(table.queryParams);
    const { has } = usePermissions();
    const canCreate = has(PERMISSIONS.purchase.poCreate);
    const [createOpen, setCreateOpen] = useState(false);

    const rows = useMemo(() => (data ?? []) as ResponsePurchaseOrderListRowDTO[], [data]);
    const total = meta?.total ?? 0;

    return (
        <div className="flex w-full flex-col gap-5">
            <div className="flex flex-col gap-1 md:flex-row md:items-center md:justify-between">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                        Purchase Order
                    </h1>
                    <p className="text-sm text-muted-foreground font-medium">
                        Kelola komitmen pembelian ke supplier.
                    </p>
                </div>
                {canCreate && (
                    <PurchaseOrderDrawerButton open={createOpen} onOpenChange={setCreateOpen}>
                        <Plus className="mr-1.5 h-4 w-4" aria-hidden />
                        Buat PO
                    </PurchaseOrderDrawerButton>
                )}
            </div>

            <RmOrderCandidatesCard />

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="space-y-4 p-4 md:p-6">
                    <PurchaseOrderFilters table={table} />
                </CardHeader>
                <CardContent className="border-t border-border p-6">
                    {isLoading || isFetching ? (
                        <PurchaseOrderListSkeleton />
                    ) : isError ? (
                        <PurchaseOrderListError onRetry={refetch} />
                    ) : rows.length === 0 ? (
                        <PurchaseOrderEmptyState />
                    ) : (
                        <>
                            <div className="hidden lg:block">
                                <PurchaseOrderListTable
                                    rows={rows}
                                    total={total}
                                    page={table.page}
                                    pageSize={table.take}
                                    onPageChange={table.setPage}
                                    onPageSizeChange={table.setTake}
                                />
                            </div>
                            <div className="grid gap-3 lg:hidden">
                                {rows.map((po) => (
                                    <PurchaseOrderListCard key={po.slug} po={po} />
                                ))}
                            </div>
                        </>
                    )}
                </CardContent>
            </Card>
        </div>
    );
}

export { PurchaseOrderStatusBadge };

export function PurchaseOrderSearch({ table }: { table: PurchaseOrderTableState }) {
    return (
        <InputGroup>
            <InputGroupAddon>
                <Search className="h-4 w-4" aria-hidden />
            </InputGroupAddon>
            <InputGroupInput
                placeholder="Cari nomor / RM..."
                value={table.search}
                onChange={(e) => table.setSearch(e.target.value)}
                aria-label="Cari Purchase Order"
            />
        </InputGroup>
    );
}
