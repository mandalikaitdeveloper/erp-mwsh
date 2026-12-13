import type { ReactNode } from "react";
import { CircleAlert, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { isTerminalTrackingError } from "../tracking-errors";
import { TrackingRefreshNotice } from "./tracking-refresh-notice";

export type TrackingFeedStateProps = {
    /** The state of the infinite query that feeds the list. */
    feed: { isLoading: boolean; isError: boolean; error?: unknown; isFetching: boolean; refetch: () => Promise<unknown> };
    /** Rows loaded so far, over every page. */
    rowCount: number;
    /** Accessible name of the loading skeleton. */
    loadingLabel: string;
    /** Text of a failed first load (DS-G06: one text per case). */
    failedText: string;
    /** Text of a terminal error (401, 403, 404): the cached rows are hidden. */
    unavailableText: string;
    /** Text of an empty list. The caller picks it by the filter state. */
    emptyText: string;
    children: ReactNode;
};

/**
 * The shared states of the three infinite lists (production, history, delivery): a skeleton while the first page loads, a
 * terminal error that hides the rows, a failed first load with a retry, an empty text, and a retry notice above the rows
 * when a later read fails temporarily.
 */
export function TrackingFeedState({ feed, rowCount, loadingLabel, failedText, unavailableText, emptyText, children }: TrackingFeedStateProps) {
    const terminal = feed.isError && isTerminalTrackingError(feed.error);
    const retry = () => { void feed.refetch(); };
    if (terminal || (feed.isError && rowCount === 0)) {
        return (
            <div role="alert" className="flex items-start gap-3 rounded-md border border-destructive/25 bg-destructive/10 p-4 text-destructive">
                <CircleAlert className="size-5 shrink-0" aria-hidden="true" />
                <div className="flex flex-col items-start gap-2">
                    <p className="text-sm font-bold">{terminal ? unavailableText : failedText}</p>
                    {!terminal && (
                        <Button variant="outline" size="sm" disabled={feed.isFetching} onClick={retry}>
                            <RefreshCw className={`size-4 ${feed.isFetching ? "animate-spin" : ""}`} />Coba lagi
                        </Button>
                    )}
                </div>
            </div>
        );
    }
    if (feed.isLoading && rowCount === 0) {
        return (
            <div role="status" aria-label={loadingLabel} className="flex flex-col gap-2">
                {Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-10 w-full" />)}
            </div>
        );
    }
    if (rowCount === 0) return <p className="rounded-md border border-border bg-muted/50 p-4 text-sm text-muted-foreground">{emptyText}</p>;
    return (
        <div className="flex flex-col gap-3">
            {feed.isError && <TrackingRefreshNotice disabled={feed.isFetching} onRetry={retry} />}
            {children}
        </div>
    );
}
