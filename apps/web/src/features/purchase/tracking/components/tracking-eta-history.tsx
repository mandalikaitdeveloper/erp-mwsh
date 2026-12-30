import { ChevronRight, CircleAlert, RefreshCw } from "lucide-react";
import type { ResponsePurchaseTrackingEtaHistoryEntryDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { formatWib } from "@/lib/utils";
import { isTerminalTrackingError } from "../tracking-errors";
import { formatTrackingDate } from "../tracking-format";
import { trackingEtaKindLabel, trackingEtaSourceLabel } from "../tracking.labels";
import { useTrackingEtaHistory } from "../use.tracking";

const EMPTY = "-";

function EtaCell({ entry }: { entry: ResponsePurchaseTrackingEtaHistoryEntryDTO }) {
    const current = formatTrackingDate(entry.eta_date);
    return <>{entry.previous_eta_date === null ? current : `${current} (dari ${formatTrackingDate(entry.previous_eta_date)})`}</>;
}

/** `Riwayat ETA` of one PO (PU4 BR7, BR8): oldest first, `Muat lebih banyak` for the next page. It has its own states (ui.md → ETA). */
export function TrackingEtaHistory({ poSlug }: { poSlug: string }) {
    const query = useTrackingEtaHistory(poSlug);
    const terminal = query.isError && isTerminalTrackingError(query.error);
    const entries = query.data?.pages.flatMap((page) => page.items) ?? [];

    let body;
    if (terminal || (query.isError && query.data === undefined)) {
        body = (
            <div role="alert" className="flex items-start gap-3 rounded-md border border-destructive/25 bg-destructive/10 p-4 text-destructive">
                <CircleAlert className="size-5 shrink-0" aria-hidden="true" />
                <div className="flex flex-col items-start gap-2">
                    <p className="text-sm font-bold">{terminal ? "Riwayat ETA tidak tersedia: PO tidak ditemukan atau akses dicabut." : "Riwayat ETA gagal dimuat."}</p>
                    {!terminal && <Button variant="outline" size="sm" className="h-11" disabled={query.isFetching} onClick={() => { void query.refetch({ cancelRefetch: false }); }}><RefreshCw className="size-4" />Coba lagi</Button>}
                </div>
            </div>
        );
    } else if (query.data === undefined) {
        body = <div role="status" aria-label="Memuat riwayat ETA" className="flex flex-col gap-2"><Skeleton className="h-8 w-full" /><Skeleton className="h-8 w-full" /></div>;
    } else if (entries.length === 0) {
        body = <p className="rounded-md border border-border bg-muted/50 p-4 text-sm text-muted-foreground">Belum ada ETA.</p>;
    } else {
        const total = query.data.pages[0]?.total ?? entries.length;
        const last = entries.at(-1);
        return (
            <Collapsible className="border-t">
                <h3>
                    <CollapsibleTrigger asChild>
                        <Button type="button" variant="ghost" className="group h-auto min-h-12 w-full flex-col items-start gap-1 rounded-none px-3 py-2 text-left text-primary whitespace-normal focus-visible:ring-inset focus-visible:ring-2 focus-visible:ring-primary sm:px-5 @[48rem]:flex-row @[48rem]:items-center @[48rem]:justify-between">
                            <span className="flex items-center gap-2">
                                <ChevronRight aria-hidden="true" className="group-data-[state=open]:rotate-90" />
                                Riwayat ETA <span className="rounded-full bg-muted px-2 py-0.5 text-xs">{total}</span>
                            </span>
                            <span className="text-xs font-normal text-muted-foreground">
                                {last && !query.hasNextPage && entries.length >= total
                                    ? <>{trackingEtaKindLabel(last.kind, last.revision_no)} · {formatWib(last.created_at)}</>
                                    : <>{entries.length} dari {total} catatan dimuat</>}
                            </span>
                        </Button>
                    </CollapsibleTrigger>
                </h3>
                <CollapsibleContent>
                    <ol aria-label="Riwayat ETA" className="divide-y border-t">
                        {entries.map((entry, index) => (
                            <li key={[entry.kind, entry.revision_no, entry.created_at.toISOString(), index].join(":")}>
                                <dl className="grid grid-cols-2 gap-3 p-3 text-xs font-medium tabular-nums [overflow-wrap:anywhere] sm:px-5 @[40rem]:grid-cols-3 @[65rem]:grid-cols-[1fr_1fr_1.4fr_1fr_1.6fr_1.2fr] [&_dt]:mb-1 [&_dt]:font-normal [&_dt]:text-muted-foreground">
                                    <div><dt>Revisi</dt><dd>{trackingEtaKindLabel(entry.kind, entry.revision_no)}</dd></div>
                                    <div><dt>ETA</dt><dd><EtaCell entry={entry} /></dd></div>
                                    <div><dt>Sumber</dt><dd>{trackingEtaSourceLabel(entry.source, entry.shipment)}</dd></div>
                                    <div><dt>Alasan</dt><dd>{entry.reason ?? EMPTY}</dd></div>
                                    <div className="col-span-2 @[40rem]:col-span-1"><dt>Pengguna</dt><dd>{entry.actor_email ?? EMPTY}</dd></div>
                                    <div><dt>Waktu</dt><dd>{formatWib(entry.created_at)}</dd></div>
                                </dl>
                            </li>
                        ))}
                    </ol>
                    {query.isError && <p role="status" className="px-3 text-xs text-destructive">Halaman berikutnya gagal dimuat.</p>}
                    {query.hasNextPage && (
                        <Button type="button" variant="outline" size="sm" className="mx-3 mb-3 h-11 sm:mx-5" disabled={query.isFetching} onClick={() => { void query.fetchNextPage(); }}>
                            {query.isFetchingNextPage ? "Memuat..." : "Muat lebih banyak"}
                        </Button>
                    )}
                </CollapsibleContent>
            </Collapsible>
        );
    }

    return (
        <div className="flex flex-col gap-2 border-t p-3 sm:px-5">
            <h3 className="text-sm font-semibold text-primary">Riwayat ETA</h3>
            {body}
        </div>
    );
}
