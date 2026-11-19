import { Button } from "@/components/ui/button";
import { purchaseOrderStatusLabel } from "../po.labels";
import type { QueryPurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { toPurchaseOrderLineQuery, usePurchaseOrderInfinite, usePurchaseOrderLinesInfinite } from "../use.po";
import { PurchaseOrderEmptyState, PurchaseOrderListError, PurchaseOrderListSkeleton } from "./po-list-states";
import { PurchaseOrderListTable } from "./po-list-table";
import { PurchaseOrderListCard } from "./po-list-card";
import { PurchaseOrderItemViewTable } from "./po-item-view-table";

export type PurchaseOrderLineStatus = "ORDERED" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED";

function withoutPaging<T extends { page?: unknown; take?: unknown }>(query: T): Omit<T, "page" | "take"> {
    const { page, take, ...rest } = query;
    void page;
    void take;
    return rest;
}

const noop = () => undefined;

type PurchaseOrderInfiniteDocumentListProps = {
    query: Omit<QueryPurchaseOrderDTO, "page" | "take">;
    emptyTitle: string;
};

export function PurchaseOrderInfiniteDocumentList({ query, emptyTitle }: PurchaseOrderInfiniteDocumentListProps) {

    const {
        data,
        isLoading,
        isError,
        refetch,
        hasNextPage,
        isFetchingNextPage,
        fetchNextPage,
    } = usePurchaseOrderInfinite(query);

    const rows = data?.pages.flatMap((page) => page.items) ?? [];
    const total = data?.pages[0]?.total ?? 0;

    if (isLoading && rows.length === 0) return <PurchaseOrderListSkeleton />;
    if (isError) return <PurchaseOrderListError onRetry={refetch} />;
    if (rows.length === 0) {
        return <PurchaseOrderEmptyState title={emptyTitle} hint="Buat draft PO baru atau sesuaikan filter." />;
    }

    return (
        <div className="space-y-4">
            <div className="hidden lg:block">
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

type PurchaseOrderInfiniteLineListProps = {
    status: PurchaseOrderLineStatus;
    query: Omit<QueryPurchaseOrderDTO, "page" | "take">;
};

export function PurchaseOrderInfiniteLineList({ status, query }: PurchaseOrderInfiniteLineListProps) {
    const lineQuery = withoutPaging(toPurchaseOrderLineQuery(query, status));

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
                title={`Belum ada item PO berstatus ${purchaseOrderStatusLabel(status)}`}
                hint="Sesuaikan filter atau pencarian."
            />
        );
    }

    return (
        <div className="space-y-4">
            <PurchaseOrderItemViewTable
                rows={rows}
                total={rows.length}
                page={1}
                pageSize={rows.length || 25}
                onPageChange={noop}
                onPageSizeChange={noop}
            />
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
