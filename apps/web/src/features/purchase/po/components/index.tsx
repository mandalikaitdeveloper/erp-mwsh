import { useMemo, useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { Plus, AlertTriangle, FileText } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { usePurchaseOrderQuery, usePurchaseOrderTableState } from "../use.po";
import { usePermissions } from "@/features/auth/use.permissions";
import { PurchaseOrderStatusBadge } from "./po-status-badge";
import { PurchaseOrderListTable } from "./po-list-table";
import { PurchaseOrderListCard } from "./po-list-card";
import { PurchaseOrderFilters } from "./po-filters";
import { PurchaseOrderDrawerButton } from "./form/po-editor-drawer";
import { PurchaseOrderCandidatesCard } from "../candidates/components/candidates-card";
import type { PurchaseOrderListMode } from "../use.po";
import type { QueryPurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { poPermission, purchaseOrderDraftRoute, type PurchaseOrderCategory } from "../po-permissions";

export { PurchaseOrderDetailPage } from "./po-detail-page";
export { PurchaseOrderEditPage } from "./po-edit";

const LIST_COPY = {
    open: {
        pageTitle: "Purchase Order",
        heading: "Purchase Order",
        subheading: "Kelola komitmen pembelian ke supplier.",
        emptyTitle: "Belum ada Purchase Order",
        emptyHint: "PO akan muncul di sini setelah draft di-order.",
    },
    draft: {
        pageTitle: "Purchase Draft",
        heading: "Purchase Draft",
        subheading: "Susun draft PO sebelum dikirim ke supplier.",
        emptyTitle: "Belum ada draft",
        emptyHint: "Buat draft PO baru atau sesuaikan filter.",
    },
} as const satisfies Record<PurchaseOrderListMode, {
    pageTitle: string;
    heading: string;
    subheading: string;
    emptyTitle: string;
    emptyHint: string;
}>;

export function PurchaseOrderEmptyState({
    title = "Belum ada Purchase Order",
    hint = "Buat PO baru atau sesuaikan filter.",
}: { title?: string; hint?: string } = {}) {
    return (
        <div className="flex flex-col items-center justify-center gap-3 px-4 py-16 text-center">
            <div className="rounded-md bg-primary/10 p-3 ring-1 ring-primary/20">
                <FileText className="size-6 text-primary" aria-hidden />
            </div>
            <div className="space-y-1">
                <p className="text-sm font-bold text-foreground">{title}</p>
                <p className="text-xs text-muted-foreground">{hint}</p>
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

export function PurchaseOrderListPage({
    mode,
    category,
    onPatchSearch,
}: {
    mode: PurchaseOrderListMode;
    category?: PurchaseOrderCategory;
    onPatchSearch: (next: Partial<QueryPurchaseOrderDTO>) => void;
}) {
    const copy = LIST_COPY[mode];
    usePageTitle(copy.pageTitle);
    const searchValues = useSearch({ strict: false }) as QueryPurchaseOrderDTO;
    const table = usePurchaseOrderTableState({
        mode,
        searchValues,
        onPatch: onPatchSearch,
    });
    const { data, meta, isLoading, isError, refetch } = usePurchaseOrderQuery(table.queryParams);
    const { has } = usePermissions();
    const navigate = useNavigate();
    const canCreate = mode === "draft" && category !== undefined && has(poPermission(category, "write"));
    const [createOpen, setCreateOpen] = useState(false);

    const rows = useMemo(() => (data ?? []) as ResponsePurchaseOrderDTO[], [data]);
    const total = meta?.total ?? 0;

    return (
        <div className="flex w-full flex-col gap-5">
            <div className="flex flex-col gap-1 md:flex-row md:items-center md:justify-between">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                        {copy.heading}
                    </h1>
                    <p className="text-sm text-muted-foreground font-medium">
                        {copy.subheading}
                    </p>
                </div>
                {canCreate && (
                    <PurchaseOrderDrawerButton
                        open={createOpen}
                        onOpenChange={setCreateOpen}
                        category={category}
                        onSaved={(po) => void navigate({ to: purchaseOrderDraftRoute[po.category] })}
                    >
                        <Plus className="mr-1.5 h-4 w-4" aria-hidden />
                        Buat Draft
                    </PurchaseOrderDrawerButton>
                )}
            </div>

            {mode === "draft" && category !== undefined && (
                <PurchaseOrderCandidatesCard
                    category={category}
                    period={
                        table.poMonth !== undefined && table.poYear !== undefined
                            ? { month: table.poMonth, year: table.poYear }
                            : undefined
                    }
                    onPeriodChange={table.setPoPeriod}
                />
            )}

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="space-y-4 p-4 md:p-6">
                    <PurchaseOrderFilters table={table} />
                </CardHeader>
                <CardContent className="border-t border-border p-6">
                    {isLoading && rows.length === 0 ? (
                        <PurchaseOrderListSkeleton />
                    ) : isError ? (
                        <PurchaseOrderListError onRetry={refetch} />
                    ) : rows.length === 0 ? (
                        <PurchaseOrderEmptyState title={copy.emptyTitle} hint={copy.emptyHint} />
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
