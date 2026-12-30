import { type ReactNode, useRef, useSyncExternalStore } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { LoadMoreStatus, type LoadMoreState } from "@/components/ui/table/load-more-status";
import { useLoadMoreSentinel } from "@/components/ui/table/use-load-more-sentinel";
import { formatNumber } from "@/lib/utils";
import { isTerminalTrackingError } from "../tracking-errors";
import type { TrackingListSearch } from "../tracking-search";
import { TrackingDataTable, type TrackingDataTableProps } from "./tracking-data-table";
import { TrackingFeedState, type TrackingFeedStateProps } from "./tracking-feed-state";
import { TrackingRefreshNotice } from "./tracking-refresh-notice";

function subscribeToViewport(notify: () => void) {
    window.addEventListener("resize", notify);
    return () => window.removeEventListener("resize", notify);
}

type TrackingResultsProps<T> = Pick<TrackingDataTableProps<T>, "tableId" | "columns" | "data" | "getRowId" | "centerPins">
    & Omit<TrackingFeedStateProps, "children" | "rowCount" | "feed"> & {
        feed: TrackingFeedStateProps["feed"] & {
            hasNextPage: boolean;
            isFetchingNextPage: boolean;
            fetchNextPage: () => Promise<unknown>;
        };
        title: string;
        total: number | undefined;
        controls?: ReactNode;
        summary?: (narrow: boolean) => ReactNode;
        renderCard: (row: T) => ReactNode;
    };

export function TrackingResults<T>({ feed, data, getRowId, columns, centerPins, tableId, title, total, summary, controls, renderCard, ...messages }: TrackingResultsProps<T>) {
    const narrow = useSyncExternalStore(subscribeToViewport, () => window.innerWidth < 1024, () => false);
    const terminal = feed.isError && isTerminalTrackingError(feed.error);
    const unavailable = terminal || data.length === 0;
    const loadMore = { total: total ?? 0, hasNextPage: feed.hasNextPage, isFetchingNextPage: feed.isFetchingNextPage, onLoadMore: () => void feed.fetchNextPage() };
    const alternateBody = unavailable ? (
        <TrackingFeedState feed={feed} rowCount={data.length} {...messages}>{null}</TrackingFeedState>
    ) : narrow ? (
        <ResultCards loaded={data.length} loadMore={loadMore}>
            {data.map((row) => (
                <article key={getRowId(row)} className="min-w-0 rounded-md border bg-card px-3 pb-2.5 text-xs [&_span.rounded-full]:max-w-full [&_span.rounded-full]:whitespace-normal [overflow-wrap:anywhere]">
                    {renderCard(row)}
                </article>
            ))}
        </ResultCards>
    ) : undefined;

    return (
        <div className="min-w-0 [&_td]:px-2 [&_td]:py-2 [&_td]:text-xs [&_td]:text-foreground [&_th]:px-2 [&_th]:py-2.5 [&_tbody]:bg-card [&_span.rounded-full]:text-[10px] [&_span.rounded-full]:font-semibold [&_span.rounded-full]:normal-case [&_span.rounded-full]:tracking-normal">
            {!terminal && summary?.(narrow)}
            <TrackingDataTable
                tableId={tableId}
                columns={columns}
                data={terminal ? [] : data}
                getRowId={getRowId}
                loadMore={loadMore}
                centerPins={centerPins}
                alternateBody={alternateBody}
                renderToolbar={(settings) => (
                    <>
                        <div className="flex flex-wrap items-center gap-2 bg-card px-3 py-2.5">
                            <h2 tabIndex={-1} data-tracking-focus-fallback className="mr-auto scroll-mt-4 text-sm font-bold max-sm:order-last" aria-live="polite">
                                {title}{" "}
                                {total !== undefined && !feed.isError && (
                                    <span className="font-medium text-muted-foreground">({formatNumber(total)})</span>
                                )}
                            </h2>
                            {controls}
                            {!narrow && <div className="[&_button]:h-9">{settings}</div>}
                        </div>
                        {!unavailable && feed.isError && <TrackingRefreshNotice disabled={feed.isFetching} onRetry={() => void feed.refetch()} />}
                    </>
                )}
            />
        </div>
    );
}

function ResultCards({ children, loaded, loadMore }: { children: ReactNode; loaded: number; loadMore: LoadMoreState }) {
    const sentinelRef = useRef<HTMLDivElement>(null);
    useLoadMoreSentinel({
        sentinelRef,
        enabled: loadMore.hasNextPage && !loadMore.isFetchingNextPage,
        loadedCount: loaded,
        onLoadMore: loadMore.onLoadMore,
    });

    return (
        <div className="flex flex-col gap-2.5">
            {children}
            <LoadMoreStatus {...loadMore} loaded={loaded} sentinelRef={sentinelRef} className="rounded border bg-card" />
        </div>
    );
}

type OrderLinkProps = {
    order: { slug: string; po_number?: string | null };
    search: TrackingListSearch;
};

export function TrackingCardLink({ order, search }: OrderLinkProps) {
    return (
        <Link className="flex min-h-11 items-center justify-between gap-2 font-bold text-primary hover:underline"
            to="/purchase/tracking/$poSlug" params={{ poSlug: order.slug }} search={search}>
            {order.po_number ?? order.slug}
            <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
        </Link>
    );
}
