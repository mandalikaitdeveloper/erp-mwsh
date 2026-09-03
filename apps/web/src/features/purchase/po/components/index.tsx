import { useMemo, useState, type ReactNode } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { Plus, AlertTriangle, FileText } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import {
    usePurchaseOrderOpenLinesQuery,
    usePurchaseOrderQuery,
    usePurchaseOrderTableState,
} from "../use.po";
import type { PurchaseOrderListMode, PurchaseOrderTableState } from "../use.po";
import { usePermissions } from "@/features/auth/use.permissions";
import { PurchaseOrderListTable } from "./po-list-table";
import { PurchaseOrderListCard } from "./po-list-card";
import { PurchaseOrderOpenLinesTable } from "./po-open-lines-table";
import { PurchaseOrderOpenLinesCard } from "./po-open-lines-card";
import { PurchaseOrderFilters } from "./po-filters";
import { PurchaseOrderDrawerButton } from "./form/po-editor-drawer";
import { PurchaseOrderCandidatesCard } from "../candidates/components/candidates-card";
import type { QueryPurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type {
    QueryPurchaseOrderOpenLinesDTO,
} from "@erp/shared/purchase/po/open-lines.schema";
import { poPermission, purchaseOrderDraftRoute, type PurchaseOrderCategory } from "../po-permissions";

export { PurchaseOrderDetailPage } from "./po-detail-page";
export { PurchaseOrderEditPage } from "./po-edit";

const LIST_COPY = {
    open: {
        pageTitle: "Purchase Order",
        heading: "Purchase Order",
        subheading: "RM yang masih memiliki PO open, satu baris per (RM, PO).",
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

type PurchaseOrderListPageProps =
    | {
        mode: "open";
        category: PurchaseOrderCategory;
        onPatchSearch: (next: Partial<QueryPurchaseOrderOpenLinesDTO>) => void;
    }
    | {
        mode: "draft";
        category: PurchaseOrderCategory;
        onPatchSearch: (next: Partial<QueryPurchaseOrderDTO>) => void;
    };

/**
 * Hook-free dispatcher. Each list page owns its own search cast + table state,
 * so Open and Draft never share a query type by accident.
 */
export function PurchaseOrderListPage(props: PurchaseOrderListPageProps) {
    if (props.mode === "open") {
        return (
            <PurchaseOrderOpenListPage
                category={props.category}
                onPatchSearch={props.onPatchSearch}
            />
        );
    }
    return (
        <PurchaseOrderDraftListPage
            category={props.category}
            onPatchSearch={props.onPatchSearch}
        />
    );
}

function PurchaseOrderListLayout({
    mode,
    category,
    table,
    children,
}: {
    mode: PurchaseOrderListMode;
    category: PurchaseOrderCategory;
    table: PurchaseOrderTableState;
    children: ReactNode;
}) {
    const copy = LIST_COPY[mode];
    usePageTitle(copy.pageTitle);
    const { has } = usePermissions();
    const navigate = useNavigate();
    const canCreate = mode === "draft" && has(poPermission(category, "write"));
    const [createOpen, setCreateOpen] = useState(false);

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

            {mode === "draft" && (
                <PurchaseOrderCandidatesCard
                    category={category}
                    period={table.period}
                    onPeriodChange={table.setPoPeriod}
                />
            )}

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="space-y-4 p-4 md:p-6">
                    <PurchaseOrderFilters table={table} />
                </CardHeader>
                <CardContent className="border-t border-border p-6">
                    {children}
                </CardContent>
            </Card>
        </div>
    );
}

function PurchaseOrderOpenListPage({
    category,
    onPatchSearch,
}: {
    category: PurchaseOrderCategory;
    onPatchSearch: (next: Partial<QueryPurchaseOrderOpenLinesDTO>) => void;
}) {
    const searchValues = useSearch({ strict: false }) as QueryPurchaseOrderOpenLinesDTO;
    const table = usePurchaseOrderTableState({ mode: "open", searchValues, onPatch: onPatchSearch });
    return (
        <PurchaseOrderListLayout mode="open" category={category} table={table}>
            <PurchaseOrderOpenLineList query={table.queryParams} table={table} />
        </PurchaseOrderListLayout>
    );
}

function PurchaseOrderDraftListPage({
    category,
    onPatchSearch,
}: {
    category: PurchaseOrderCategory;
    onPatchSearch: (next: Partial<QueryPurchaseOrderDTO>) => void;
}) {
    const searchValues = useSearch({ strict: false }) as QueryPurchaseOrderDTO;
    const table = usePurchaseOrderTableState({ mode: "draft", searchValues, onPatch: onPatchSearch });
    return (
        <PurchaseOrderListLayout mode="draft" category={category} table={table}>
            <PurchaseOrderDocumentList query={table.queryParams} table={table} />
        </PurchaseOrderListLayout>
    );
}

/** Draft rows, unchanged: one PO document per row with an item_count. */
function PurchaseOrderDocumentList({
    query,
    table,
}: {
    query: QueryPurchaseOrderDTO;
    table: PurchaseOrderTableState;
}) {
    const { data, meta, isLoading, isError, refetch } = usePurchaseOrderQuery(query);
    const rows = useMemo(() => data ?? [], [data]);
    const total = meta?.total ?? 0;

    if (isLoading && rows.length === 0) return <PurchaseOrderListSkeleton />;
    if (isError) return <PurchaseOrderListError onRetry={refetch} />;
    if (rows.length === 0) {
        return <PurchaseOrderEmptyState title="Belum ada draft" hint="Buat draft PO baru atau sesuaikan filter." />;
    }
    return (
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
    );
}

/** Open rows: one RM+PO line per row, flat across every open PO of the category. */
function PurchaseOrderOpenLineList({
    query,
    table,
}: {
    query: QueryPurchaseOrderOpenLinesDTO;
    table: PurchaseOrderTableState;
}) {
    const { data, meta, isLoading, isError, refetch } = usePurchaseOrderOpenLinesQuery(query);
    if (isLoading && data.length === 0) return <PurchaseOrderListSkeleton />;
    if (isError) return <PurchaseOrderListError onRetry={refetch} />;
    if (data.length === 0) {
        return <PurchaseOrderEmptyState title="Tidak ada RM dengan PO Open" hint="Sesuaikan pencarian atau filter." />;
    }
    return (
        <>
            <div className="hidden lg:block">
                <PurchaseOrderOpenLinesTable
                    rows={data}
                    total={meta?.total ?? 0}
                    page={table.page}
                    pageSize={table.take}
                    onPageChange={table.setPage}
                    onPageSizeChange={table.setTake}
                />
            </div>
            <div className="grid gap-3 lg:hidden">
                {data.map((line) => (
                    <PurchaseOrderOpenLinesCard key={`${line.po_slug}:${line.rm.slug}`} line={line} />
                ))}
            </div>
        </>
    );
}
