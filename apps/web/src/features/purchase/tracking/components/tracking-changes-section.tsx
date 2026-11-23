import { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { CircleAlert, RefreshCw } from "lucide-react";
import type { ResponsePurchaseTrackingChangeDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatWib } from "@/lib/utils";
import { useTrackingChanges } from "../use.tracking";
import { isTerminalTrackingError } from "../tracking-errors";
import { describeTrackingChange, type TrackingChangeLabels } from "../tracking-change";
import { TrackingDataTable } from "./tracking-data-table";
import { TrackingPager } from "./tracking-pager";
import { TrackingRefreshNotice } from "./tracking-refresh-notice";

const TAKE = 10;

export type TrackingChangesSectionProps = {
    poSlug: string;
    /** Names for the item and shipment slugs of the journal snapshots. */
    labels: TrackingChangeLabels;
};

export function TrackingChangesSection({ poSlug, labels }: TrackingChangesSectionProps) {
    const [page, setPage] = useState(1);
    const query = useTrackingChanges(poSlug, { page, take: TAKE });
    const totalPages = Math.max(1, Math.ceil((query.data?.total ?? 0) / TAKE));
    // A terminal error hides the cached journal; a temporary one keeps it.
    const terminal = query.isError && isTerminalTrackingError(query.error);

    const columns = useMemo<ColumnDef<ResponsePurchaseTrackingChangeDTO>[]>(
        () => [
            { id: "time", header: "Waktu", cell: ({ row }) => <span className="whitespace-nowrap text-xs tabular-nums">{formatWib(row.original.created_at)}</span> },
            {
                id: "actor",
                header: "Pengguna",
                cell: ({ row }) => (
                    <div className="text-xs">
                        {row.original.actor_email}
                        {row.original.act_as_target_email && <span className="block text-muted-foreground">Act-as: {row.original.act_as_target_email}</span>}
                    </div>
                ),
            },
            {
                id: "change",
                header: "Perubahan",
                cell: ({ row }) => {
                    const description = describeTrackingChange(row.original, labels);
                    return (
                        <div className="text-xs">
                            <span className="font-bold">{description.title}</span>
                            {description.subject && <div className="text-muted-foreground">{description.subject}</div>}
                            {description.lines.map((line) => <div key={line}>{line}</div>)}
                        </div>
                    );
                },
            },
            { id: "reason", header: "Alasan", cell: ({ row }) => <span className="whitespace-pre-wrap break-words text-xs">{row.original.reason ?? "—"}</span> },
        ],
        [labels],
    );

    return (
        <section aria-label="Riwayat Perubahan" className="flex flex-col gap-3">
            <Card className="rounded-md border-border shadow-none">
                <CardHeader><CardTitle className="text-sm font-bold text-foreground">Riwayat Perubahan</CardTitle></CardHeader>
                <CardContent className="flex flex-col gap-3">
            {query.isError && !terminal && query.data !== undefined && <TrackingRefreshNotice disabled={query.isFetching} onRetry={() => { void query.refetch({ cancelRefetch: false }); }} />}
            {terminal || (query.isError && query.data === undefined) ? (
                <div role="alert" className="flex items-start gap-3 rounded-md border border-destructive/25 bg-destructive/10 p-4 text-destructive">
                    <CircleAlert className="size-5 shrink-0" aria-hidden="true" />
                    <div className="flex flex-col items-start gap-2">
                        <p className="text-sm font-bold">{terminal ? "Riwayat perubahan tidak tersedia: PO tidak ditemukan atau akses dicabut" : "Riwayat perubahan gagal dimuat"}</p>
                        {!terminal && <Button variant="outline" size="sm" disabled={query.isFetching} onClick={() => { void query.refetch({ cancelRefetch: false }); }}><RefreshCw className="size-4" />Coba lagi</Button>}
                    </div>
                </div>
            ) : query.data === undefined ? (
                <div role="status" aria-label="Memuat riwayat perubahan" className="flex flex-col gap-2">
                    <Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" />
                </div>
            ) : query.data.total === 0 ? (
                <p className="rounded-md border border-border bg-muted/50 p-4 text-sm text-muted-foreground">Belum ada perubahan tercatat</p>
            ) : (
                <>
                    <TrackingDataTable tableId="purchase-tracking-changes" columns={columns} data={query.data.items} getRowId={(row) => row.id} />
                    <TrackingPager page={page} totalPages={totalPages} onPageChange={setPage} previousLabel="Perubahan sebelumnya" nextLabel="Perubahan berikutnya" />
                </>
            )}
                </CardContent>
            </Card>
        </section>
    );
}
