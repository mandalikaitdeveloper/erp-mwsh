import { CircleAlert, RefreshCw } from "lucide-react";
import type { ResponsePurchaseTrackingEtaHistoryEntryDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { isTerminalTrackingError } from "../tracking-errors";
import { formatTrackingNumericDate } from "../tracking-format";
import { trackingEtaKindLabel, trackingEtaSourceLabel } from "../tracking.labels";
import { useTrackingEtaHistory } from "../use.tracking";

const EMPTY = "-";

/** "dd/MM/yyyy HH:mm" in Asia/Jakarta, the business clock of the ERP. */
const formatEventTime = (date: Date): string => {
    const parts = Object.fromEntries(
        new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jakarta", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
            .formatToParts(date)
            .map((part) => [part.type, part.value]),
    );
    return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`;
};

function EtaCell({ entry }: { entry: ResponsePurchaseTrackingEtaHistoryEntryDTO }) {
    const current = formatTrackingNumericDate(entry.eta_date);
    return <>{entry.previous_eta_date === null ? current : `${current} (dari ${formatTrackingNumericDate(entry.previous_eta_date)})`}</>;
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
                    {!terminal && <Button variant="outline" size="sm" disabled={query.isFetching} onClick={() => { void query.refetch({ cancelRefetch: false }); }}><RefreshCw className="size-4" />Coba lagi</Button>}
                </div>
            </div>
        );
    } else if (query.data === undefined) {
        body = <div role="status" aria-label="Memuat riwayat ETA" className="flex flex-col gap-2"><Skeleton className="h-8 w-full" /><Skeleton className="h-8 w-full" /></div>;
    } else if (entries.length === 0) {
        body = <p className="rounded-md border border-border bg-muted/50 p-4 text-sm text-muted-foreground">Belum ada ETA.</p>;
    } else {
        body = (
            <>
                <Table aria-label="Riwayat ETA" className="text-xs">
                    <TableHeader>
                        <TableRow><TableHead>Revisi</TableHead><TableHead>ETA</TableHead><TableHead>Sumber</TableHead><TableHead>Alasan</TableHead><TableHead>Pengguna</TableHead><TableHead>Waktu</TableHead></TableRow>
                    </TableHeader>
                    <TableBody>
                        {entries.map((entry, index) => (
                            <TableRow key={`${entry.kind}:${entry.revision_no ?? "-"}:${entry.created_at.toISOString()}:${index}`}>
                                <TableCell className="font-semibold">{trackingEtaKindLabel(entry.kind, entry.revision_no)}</TableCell>
                                <TableCell className="tabular-nums"><EtaCell entry={entry} /></TableCell>
                                <TableCell>{trackingEtaSourceLabel(entry.source, entry.shipment)}</TableCell>
                                <TableCell className="whitespace-normal break-words">{entry.reason ?? EMPTY}</TableCell>
                                <TableCell>{entry.actor_email ?? EMPTY}</TableCell>
                                <TableCell className="tabular-nums">{formatEventTime(entry.created_at)}</TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
                {query.isError && <p role="status" className="text-xs text-destructive">Halaman berikutnya gagal dimuat.</p>}
                {query.hasNextPage && (
                    <Button type="button" variant="outline" size="sm" className="w-fit" disabled={query.isFetchingNextPage} onClick={() => { void query.fetchNextPage(); }}>
                        {query.isFetchingNextPage ? "Memuat..." : "Muat lebih banyak"}
                    </Button>
                )}
            </>
        );
    }

    return (
        <div className="flex flex-col gap-2">
            <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Riwayat ETA</h3>
            {body}
        </div>
    );
}
