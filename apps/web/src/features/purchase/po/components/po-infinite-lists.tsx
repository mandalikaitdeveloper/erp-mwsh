import { type Dispatch, type ReactNode, type SetStateAction, useMemo, useRef, useState } from "react";
import type { RowSelectionState } from "@tanstack/react-table";
import { PurchaseOrderBulkSubmitAction, withoutSubmitted } from "./po-bulk-submit-dialog";
import { LoadMoreStatus, type LoadMoreState } from "@/components/ui/table/load-more-status";
import { useLoadMoreSentinel } from "@/components/ui/table/use-load-more-sentinel";
import { purchaseOrderStatusLabel } from "../po.labels";
import type { QueryPurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { toPurchaseOrderLineQuery, usePurchaseOrderInfinite, usePurchaseOrderLinesInfinite } from "../use.po";
import { purchasePoKeys } from "../po.queries";
import { Button } from "@/components/ui/button";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { PO_LIST_NO_MATCH_TITLE, PurchaseOrderEmptyState, PurchaseOrderListError, PurchaseOrderListSkeleton } from "./po-list-states";
import { PurchaseOrderActionPanels, type PurchaseOrderPanelRequest } from "./po-action-panels";
import { PurchaseOrderListTable } from "./po-list-table";
import { PurchaseOrderListCard } from "./po-list-card";
import { PurchaseOrderMergeAction } from "./po-list-header";
import { PurchaseOrderItemViewTable } from "./po-item-view-table";

export type PurchaseOrderLineStatus = "ORDERED" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED";

function withoutPaging<T extends { page?: unknown; take?: unknown }>(query: T): Omit<T, "page" | "take"> {
    const { page, take, ...rest } = query;
    void page;
    void take;
    return rest;
}

const noop = () => undefined;

/** The action of an empty list whose search or filter has no hit. */
function ResetFilterButton({ onReset }: { onReset: () => void }) {
    return <Button type="button" variant="outline" size="sm" onClick={onReset}>Reset filter</Button>;
}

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
    renderCount?: (total: number) => ReactNode;
    renderToolbar?: (settings: ReactNode) => ReactNode;
    query: Omit<QueryPurchaseOrderDTO, "page" | "take">;
    emptyTitle: string;
    /** Shown in the empty state of a tab without filters (the tab Draft offers "Buat PO"). */
    emptyAction?: ReactNode;
    /** A search or filter is active: an empty result says "Tidak ada PO yang cocok" with "Reset filter". */
    filterActive?: boolean;
    onResetFilters?: () => void;
    /** Tabs Draft and Revision only (BR12). */
    selectable?: boolean;
    /** Tabs Draft, Waiting Approval, and Revision: the table opens the items of a PO below its row. */
    expandItems?: boolean;
};

/**
 * The document list with its two side panels. The panels sit beside the rows, not in them: a reload, an empty list, or a failed
 * read replaces the rows and keeps an open panel with its input.
 */
export function PurchaseOrderInfiniteDocumentList(props: PurchaseOrderInfiniteDocumentListProps) {
    const [panel, setPanel] = useState<PurchaseOrderPanelRequest | null>(null);
    // One selection for the table and the cards. The page keys this list by its query, so a new tab, search, or filter starts empty.
    const [selection, setSelection] = useState<RowSelectionState>({});
    const [savedRefreshFailed, setSavedRefreshFailed] = useState(false);
    const refreshQueryKeys = useMemo(() => [purchasePoKeys.feed(props.query)], [props.query]);
    return (
        <>
            <DocumentRows {...props} selection={selection} setSelection={setSelection} onOpenPanel={setPanel} savedRefreshFailed={savedRefreshFailed} />
            <PurchaseOrderActionPanels
                request={panel}
                onClose={() => setPanel(null)}
                onMerged={() => setSelection({})}
                refreshQueryKeys={refreshQueryKeys}
                onRefreshResult={(fresh) => setSavedRefreshFailed(!fresh)}
            />
        </>
    );
}

type DocumentRowsProps = PurchaseOrderInfiniteDocumentListProps & {
    selection: RowSelectionState;
    setSelection: Dispatch<SetStateAction<RowSelectionState>>;
    onOpenPanel: (request: PurchaseOrderPanelRequest) => void;
    /** A panel saved, and the reload of this list failed. */
    savedRefreshFailed: boolean;
};

function DocumentRows({ selection, setSelection, onOpenPanel, savedRefreshFailed, query, emptyTitle, emptyAction, filterActive = false, onResetFilters, selectable = false, expandItems = false, renderToolbar, renderCount }: DocumentRowsProps) {
    const showDeadline = query.tab === "draft" || query.tab === "waiting_approval" || query.tab === "revision";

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
    const selectedRows = useMemo(() => rows.filter((row) => selection[row.slug] === true), [rows, selection]);

    const loadMore = { total, hasNextPage, isFetchingNextPage, onLoadMore: () => void fetchNextPage() };

    if (isLoading && rows.length === 0) return <PurchaseOrderListSkeleton />;
    if (isError) {
        return (
            <div className="flex flex-col gap-3">
                {savedRefreshFailed && <MutationOutcomeNotice title="PO tersimpan. Data terbaru gagal dimuat." />}
                <PurchaseOrderListError onRetry={refetch} />
            </div>
        );
    }
    const count = renderCount ? renderCount(total) : <p className="text-sm font-bold tabular-nums text-foreground">{`PO (${total})`}</p>;
    if (rows.length === 0) {
        const reset = onResetFilters && <ResetFilterButton onReset={onResetFilters} />;
        return (
            <>
                {count}
                <PurchaseOrderEmptyState
                    title={filterActive ? PO_LIST_NO_MATCH_TITLE : emptyTitle}
                    hint={null}
                    action={filterActive ? reset : emptyAction}
                />
            </>
        );
    }

    return (
        <div className="space-y-4">
            {count}
            <div className="hidden lg:block">
                <PurchaseOrderListTable
                    rows={rows}
                    renderToolbar={renderToolbar}
                    selectable={selectable}
                    expandItems={expandItems}
                    selection={selection}
                    onSelectionChange={setSelection}
                    onOpenPanel={onOpenPanel}
                    showDeadline={showDeadline}
                    total={rows.length}
                    page={1}
                    pageSize={rows.length || 25}
                    onPageChange={noop}
                    onPageSizeChange={noop}
                    loadMore={loadMore}
                />
            </div>
            <div className="grid min-w-0 grid-cols-1 gap-3 lg:hidden">
                {selectable && selectedRows.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-card p-2">
                        <span className="text-xs font-semibold tabular-nums text-primary">{`${selectedRows.length} terpilih`}</span>
                        <PurchaseOrderBulkSubmitAction
                            rows={selectedRows}
                            onClear={() => setSelection({})}
                            onResolved={(response) => setSelection((current) => withoutSubmitted(current, response))}
                        />
                        <PurchaseOrderMergeAction rows={selectedRows} onOpenPanel={onOpenPanel} />
                    </div>
                )}
                {rows.map((po) => (
                    <PurchaseOrderListCard
                        key={po.slug}
                        po={po}
                        showDeadline={showDeadline}
                        selected={selection[po.slug] === true}
                        onOpenPanel={onOpenPanel}
                        onSelectedChange={selectable ? (checked) => setSelection((current) => checked
                            ? { ...current, [po.slug]: true }
                            : Object.fromEntries(Object.entries(current).filter(([slug]) => slug !== po.slug))) : undefined}
                    />
                ))}
                <CardListLoadMore loadMore={loadMore} loaded={rows.length} />
            </div>
        </div>
    );
}

type PurchaseOrderInfiniteLineListProps = {
    renderCount?: (total: number) => ReactNode;
    status: PurchaseOrderLineStatus;
    renderToolbar?: (settings: ReactNode) => ReactNode;
    query: Omit<QueryPurchaseOrderDTO, "page" | "take">;
    /** A search or filter is active: an empty result says "Tidak ada item PO yang cocok" with "Reset filter". */
    filterActive?: boolean;
    onResetFilters?: () => void;
};

export function PurchaseOrderInfiniteLineList({ status, query, renderToolbar, renderCount, filterActive = false, onResetFilters }: PurchaseOrderInfiniteLineListProps) {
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
    return (
        <div className="space-y-3">
            {renderCount?.(total)}
            {rows.length === 0 ? (
                <PurchaseOrderEmptyState
                    title={filterActive ? "Tidak ada item PO yang cocok" : `Belum ada item PO berstatus ${purchaseOrderStatusLabel(status)}`}
                    hint={null}
                    action={filterActive && onResetFilters ? <ResetFilterButton onReset={onResetFilters} /> : undefined}
                />
            ) : (
                <PurchaseOrderItemViewTable
                    cardFooter={<CardListLoadMore loadMore={loadMore} loaded={rows.length} />}
                    renderToolbar={renderToolbar}
                    rows={rows}
                    total={rows.length}
                    page={1}
                    pageSize={rows.length || 25}
                    onPageChange={noop}
                    onPageSizeChange={noop}
                    loadMore={loadMore}
                />
            )}
        </div>
    );
}
