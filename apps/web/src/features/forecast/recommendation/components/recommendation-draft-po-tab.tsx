import { DRAFT_WITHOUT_NUMBER_LABEL } from "./recommendation-history-text";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import type { QueryRecommendationUnitDTO, ResponseRecommendationDraftPoDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { usePermissions } from "@/features/auth/use.permissions";
import { PRIORITY_LABELS, RM_PRIORITY_LABELS } from "@/features/forecast/rm/components/priority-labels";
import { PURCHASE_ORDER_STATUS_LABELS } from "@/features/purchase/po/po.labels";
import { formatQuantity } from "@/lib/utils";
import { useRecommendationDraftPos } from "../use.recommendation";
import { PO_READ_KEY } from "./po-read-key";
import { RecommendationPager, useLastValidPage } from "./recommendation-pager";

const PAGE_SIZE = 20;

/** The PO cell: a link when the user holds the read key of the PO category of the row, plain text otherwise (PK5, ui.md:126). */
function PoCell({ row, canRead }: { row: ResponseRecommendationDraftPoDTO; canRead: boolean }) {
    const label = row.po_number ?? DRAFT_WITHOUT_NUMBER_LABEL;
    if (!canRead) return <span>{label}</span>;
    return <Link to="/purchase/po/$slug" params={{ slug: row.po_slug }} className="font-semibold text-primary hover:underline">{label}</Link>;
}

/** The tab "Draft PO per WO": one row for each allocation of the unit (BR22, AC29, AC57). The Priority is the snapshot of the allocation (AC15c). */
export function RecommendationDraftPoTab({ unit, responsive }: { responsive?: boolean; unit: QueryRecommendationUnitDTO }) {
    const [page, setPage] = useState(1);
    const query = useRecommendationDraftPos({ ...unit, page, take: PAGE_SIZE });
    const { has } = usePermissions();
    const { pastEnd } = useLastValidPage(page, query.data?.total, PAGE_SIZE, setPage);

    if (query.isLoading || pastEnd) {
        return (
            <div aria-label={responsive ? "Memuat rincian PO" : "Memuat Draft PO"} aria-busy="true" className="flex flex-col gap-2">
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
            </div>
        );
    }
    if (query.isError || !query.data) {
        return (
            <Alert variant="destructive">
                <AlertDescription className="flex items-center justify-between gap-3">
                    <span>{responsive ? "Rincian PO" : "Draft PO"} tidak dapat dimuat</span>
                    <Button type="button" variant="outline" size="sm" onClick={() => void query.refetch()}>Coba Lagi</Button>
                </AlertDescription>
            </Alert>
        );
    }
    if (query.data.items.length === 0) {
        return (
            <div className="flex flex-col items-center gap-1 py-6 text-center">
                <p className="text-sm font-medium text-foreground">{responsive ? "Belum ada PO" : "Belum ada Draft PO"}</p>
                <p className="text-xs text-muted-foreground">Draft PO dibuat saat Manager SC menyetujui</p>
            </div>
        );
    }
    return (
        <>
            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead>WO</TableHead>
                        <TableHead>Item</TableHead>
                        <TableHead className="text-right">{responsive ? "Kebutuhan WO" : "Qty"}</TableHead>
                        <TableHead>{responsive ? "Prioritas" : "Priority"}</TableHead>
                        <TableHead className="text-right">{responsive ? "Jumlah di PO" : "Dialokasikan"}</TableHead>
                        <TableHead>PO</TableHead>
                        <TableHead>Supplier</TableHead>
                        <TableHead>Status PO</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {query.data.items.map((row) => (
                        <TableRow key={`${row.work_order_id}-${row.po_slug}`}>
                            <TableCell className="tabular-nums">{row.work_order_id}</TableCell>
                            <TableCell>
                                <span className="font-mono text-xs">{row.sku}</span>
                                <span className="block text-sm">{row.name}</span>
                            </TableCell>
                            <TableCell className="text-right tabular-nums">{formatQuantity(row.quantity)}</TableCell>
                            <TableCell>{(responsive ? RM_PRIORITY_LABELS : PRIORITY_LABELS)[row.work_order_priority]}</TableCell>
                            <TableCell className="text-right tabular-nums">{formatQuantity(row.allocated_qty)}</TableCell>
                            <TableCell><PoCell row={row} canRead={has(PO_READ_KEY[row.po_category])} /></TableCell>
                            <TableCell>{row.supplier_name}</TableCell>
                            <TableCell>{PURCHASE_ORDER_STATUS_LABELS[row.po_status]}</TableCell>
                        </TableRow>
                    ))}
                </TableBody>
            </Table>
            <RecommendationPager page={page} take={PAGE_SIZE} total={query.data.total} onPageChange={setPage} compact={responsive} />
        </>
    );
}
