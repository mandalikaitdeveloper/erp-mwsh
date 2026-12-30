import { type ReactNode, useRef, useSyncExternalStore } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/components/ui/table/data";
import { LoadMoreStatus, type LoadMoreState } from "@/components/ui/table/load-more-status";
import { useLoadMoreSentinel } from "@/components/ui/table/use-load-more-sentinel";
import { formatNumber } from "@/lib/utils";

function subscribeToViewport(notify: () => void) {
    window.addEventListener("resize", notify);
    return () => window.removeEventListener("resize", notify);
}

function CardList({ children, loaded, loadMore }: { children: ReactNode; loaded: number; loadMore: LoadMoreState }) {
    const sentinelRef = useRef<HTMLDivElement>(null);
    useLoadMoreSentinel({
        sentinelRef,
        enabled: loadMore.hasNextPage && !loadMore.isFetchingNextPage,
        loadedCount: loaded,
        onLoadMore: loadMore.onLoadMore,
    });
    return (
        <div className="flex min-w-0 flex-col gap-2">
            {children}
            <LoadMoreStatus {...loadMore} loaded={loaded} sentinelRef={sentinelRef} className="rounded border bg-card [&_button]:min-h-11" />
        </div>
    );
}

export function PaymentSupplier({ name }: { name: string }) {
    return <span className="block w-28 2xl:w-36 whitespace-normal font-medium [overflow-wrap:anywhere]">{name}</span>;
}

export const paymentActionClass = "h-11 w-full border-primary/50 px-2 text-xs text-primary lg:h-9 lg:w-auto";

const noop = () => undefined;

/** The shared DataTable of the page lists: infinite (`loadMore`), no pager, no column toolbar, no saved layout. */
export function PaymentDataTable<TData>({ title, tableId, columns, data, getRowId, loadMore, renderCard }: {
    title: string;
    renderCard: (row: TData) => ReactNode;
    tableId: string;
    columns: ColumnDef<TData>[];
    data: TData[];
    getRowId: (row: TData) => string;
    loadMore: LoadMoreState;
}) {
    const narrow = useSyncExternalStore(subscribeToViewport, () => window.innerWidth < 1024, () => false);
    const cards = narrow ? (
        <CardList loaded={data.length} loadMore={loadMore}>
            {data.map((row) => (
                <article key={getRowId(row)} className="min-w-0 space-y-2 rounded-md border bg-card px-3 pb-3 text-xs [overflow-wrap:anywhere]">
                    {renderCard(row)}
                </article>
            ))}
        </CardList>
    ) : undefined;
    return (
        <div className="min-w-0 [&_td]:px-1.5 2xl:[&_td]:px-2 [&_td]:py-2 [&_td]:text-xs [&_td]:text-foreground [&_th]:px-2 max-2xl:[&_[data-column-grip]]:hidden max-2xl:[&_th]:tracking-normal max-2xl:[&_th>div]:-mx-1 [&_th]:py-2.5 [&_tbody]:bg-card [&_span.rounded-full]:px-1.5 [&_span.rounded-full]:text-[10px] [&_span.rounded-full]:font-semibold [&_span.rounded-full]:normal-case [&_span.rounded-full]:tracking-normal">
            <DataTable
                tableId={tableId}
                columns={columns}
                data={data}
                page={1}
                pageSize={Math.max(data.length, 1)}
                total={data.length}
                onPageChange={noop}
                onPageSizeChange={noop}
                getRowId={(row) => getRowId(row)}
                persistState={false}
                enableReorder={false}
                virtualize={false}
                showPagination={false}
                fitContent
                centerPins={{ left: ["po_number"], right: columns.some((column) => column.id === "actions") ? ["actions"] : [] }}
                loadMore={cards ? undefined : loadMore}
                alternateBody={cards}
                renderToolbar={() => (
                    <h2 className="bg-card px-3 py-2.5 text-sm font-bold" aria-live="polite">
                        {title} <span className="font-medium text-muted-foreground">({formatNumber(loadMore.total)})</span>
                    </h2>
                )}
            />
        </div>
    );
}
