import { type ReactNode, useMemo, useRef } from "react";
import { LoadMoreStatus, type LoadMoreState } from "@/components/ui/table/load-more-status";
import { useLoadMoreSentinel } from "@/components/ui/table/use-load-more-sentinel";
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

/** Last row of the mobile card list. The viewport is the scroll root. */
function CardListLoadMore({ loadMore, loaded }: { loadMore: LoadMoreState; loaded: number }) {
    const sentinelRef = useRef<HTMLDivElement>(null);
    useLoadMoreSentinel({
        sentinelRef,
        enabled: loadMore.hasNextPage && !loadMore.isFetchingNextPage,
        loadedCount: loaded,
        onLoadMore: loadMore.onLoadMore,
    });
    return <LoadMoreStatus {...loadMore} loaded={loaded} sentinelRef={sentinelRef} className="rounded border border-border bg-card" />;
}

type PurchaseOrderInfiniteDocumentListProps = {
    renderToolbar?: (settings: ReactNode) => ReactNode;
    query: Omit<QueryPurchaseOrderDTO, "page" | "take">;
    emptyTitle: string;
};

export function PurchaseOrderInfiniteDocumentList({ query, emptyTitle, renderToolbar }: PurchaseOrderInfiniteDocumentListProps) {

    const {
        data,
        isLoading,
        isError,
        refetch,
        hasNextPage,
        isFetchingNextPage,
        fetchNextPage,
    } = usePurchaseOrderInfinite(query);

    const rows = useMemo(() => data?.pages.flatMap((page) => page.items) ?? [], [data]);
    const total = data?.pages[0]?.total ?? 0;

    const loadMore = { total, hasNextPage, isFetchingNextPage, onLoadMore: () => void fetchNextPage() };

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
                    renderToolbar={renderToolbar}
                    showEstimate={query.scope === "open"}
                    total={rows.length}
                    page={1}
                    pageSize={rows.length || 25}
                    onPageChange={noop}
                    onPageSizeChange={noop}
                    loadMore={loadMore}
                />
            </div>
            <div className="grid gap-3 lg:hidden">
                {rows.map((po) => (
                    <PurchaseOrderListCard key={po.slug} po={po} showEstimate={query.scope === "open"} />
                ))}
                <CardListLoadMore loadMore={loadMore} loaded={rows.length} />
            </div>
        </div>
    );
}

type PurchaseOrderInfiniteLineListProps = {
    status: PurchaseOrderLineStatus;
    renderToolbar?: (settings: ReactNode) => ReactNode;
    query: Omit<QueryPurchaseOrderDTO, "page" | "take">;
};

export function PurchaseOrderInfiniteLineList({ status, query, renderToolbar }: PurchaseOrderInfiniteLineListProps) {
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

    const rows = useMemo(() => data?.pages.flatMap((page) => page.items) ?? [], [data]);
    const total = data?.pages[0]?.total ?? 0;

    const loadMore = { total, hasNextPage, isFetchingNextPage, onLoadMore: () => void fetchNextPage() };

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
                renderToolbar={renderToolbar}
                rows={rows}
                total={rows.length}
                page={1}
                pageSize={rows.length || 25}
                onPageChange={noop}
                onPageSizeChange={noop}
                loadMore={loadMore}
            />
        </div>
    );
}
