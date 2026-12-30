import { useRef, useState } from "react";
import { CircleAlert, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TrackingSectionCard } from "./tracking-section-card";
import { Skeleton } from "@/components/ui/skeleton";
import { useTrackingChanges } from "../use.tracking";
import { isTerminalTrackingError } from "../tracking-errors";
import type { TrackingChangeLabels } from "../tracking-change";
import { ALL_CHANGE_TYPES, ChangeTypeMenu, TrackingChangePreview, type ChangeType } from "./tracking-change-preview";
import { TrackingPager } from "./tracking-pager";
import { TrackingRefreshNotice } from "./tracking-refresh-notice";

const TAKE = 10;

export type TrackingChangesSectionProps = {
    poSlug: string;
    /** Names for the item and shipment slugs of the journal snapshots. */
    labels: TrackingChangeLabels;
};

export function TrackingChangesSection(props: TrackingChangesSectionProps) {
    return <ChangeJournal key={props.poSlug} {...props} />;
}

function ChangeJournal({ poSlug, labels }: TrackingChangesSectionProps) {
    const [page, setPage] = useState(1);
    const [selected, setSelected] = useState<ChangeType>(ALL_CHANGE_TYPES);
    const heading = useRef<HTMLSpanElement>(null);
    const query = useTrackingChanges(poSlug, { page, take: TAKE });
    const totalPages = Math.max(1, Math.ceil((query.data?.total ?? 0) / TAKE));
    // A terminal error hides the cached journal; a temporary one keeps it.
    const terminal = query.isError && isTerminalTrackingError(query.error);

    const data = terminal ? undefined : query.data;
    const paged = totalPages > 1;

    function changePage(next: number) {
        heading.current?.focus({ preventScroll: true });
        heading.current?.closest("section")?.scrollIntoView?.({ block: "start" });
        setPage(next);
    }

    return (
        <TrackingSectionCard
            label={
                <span ref={heading} tabIndex={-1} className="flex flex-wrap items-center gap-2 outline-offset-2 focus-visible:outline-2 focus-visible:outline-primary max-[360px]:gap-1 max-[360px]:text-sm">
                    Riwayat Perubahan{" "}
                    {data && data.total > 0 && (
                        <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-primary">
                            {data.total}{" "}<span className="max-[500px]:sr-only">aktivitas</span>
                        </span>
                    )}
                </span>
            }
            action={data && data.total > 0 && (
                <ChangeTypeMenu changes={data.items} paged={paged} selected={selected} onSelect={setSelected} />
            )}
            compact
            contentClassName="min-w-0 px-0 [&>[role=alert]]:m-3"
        >
            {query.isError && !terminal && query.data !== undefined && <TrackingRefreshNotice disabled={query.isFetching} onRetry={() => { void query.refetch({ cancelRefetch: false }); }} />}
            {terminal || (query.isError && query.data === undefined) ? (
                <div role="alert" className="flex items-start gap-3 rounded-md border border-destructive/25 bg-destructive/10 p-4 text-destructive">
                    <CircleAlert className="size-5 shrink-0" aria-hidden="true" />
                    <div className="flex flex-col items-start gap-2">
                        <p className="text-sm font-bold">{terminal ? "Riwayat perubahan tidak tersedia: PO tidak ditemukan atau akses dicabut" : "Riwayat perubahan gagal dimuat"}</p>
                        {!terminal && <Button variant="outline" size="sm" className="h-11" disabled={query.isFetching} onClick={() => { void query.refetch({ cancelRefetch: false }); }}><RefreshCw className="size-4" />Coba lagi</Button>}
                    </div>
                </div>
            ) : query.data === undefined ? (
                <div role="status" aria-label="Memuat riwayat perubahan" className="flex flex-col gap-2 p-4">
                    <Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" />
                </div>
            ) : query.data.total === 0 ? (
                <p className="p-4 text-sm text-muted-foreground">Belum ada perubahan tercatat</p>
            ) : (
                <>
                    <TrackingChangePreview key={page + selected} changes={query.data.items} labels={labels} selected={selected} paged={paged} />
                    {paged && (
                        <div className="border-t px-3 py-2 sm:px-5 [&_button]:size-11">
                            <TrackingPager page={page} totalPages={totalPages} onPageChange={changePage} previousLabel="Perubahan sebelumnya" nextLabel="Perubahan berikutnya" />
                        </div>
                    )}
                </>
            )}
        </TrackingSectionCard>
    );
}
