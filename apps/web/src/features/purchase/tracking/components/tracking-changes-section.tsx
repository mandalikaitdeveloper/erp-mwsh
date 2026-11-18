import { useState } from "react";
import { CircleAlert, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatWib } from "@/lib/utils";
import { useTrackingChanges } from "../use.tracking";
import { describeTrackingChange, type TrackingChangeLabels } from "../tracking-change";
import { TrackingPager } from "./tracking-pager";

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

    return (
        <section aria-label="Riwayat Perubahan" className="flex flex-col gap-3">
            <h2 className="text-sm font-bold text-foreground">Riwayat Perubahan</h2>
            {query.isError && query.data === undefined ? (
                <div role="alert" className="flex items-start gap-3 rounded-md border border-destructive/25 bg-destructive/10 p-4 text-destructive">
                    <CircleAlert className="size-5 shrink-0" aria-hidden="true" />
                    <div className="flex flex-col items-start gap-2">
                        <p className="text-sm font-bold">Riwayat perubahan gagal dimuat</p>
                        <Button variant="outline" size="sm" onClick={() => { void query.refetch(); }}><RefreshCw className="size-4" />Coba lagi</Button>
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
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Waktu</TableHead>
                                <TableHead>Pengguna</TableHead>
                                <TableHead>Perubahan</TableHead>
                                <TableHead>Alasan</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {query.data.items.map((change) => {
                                const description = describeTrackingChange(change, labels);
                                return (
                                    <TableRow key={change.id}>
                                        <TableCell className="whitespace-nowrap text-xs tabular-nums">{formatWib(change.created_at)}</TableCell>
                                        <TableCell className="text-xs">
                                            {change.actor_email}
                                            {change.act_as_target_email && <span className="block text-muted-foreground">Act-as: {change.act_as_target_email}</span>}
                                        </TableCell>
                                        <TableCell className="text-xs">
                                            <span className="font-bold">{description.title}</span>
                                            {description.subject && <div className="text-muted-foreground">{description.subject}</div>}
                                            {description.lines.map((line) => <div key={line}>{line}</div>)}
                                        </TableCell>
                                        <TableCell className="whitespace-pre-wrap break-words text-xs">{change.reason ?? "—"}</TableCell>
                                    </TableRow>
                                );
                            })}
                        </TableBody>
                    </Table>
                    <TrackingPager page={page} totalPages={totalPages} onPageChange={setPage} previousLabel="Perubahan sebelumnya" nextLabel="Perubahan berikutnya" />
                </>
            )}
        </section>
    );
}
