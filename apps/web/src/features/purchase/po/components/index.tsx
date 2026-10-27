import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Plus, AlertTriangle, FileText } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import {
    toPurchaseOrderLineQuery,
    usePurchaseOrderInfinite,
    usePurchaseOrderLinesInfinite,
    usePurchaseOrderTableState,
    usePurchaseOrderViewMode,
} from "../use.po";
import type { PurchaseOrderTableState } from "../use.po";
import { usePermissions } from "@/features/auth/use.permissions";
import { PurchaseOrderListTable } from "./po-list-table";
import { PurchaseOrderListCard } from "./po-list-card";
import { PurchaseOrderItemViewTable } from "./po-item-view-table";
import { PurchaseOrderViewModeToggle } from "./po-view-mode-toggle";
import { PurchaseOrderFilters } from "./po-filters";
import { PurchaseOrderDrawerButton } from "./form/po-editor-drawer";
import { PurchaseOrderCandidatesCard } from "../candidates/components/candidates-card";
import type { QueryPurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { poPermission, purchaseOrderDraftRoute, type PurchaseOrderCategory } from "../po-permissions";
import { purchaseCapabilityPermissions } from "@erp/shared/rbac/purchase-capabilities";

export { PurchaseOrderDetailPage } from "./po-detail-page";

export function PurchaseOrderEmptyState({
    title = "Belum ada Pesanan Pembelian (PO)",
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
            <Button variant="outline" size="sm" onClick={onRetry}>Coba lagi</Button>
        </div>
    );
}

export const PurchaseOrderListSkeleton = () => <TableSkeleton />;

const CATEGORY_OPTIONS: readonly { value: PurchaseOrderCategory; label: string }[] = [
    { value: "FRAGRANCE", label: "Fragrance" },
    { value: "IMPORT", label: "Impor" },
    { value: "LOCAL", label: "Lokal" },
];

const STATUS_TABS = [
    { value: "DRAFT", label: "Draf" },
    { value: "ORDERED", label: "Dipesan" },
    { value: "PARTIALLY_RECEIVED", label: "Sebagian Diterima" },
    { value: "RECEIVED", label: "Diterima" },
    { value: "CANCELLED", label: "Dibatalkan" },
] as const;

type StatusTabValue = (typeof STATUS_TABS)[number]["value"];

function withoutPaging<T extends { page?: unknown; take?: unknown }>(query: T): Omit<T, "page" | "take"> {
    const { page, take, ...rest } = query;
    void page;
    void take;
    return rest;
}

// The shared DataTable always renders its page footer; infinite mode hides it and loads more instead.
const HIDE_TABLE_PAGINATION = "[&>div>div:last-child]:hidden";
const noop = () => undefined;

export type PurchaseOrderListPageProps = {
    mode?: "draft" | "lifecycle";
    category?: PurchaseOrderCategory;
    search?: QueryPurchaseOrderDTO;
    onPatchSearch?: (next: Partial<QueryPurchaseOrderDTO>) => void;
};

export function PurchaseOrderListPage(props: PurchaseOrderListPageProps) {
    usePageTitle("Pesanan Pembelian (PO)");
    const { has, hasAll } = usePermissions();
    const navigate = useNavigate();

    const readableCategories = CATEGORY_OPTIONS.filter((c) =>
        has(poPermission(c.value, "read")),
    );

    const activeCategory: PurchaseOrderCategory =
        props.category ??
        (props.search?.category && readableCategories.some((c) => c.value === props.search?.category)
            ? props.search.category
            : readableCategories[0]?.value ?? "LOCAL");

    const activeStatus: StatusTabValue =
        props.search?.status && STATUS_TABS.some((s) => s.value === props.search?.status)
            ? (props.search.status as StatusTabValue)
            : props.mode === "lifecycle"
                ? "ORDERED"
                : "DRAFT";

    const isDraftTab = activeStatus === "DRAFT";

    // Infinite lists keep only filters and sort in the URL (FD04 mode 2): drop page and take from every patch.
    const handlePatchSearch = (patch: Partial<QueryPurchaseOrderDTO>) => {
        const next = withoutPaging(patch);
        if (props.onPatchSearch) {
            props.onPatchSearch(next);
        } else {
            void navigate({
                to: "/purchase/po",
                search: (current) => ({
                    ...current,
                    ...next,
                }),
            });
        }
    };

    const lifecycleSearch = {
        ...props.search,
        category: activeCategory,
        status: isDraftTab ? "ORDERED" : activeStatus,
    } as const;

    const draftSearch = {
        ...props.search,
        category: activeCategory,
        scope: "draft" as const,
        status: undefined,
    };

    const draftTable = usePurchaseOrderTableState({
        mode: "draft",
        searchValues: draftSearch,
        onPatch: handlePatchSearch,
    });
    const lifecycleTable = usePurchaseOrderTableState({
        mode: "lifecycle",
        searchValues: lifecycleSearch,
        onPatch: handlePatchSearch,
    });
    const table = isDraftTab ? draftTable : lifecycleTable;

    const [viewMode, setViewMode] = usePurchaseOrderViewMode();
    const [createOpen, setCreateOpen] = useState(false);
    const canCreate = hasAll(purchaseCapabilityPermissions(activeCategory, "draft"));

    return (
        <div className="flex w-full flex-col gap-5">
            {/* Header */}
            <div className="flex flex-col gap-1 md:flex-row md:items-center md:justify-between">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                        Pesanan Pembelian (PO)
                    </h1>
                    <p className="text-sm text-muted-foreground font-medium">
                        Pantau dan kelola Pesanan Pembelian (PO).
                    </p>
                </div>
                {canCreate && (
                    <PurchaseOrderDrawerButton
                        open={createOpen}
                        onOpenChange={setCreateOpen}
                        category={activeCategory}
                        onSaved={(po) => void navigate({ to: purchaseOrderDraftRoute[po.category] })}
                    >
                        <Plus className="mr-1.5 h-4 w-4" aria-hidden />
                        Buat PO
                    </PurchaseOrderDrawerButton>
                )}
            </div>

            {/* Category Tabs (AC1: only readable categories rendered) */}
            {readableCategories.length > 0 && (
                <Tabs
                    value={activeCategory}
                    onValueChange={(val) => handlePatchSearch({ category: val as PurchaseOrderCategory })}
                >
                    <TabsList>
                        {readableCategories.map((cat) => (
                            <TabsTrigger key={cat.value} value={cat.value}>
                                {cat.label}
                            </TabsTrigger>
                        ))}
                    </TabsList>
                </Tabs>
            )}

            {/* Status Tabs */}
            <Tabs
                value={activeStatus}
                onValueChange={(val) => handlePatchSearch({ status: val as StatusTabValue })}
            >
                <TabsList>
                    {STATUS_TABS.map((tab) => (
                        <TabsTrigger key={tab.value} value={tab.value}>
                            {tab.label}
                        </TabsTrigger>
                    ))}
                </TabsList>
            </Tabs>

            {/* Candidates Card (AC3: Draf tab only) */}
            {isDraftTab && (
                <PurchaseOrderCandidatesCard
                    category={activeCategory}
                    period={table.period}
                    onPeriodChange={table.setPoPeriod}
                />
            )}

            {/* Main Table Card */}
            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="space-y-4 p-4 md:p-6">
                    {/* View Mode Toggle: lifecycle tabs only (AC3) */}
                    {!isDraftTab && (
                        <PurchaseOrderViewModeToggle
                            mode={viewMode}
                            onModeChange={(next) => {
                                if (next !== viewMode) {
                                    setViewMode(next);
                                }
                            }}
                        />
                    )}
                    <PurchaseOrderFilters table={table} />
                </CardHeader>
                <CardContent className="border-t border-border p-6">
                    {isDraftTab || viewMode === "po" ? (
                        <PurchaseOrderInfiniteDocumentList
                            category={activeCategory}
                            status={isDraftTab ? undefined : activeStatus}
                            scope={isDraftTab ? "draft" : "lifecycle"}
                            table={table}
                        />
                    ) : (
                        <PurchaseOrderInfiniteLineList
                            category={activeCategory}
                            status={activeStatus as "ORDERED" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED"}
                            table={table as Extract<PurchaseOrderTableState, { mode: "lifecycle" }>}
                        />
                    )}
                </CardContent>
            </Card>
        </div>
    );
}

function PurchaseOrderInfiniteDocumentList({
    category,
    status,
    scope,
    table,
}: {
    category: PurchaseOrderCategory;
    status: StatusTabValue | undefined;
    scope: "draft" | "lifecycle";
    table: Exclude<PurchaseOrderTableState, { mode: "open" }>;
}) {
    const queryParams = {
        ...withoutPaging(table.queryParams),
        category,
        scope,
        status: status === "DRAFT" ? undefined : (status as QueryPurchaseOrderDTO["status"]),
    };

    const {
        data,
        isLoading,
        isError,
        refetch,
        hasNextPage,
        isFetchingNextPage,
        fetchNextPage,
    } = usePurchaseOrderInfinite(queryParams);

    const rows = data?.pages.flatMap((page) => page.items) ?? [];
    const total = data?.pages[0]?.total ?? 0;

    if (isLoading && rows.length === 0) return <PurchaseOrderListSkeleton />;
    if (isError) return <PurchaseOrderListError onRetry={refetch} />;
    if (rows.length === 0) {
        return (
            <PurchaseOrderEmptyState
                title={scope === "draft" ? "Belum ada draft atau PO menunggu approval" : `Belum ada Pesanan Pembelian (PO) berstatus ${status}`}
                hint="Buat draft PO baru atau sesuaikan filter."
            />
        );
    }

    return (
        <div className="space-y-4">
            <div className={`hidden lg:block ${HIDE_TABLE_PAGINATION}`}>
                <PurchaseOrderListTable
                    rows={rows}
                    total={rows.length}
                    page={1}
                    pageSize={rows.length || 25}
                    onPageChange={noop}
                    onPageSizeChange={noop}
                />
            </div>
            <div className="grid gap-3 lg:hidden">
                {rows.map((po) => (
                    <PurchaseOrderListCard key={po.slug} po={po} />
                ))}
            </div>
            <div className="flex flex-col items-center justify-between gap-4 py-3 sm:flex-row">
                <p aria-live="polite" className="text-xs text-muted-foreground">
                    Menampilkan <span className="font-bold text-foreground">{rows.length}</span> dari <span className="font-bold text-foreground">{total}</span>
                </p>
                {hasNextPage && (
                    <Button
                        variant="outline"
                        size="sm"
                        disabled={isFetchingNextPage}
                        onClick={() => void fetchNextPage()}
                    >
                        {isFetchingNextPage ? "Memuat..." : "Muat lagi"}
                    </Button>
                )}
            </div>
        </div>
    );
}

function PurchaseOrderInfiniteLineList({
    category,
    status,
    table,
}: {
    category: PurchaseOrderCategory;
    status: "ORDERED" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED";
    table: Extract<PurchaseOrderTableState, { mode: "lifecycle" }>;
}) {
    const lineQuery = withoutPaging(toPurchaseOrderLineQuery({ ...table.queryParams, category }, status));

    const {
        data,
        isLoading,
        isError,
        refetch,
        hasNextPage,
        isFetchingNextPage,
        fetchNextPage,
    } = usePurchaseOrderLinesInfinite(lineQuery);

    const rows = data?.pages.flatMap((page) => page.items) ?? [];
    const total = data?.pages[0]?.total ?? 0;

    if (isLoading && rows.length === 0) return <PurchaseOrderListSkeleton />;
    if (isError) return <PurchaseOrderListError onRetry={refetch} />;
    if (rows.length === 0) {
        return (
            <PurchaseOrderEmptyState
                title={`Belum ada item PO berstatus ${status}`}
                hint="Sesuaikan filter atau pencarian."
            />
        );
    }

    return (
        <div className="space-y-4">
            <div className={HIDE_TABLE_PAGINATION}>
                <PurchaseOrderItemViewTable
                    rows={rows}
                    total={rows.length}
                    page={1}
                    pageSize={rows.length || 25}
                    onPageChange={noop}
                    onPageSizeChange={noop}
                />
            </div>
            <div className="flex flex-col items-center justify-between gap-4 py-3 sm:flex-row">
                <p aria-live="polite" className="text-xs text-muted-foreground">
                    Menampilkan <span className="font-bold text-foreground">{rows.length}</span> dari <span className="font-bold text-foreground">{total}</span>
                </p>
                {hasNextPage && (
                    <Button
                        variant="outline"
                        size="sm"
                        disabled={isFetchingNextPage}
                        onClick={() => void fetchNextPage()}
                    >
                        {isFetchingNextPage ? "Memuat..." : "Muat lagi"}
                    </Button>
                )}
            </div>
        </div>
    );
}
