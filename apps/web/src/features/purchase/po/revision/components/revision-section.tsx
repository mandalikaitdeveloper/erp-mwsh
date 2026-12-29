import type { ResponsePurchaseOrderRevisionDTO } from "@erp/shared/purchase/po/revision/revision.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusPill } from "@/components/ui/status-pill";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatWib } from "@/lib/utils";
import { PURCHASE_ORDER_REVISION_STATUS_LABELS, PURCHASE_ORDER_REVISION_STATUS_STYLES, PURCHASE_ORDER_REVISION_TYPE_LABELS } from "../revision.labels";

interface RevisionSectionProps {
    /** The rows of `GET …/revisions`, newest first. */
    rows: ResponsePurchaseOrderRevisionDTO[] | undefined;
    isLoading: boolean;
    isError: boolean;
    onRetry: () => void;
    onView: (revisionSlug: string) => void;
}

const COLUMNS = ["Rev", "Jenis", "Status", "Alasan", "Diajukan", "Diputuskan", "Perbandingan"] as const;

const actorText = (name: string | null, account: string | null, at: Date | null): string => {
    if (account === null || at === null) return "–";
    return `${name ?? account} · ${formatWib(at)}`;
};

/** A returned or withdrawn row shows the reason of the close under its own reason (BR21, BR29). */
function ReasonCell({ row }: { row: ResponsePurchaseOrderRevisionDTO }) {
    return (
        <div className="flex flex-col gap-0.5">
            <span>{row.reason}</span>
            {row.close_reason !== null && <span className="text-muted-foreground">{row.close_reason}</span>}
        </div>
    );
}

/**
 * The detail section "Revisi PO" (BR19, ui.md → PO detail): one row per revision. Hidden when the PO has no revision; the parent
 * passes `rows` from the read hook. Loading and error keep the heading so the section does not jump (FU04).
 */
export function RevisionSection({ rows, isLoading, isError, onRetry, onView }: RevisionSectionProps) {
    if (!isLoading && !isError && (rows === undefined || rows.length === 0)) return null;
    return (
        <Card className="rounded-md border-border shadow-none">
            <CardHeader>
                <CardTitle className="text-sm font-bold"><h2>Revisi PO</h2></CardTitle>
            </CardHeader>
            <CardContent>
                {isLoading && (
                    <div data-testid="revision-section-loading" className="flex flex-col gap-2">
                        <Skeleton className="h-8 w-full" />
                        <Skeleton className="h-8 w-full" />
                    </div>
                )}
                {isError && (
                    <Alert variant="destructive">
                        <AlertDescription className="flex items-center justify-between gap-2">
                            <span>Revisi PO gagal dimuat</span>
                            <Button type="button" variant="outline" size="sm" onClick={onRetry}>Coba Lagi</Button>
                        </AlertDescription>
                    </Alert>
                )}
                {!isLoading && !isError && rows !== undefined && (
                    <Table>
                        <TableHeader>
                            <TableRow>{COLUMNS.map((column) => <TableHead key={column}>{column}</TableHead>)}</TableRow>
                        </TableHeader>
                        <TableBody>
                            {rows.map((row) => (
                                <TableRow key={row.slug}>
                                    <TableCell className="tabular-nums">{row.revision_no === null ? "–" : `Rev ${row.revision_no}`}</TableCell>
                                    <TableCell>{PURCHASE_ORDER_REVISION_TYPE_LABELS[row.type]}</TableCell>
                                    <TableCell>
                                        <StatusPill className={PURCHASE_ORDER_REVISION_STATUS_STYLES[row.status]}>{PURCHASE_ORDER_REVISION_STATUS_LABELS[row.status]}</StatusPill>
                                    </TableCell>
                                    <TableCell className="whitespace-normal text-xs"><ReasonCell row={row} /></TableCell>
                                    <TableCell className="text-xs">{actorText(row.requested_by_name, row.requested_by, row.requested_at)}</TableCell>
                                    <TableCell className="text-xs">{actorText(row.decided_by_name, row.decided_by, row.decided_at)}</TableCell>
                                    <TableCell>
                                        <Button type="button" variant="link" size="sm" onClick={() => onView(row.slug)}>Lihat</Button>
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                )}
            </CardContent>
        </Card>
    );
}
