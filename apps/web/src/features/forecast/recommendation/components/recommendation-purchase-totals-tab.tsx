import type { QueryRecommendationUnitDTO, ResponseRecommendationPurchaseTotalsRowDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatQuantity, formatWib } from "@/lib/utils";
import { useRecommendationPurchaseTotals } from "../use.recommendation";

/**
 * The cell "Status PO" of one WO (BR11, BR14, ui.md U15): linked to a PO with its numbers, adjusted at the next approve,
 * or returned by Purchase with the reason, the actor, and the time. No state shows an empty cell.
 */
function PoStateCell({ row }: { row: ResponseRecommendationPurchaseTotalsRowDTO }) {
    if (row.po_state === "LINKED") {
        const numbers = row.linked_po_numbers ?? [];
        return <span>Terhubung ke PO{numbers.length > 0 && <span className="block font-mono text-xs text-muted-foreground">{numbers.join(", ")}</span>}</span>;
    }
    if (row.po_state === "DRAFT_ADJUST") return <span>Draft PO akan disesuaikan</span>;
    if (row.po_state === "RETURNED" && row.returned) {
        return (
            <span>
                Dikembalikan Purchase
                <span className="block text-xs text-muted-foreground">{row.returned.reason}</span>
                <span className="block text-xs text-muted-foreground">{row.returned.actor_name}, {formatWib(row.returned.at)}</span>
            </span>
        );
    }
    return null;
}

function woStatus(status: string) {
    if (status === "APPROVED") return "Disetujui";
    if (status === "DRAFT") return "Draft";
    return status;
}

/** The tab "Total Pembelian": one row per WO of the unit that is APPROVED or holds an allocation, 20 rows a page (BR18, AC33). */
export function RecommendationPurchaseTotalsTab({ unit, responsive }: { responsive?: boolean; unit: QueryRecommendationUnitDTO }) {
    const query = useRecommendationPurchaseTotals(unit);

    if (query.isLoading) {
        return (
            <div aria-label={responsive ? "Memuat Pembelian per WO" : "Memuat Total Pembelian"} aria-busy="true" className="flex flex-col gap-2">
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
            </div>
        );
    }
    if (query.isError || !query.data) {
        return (
            <Alert variant="destructive">
                <AlertDescription className="flex items-center justify-between gap-3">
                    <span>{responsive ? "Pembelian per WO" : "Total Pembelian"} tidak dapat dimuat</span>
                    <Button type="button" variant="outline" size="sm" onClick={() => void query.refetch()}>Coba Lagi</Button>
                </AlertDescription>
            </Alert>
        );
    }
    const rows = query.data.pages.flatMap((page) => page.items);
    if (rows.length === 0) {
        return <p className="py-6 text-center text-sm font-medium text-foreground">{responsive ? "Belum ada WO yang disetujui atau masuk PO" : "Belum ada WO yang disetujui atau dialokasikan"}</p>;
    }
    // The summary counts the whole unit, so every page carries the same values; the first page is the freshest read of them.
    const summary = query.data.pages[0]?.summary;
    return (
        <div className="flex flex-col gap-3">
            {summary && (
                <p className="text-sm text-muted-foreground">
                    <span className="font-medium text-foreground">{summary.wo_count} WO</span>
                    {responsive
                        ? ` · ${summary.fully_allocated_count} seluruhnya masuk PO · ${summary.open_count} masih ada sisa`
                        : ` · ${summary.fully_allocated_count} teralokasi penuh · ${summary.open_count} masih terbuka`}
                </p>
            )}
            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead>WO</TableHead>
                        <TableHead>Item</TableHead>
                        <TableHead>Status WO</TableHead>
                        <TableHead className="text-right">{responsive ? "Kebutuhan" : "Qty"}</TableHead>
                        <TableHead className="text-right">{responsive ? "Masuk PO" : "Dialokasikan"}</TableHead>
                        <TableHead className="text-right">Sisa</TableHead>
                        <TableHead>Satuan</TableHead>
                        <TableHead>Status PO</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {rows.map((row) => (
                        <TableRow key={row.work_order_id}>
                            <TableCell className="tabular-nums">{row.work_order_id}</TableCell>
                            <TableCell>
                                <span className="font-mono text-xs">{row.sku}</span>
                                <span className="block text-sm">{row.name}</span>
                            </TableCell>
                            <TableCell>{responsive ? woStatus(row.status) : row.status}</TableCell>
                            <TableCell className="text-right tabular-nums">{formatQuantity(row.quantity)}</TableCell>
                            <TableCell className="text-right tabular-nums">{formatQuantity(row.allocated_qty)}</TableCell>
                            <TableCell className="text-right tabular-nums">{formatQuantity(row.remaining_qty)}</TableCell>
                            <TableCell>{row.unit_name}</TableCell>
                            <TableCell><PoStateCell row={row} /></TableCell>
                        </TableRow>
                    ))}
                </TableBody>
            </Table>
            {query.hasNextPage && (
                <Button type="button" variant="outline" size="sm" className="self-center" disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
                    {responsive ? "Lihat WO Lainnya" : "Muat lebih banyak"}
                </Button>
            )}
        </div>
    );
}
