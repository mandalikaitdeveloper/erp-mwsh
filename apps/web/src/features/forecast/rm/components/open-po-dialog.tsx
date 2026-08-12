import { Link } from "@tanstack/react-router";
import { useQuery, skipToken } from "@tanstack/react-query";
import { ClipboardList } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatForecastPeriod, formatQty } from "@/features/forecast/components/period-label";
import { poQueries } from "@/features/purchase/po/po.queries";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";

type Props = {
    row: ResponseForecastRmDTO | null;
    canReadPurchasePo: boolean;
    onOpenChange: (open: boolean) => void;
};

export function OpenPoDialog({ row, canReadPurchasePo, onOpenChange }: Props) {
    const queryOptions = row ? poQueries.openByRm(row.rm_slug) : null;
    const query = useQuery({
        queryKey: queryOptions?.queryKey ?? ["purchase-po", "open-by-rm", "idle"],
        queryFn: row && canReadPurchasePo ? queryOptions?.queryFn : skipToken,
    });

    if (!row) return null;

    return (
        <Dialog open onOpenChange={onOpenChange}>
            <DialogContent className="max-w-4xl">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-info/10 p-2.5">
                        <ClipboardList className="size-5 text-info" />
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">Rincian Open PO</DialogTitle>
                        <DialogDescription className="text-[11px] text-muted-foreground">
                            {row.rm_name} · {row.rm_code ?? "Tanpa kode"}
                        </DialogDescription>
                    </div>
                </DialogHeader>

                {!canReadPurchasePo ? (
                    <p className="rounded-md border border-warning/25 bg-warning/10 p-3 text-sm text-warning">
                        Tidak memiliki akses Purchase PO.
                    </p>
                ) : query.isLoading ? (
                    <p className="text-sm text-muted-foreground">Memuat rincian Open PO...</p>
                ) : query.isError ? (
                    <p className="text-sm text-destructive">Gagal memuat rincian Open PO.</p>
                ) : query.data ? (
                    <div className="flex flex-col gap-4">
                        <div className="grid gap-2 sm:grid-cols-4">
                            <SummaryCard label="Total Open PO" value={formatQty(query.data.open_qty)} uom={query.data.rm.uom} />
                            <SummaryCard label="Ordered" value={formatQty(query.data.ordered_qty)} uom={query.data.rm.uom} />
                            <SummaryCard label="Received" value={formatQty(query.data.net_received_qty)} uom={query.data.rm.uom} />
                            <SummaryCard label="Cancelled" value={formatQty(query.data.cancelled_qty)} uom={query.data.rm.uom} />
                        </div>

                        {query.data.lines.length === 0 ? (
                            <p className="rounded-md border border-border bg-muted/50 p-4 text-sm text-muted-foreground">
                                Tidak ada PO terbuka untuk RM ini.
                            </p>
                        ) : (
                            <div className="overflow-x-auto rounded-md border border-border">
                                <table className="w-full border-collapse text-left text-xs">
                                    <thead className="bg-muted text-[9px] uppercase text-muted-foreground">
                                        <tr>
                                            <th className="border border-border p-2">PO</th>
                                            <th className="border border-border p-2">Bulan PO</th>
                                            <th className="border border-border p-2">Supplier</th>
                                            <th className="border border-border p-2">Status</th>
                                            <th className="border border-border p-2 text-right">Ordered</th>
                                            <th className="border border-border p-2 text-right">Received</th>
                                            <th className="border border-border p-2 text-right">Cancelled</th>
                                            <th className="border border-border p-2 text-right">Open</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {query.data.lines.map((line) => (
                                            <tr key={line.po_slug}>
                                                <td className="border border-border p-2">
                                                    <Link to="/purchase/po/$slug" params={{ slug: line.po_slug }} className="font-mono text-info hover:underline">
                                                        {line.po_number}
                                                    </Link>
                                                </td>
                                                <td className="border border-border p-2 text-muted-foreground">
                                                    {formatForecastPeriod(line.po_date.getMonth() + 1, line.po_date.getFullYear())}
                                                </td>
                                                <td className="border border-border p-2 text-foreground">{line.supplier.name}</td>
                                                <td className="border border-border p-2 font-mono text-[10px] text-muted-foreground">{line.status}</td>
                                                <QtyCell value={line.ordered_qty} uom={line.uom} />
                                                <QtyCell value={line.net_received_qty} uom={line.uom} />
                                                <QtyCell value={line.cancelled_qty} uom={line.uom} />
                                                <QtyCell value={line.open_qty} uom={line.uom} strong />
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                ) : null}
            </DialogContent>
        </Dialog>
    );
}

function SummaryCard({ label, value, uom }: { label: string; value: string; uom: string | null }) {
    return (
        <div className="rounded-md border border-border bg-muted/50 p-3">
            <p className="text-[9px] font-black uppercase text-muted-foreground">{label}</p>
            <p className="font-mono text-sm font-bold tabular-nums text-foreground">
                {value} {uom ?? ""}
            </p>
        </div>
    );
}

function QtyCell({ value, uom, strong = false }: { value: number; uom: string | null; strong?: boolean }) {
    return (
        <td className="border border-border p-2 text-right font-mono tabular-nums text-foreground">
            <span className={strong ? "font-bold text-info" : undefined}>{formatQty(value)}</span>
            {uom ? <span className="ml-1 text-[9px] text-muted-foreground">{uom}</span> : null}
        </td>
    );
}
