import { useState } from "react";
import { ChevronLeft, ChevronRight, CircleAlert, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useTrackingChanges } from "../use.tracking";
import { describeTrackingChange } from "../tracking-change";
import { formatTrackingDateTime } from "../tracking-format";

const TAKE = 10;

export function TrackingChangesSection({ poSlug }: { poSlug: string }) {
    const [page, setPage] = useState(1);
    const query = useTrackingChanges(poSlug, { page, take: TAKE });
    const totalPages = Math.max(1, Math.ceil((query.data?.total ?? 0) / TAKE));

    return (
        <section aria-label="Riwayat Perubahan" className="flex flex-col gap-3">
            <h2 className="text-sm font-bold text-foreground">Riwayat Perubahan</h2>
            {query.isError ? (
                <div role="alert" className="flex items-start gap-3 rounded-md border border-destructive/25 bg-destructive/10 p-4 text-destructive">
                    <CircleAlert className="size-5 shrink-0" aria-hidden="true" />
                    <div className="flex flex-col items-start gap-2">
                        <p className="text-sm font-bold">Riwayat perubahan gagal dimuat</p>
                        <Button variant="outline" size="sm" onClick={() => { void query.refetch(); }}><RefreshCw className="size-4" />Coba lagi</Button>
                    </div>
                </div>
            ) : query.isPending ? (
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
                                const description = describeTrackingChange(change);
                                return (
                                    <TableRow key={change.id}>
                                        <TableCell className="whitespace-nowrap text-xs tabular-nums">{formatTrackingDateTime(change.created_at)}</TableCell>
                                        <TableCell className="text-xs">
                                            {change.actor_email}
                                            {change.act_as_target_email && <span className="block text-muted-foreground">Act-as: {change.act_as_target_email}</span>}
                                        </TableCell>
                                        <TableCell className="text-xs">
                                            <span className="font-bold">{description.title}</span>
                                            {description.lines.map((line) => <div key={line}>{line}</div>)}
                                        </TableCell>
                                        <TableCell className="whitespace-pre-wrap break-words text-xs">{change.reason ?? "—"}</TableCell>
                                    </TableRow>
                                );
                            })}
                        </TableBody>
                    </Table>
                    <div className="flex items-center justify-between gap-3">
                        <span className="text-xs text-muted-foreground tabular-nums">Halaman {page} dari {totalPages}</span>
                        <div className="flex items-center gap-1.5">
                            <Button variant="outline" size="sm" aria-label="Perubahan sebelumnya" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft className="size-4" /></Button>
                            <Button variant="outline" size="sm" aria-label="Perubahan berikutnya" disabled={page >= totalPages} onClick={() => setPage(page + 1)}><ChevronRight className="size-4" /></Button>
                        </div>
                    </div>
                </>
            )}
        </section>
    );
}
