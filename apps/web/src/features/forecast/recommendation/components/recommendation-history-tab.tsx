import { useState } from "react";
import { ChevronDown } from "lucide-react";
import type { QueryRecommendationUnitDTO, ResponseRecommendationHistoryRowDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatWib } from "@/lib/utils";
import { useRecommendationHistory } from "../use.recommendation";
import { HISTORY_EVENT_LABELS, HISTORY_UNKNOWN_UNIT_NOTE, RM_HISTORY_EVENT_LABELS, historyActor, historyChangeLines, historyNote, historyReference } from "./recommendation-history-text";
import { RecommendationPager, useLastValidPage } from "./recommendation-pager";

function HistoryEntry({ row }: { row: ResponseRecommendationHistoryRowDTO }) {
    const [showReason, setShowReason] = useState(false);
    const reference = historyReference(row);
    const note = historyNote(row);
    const draftAction = row.event === "DRAFT_PO_MERGED" || row.event === "DRAFT_PO_SPLIT" || row.event === "DRAFT_PO_SUPPLIER_CHANGED" || row.event === "DRAFT_PO_WO_RETURNED" || row.event === "DRAFT_PO_ADJUSTED";
    const changes = historyChangeLines(row.before, row.after, true);
    return (
        <li className="relative min-w-0 space-y-1 py-3 pl-5 text-xs [overflow-wrap:anywhere]">
            <span aria-hidden="true" className="absolute top-4 left-0 size-2 rounded-full bg-primary" />
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <span className="text-sm font-semibold">{RM_HISTORY_EVENT_LABELS[row.event]}</span>
                <span className="flex flex-wrap gap-x-2 text-muted-foreground">
                    <span>{historyActor(row)}</span>
                    <time dateTime={new Date(row.occurred_at).toISOString()}>{formatWib(row.occurred_at)}</time>
                </span>
            </div>
            {(reference || changes.length > 0) && (
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    {reference && <span className="text-muted-foreground">{reference}</span>}
                    {changes.map(line => <span key={line} className="font-medium text-primary tabular-nums">{line}</span>)}
                </div>
            )}
            {!row.unit_known && <p className="italic text-muted-foreground">{HISTORY_UNKNOWN_UNIT_NOTE}</p>}
            {note && (draftAction ? (
                <p className="whitespace-pre-wrap text-muted-foreground">{note}</p>
            ) : (
                <Collapsible open={showReason} onOpenChange={setShowReason}>
                    <CollapsibleTrigger asChild>
                        <Button type="button" variant="ghost" size="sm" className="group max-sm:h-11 px-0 text-xs text-primary">
                            {showReason ? "Tutup Alasan" : "Lihat Alasan"}
                            <ChevronDown className="group-data-[state=open]:rotate-180" />
                        </Button>
                    </CollapsibleTrigger>
                    <CollapsibleContent className="rounded-md bg-muted p-3 whitespace-pre-wrap">{note}</CollapsibleContent>
                </Collapsible>
            ))}
        </li>
    );
}

/** The tab "Riwayat": sign-off events, WO changes, and the lifecycle of the Draft POs, newest first (BR22, AC41, AC47, AC48). */
export function RecommendationHistoryTab({ unit, responsive }: { unit: QueryRecommendationUnitDTO; responsive?: boolean }) {
    const take = responsive ? 5 : 20;
    const [page, setPage] = useState(1);
    const query = useRecommendationHistory({ ...unit, page, take });
    const { pastEnd } = useLastValidPage(page, query.data?.total, take, setPage);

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
        return <p className="py-6 text-center text-sm font-medium text-foreground">{responsive ? "Belum ada perubahan" : "Belum ada riwayat"}</p>;
    }
    const pager = <RecommendationPager page={page} take={take} total={query.data.total} onPageChange={setPage} compact={responsive} />;
    if (responsive) {
        return (
            <>
                <p className="text-xs text-muted-foreground" aria-live="polite">
                    {(page - 1) * take + 1}–{(page - 1) * take + query.data.items.length} dari {query.data.total} aktivitas · Terbaru di atas
                </p>
                <ol className="divide-y">
                    {query.data.items.map(row => <HistoryEntry key={row.id} row={row} />)}
                </ol>
                {pager}
            </>
        );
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
                        const note = historyNote(row);
                        return (
                            <TableRow key={row.id}>
                                <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{formatWib(row.occurred_at)}</TableCell>
                                <TableCell className="font-medium">{HISTORY_EVENT_LABELS[row.event]}</TableCell>
                                <TableCell>{historyActor(row)}</TableCell>
                                <TableCell>
                                    <div className="flex flex-col gap-0.5 text-sm">
                                        {reference ? <span>{reference}</span> : null}
                                        {historyChangeLines(row.before, row.after).map((line) => <span key={line}>{line}</span>)}
                                        {note ? <span className="text-muted-foreground">{note}</span> : null}
                                        {row.unit_known ? null : <span className="text-xs italic text-muted-foreground">{HISTORY_UNKNOWN_UNIT_NOTE}</span>}
                                    </div>
                                </TableCell>
                            </TableRow>
                        );
                    })}
                </TableBody>
            </Table>
            {pager}
        </>
    );
}
