import { useState } from "react";
import type { QueryRecommendationUnitDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatWib } from "@/lib/utils";
import { useRecommendationHistory } from "../use.recommendation";
import { HISTORY_EVENT_LABELS, HISTORY_UNKNOWN_UNIT_NOTE, historyChangeLines, historyReference } from "./recommendation-history-text";
import { RecommendationPager, useLastValidPage } from "./recommendation-pager";

const PAGE_SIZE = 20;

/** The tab "Riwayat": sign-off events, WO changes, and the lifecycle of the Draft POs, newest first (BR22, AC41, AC47, AC48). */
export function RecommendationHistoryTab({ unit }: { unit: QueryRecommendationUnitDTO }) {
    const [page, setPage] = useState(1);
    const query = useRecommendationHistory({ ...unit, page, take: PAGE_SIZE });
    const { pastEnd } = useLastValidPage(page, query.data?.total, PAGE_SIZE, setPage);

    if (query.isLoading || pastEnd) {
        return (
            <div aria-label="Memuat riwayat" aria-busy="true" className="flex flex-col gap-2">
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
            </div>
        );
    }
    if (query.isError || !query.data) {
        return (
            <Alert variant="destructive">
                <AlertDescription className="flex items-center justify-between gap-3">
                    <span>Riwayat tidak dapat dimuat</span>
                    <Button type="button" variant="outline" size="sm" onClick={() => void query.refetch()}>Coba Lagi</Button>
                </AlertDescription>
            </Alert>
        );
    }
    if (query.data.items.length === 0) {
        return <p className="py-6 text-center text-sm font-medium text-foreground">Belum ada riwayat</p>;
    }
    return (
        <>
            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead>Waktu</TableHead>
                        <TableHead>Peristiwa</TableHead>
                        <TableHead>Oleh</TableHead>
                        <TableHead>Keterangan</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {query.data.items.map((row) => {
                        const reference = historyReference(row);
                        // The sentence of a merge row names the main draft already; its note would print it twice.
                        const showNote = row.note && !(row.event === "DRAFT_PO_MERGED" && reference !== null && row.note.startsWith("Digabung ke "));
                        return (
                            <TableRow key={row.id}>
                                <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{formatWib(row.occurred_at)}</TableCell>
                                <TableCell className="font-medium">{HISTORY_EVENT_LABELS[row.event]}</TableCell>
                                <TableCell>{row.actor_name ?? row.actor_email}</TableCell>
                                <TableCell>
                                    <div className="flex flex-col gap-0.5 text-sm">
                                        {reference ? <span>{reference}</span> : null}
                                        {historyChangeLines(row.before, row.after).map((line) => <span key={line}>{line}</span>)}
                                        {showNote ? <span className="text-muted-foreground">{row.note}</span> : null}
                                        {row.unit_known ? null : <span className="text-xs italic text-muted-foreground">{HISTORY_UNKNOWN_UNIT_NOTE}</span>}
                                    </div>
                                </TableCell>
                            </TableRow>
                        );
                    })}
                </TableBody>
            </Table>
            <RecommendationPager page={page} take={PAGE_SIZE} total={query.data.total} onPageChange={setPage} />
        </>
    );
}
