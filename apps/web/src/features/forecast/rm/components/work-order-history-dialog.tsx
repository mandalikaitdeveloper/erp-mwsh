import { useEffect, useState } from "react";
import { History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { formatForecastPeriod } from "@/features/forecast/components/period-label";
import { formatRmQuantity } from "../recommendation-state";
import { PRIORITY_LABELS } from "./priority-labels";
import { useForecastRmWorkOrderHistory } from "../use.rm";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import type { ResponseRmWorkOrderHistoryDTO } from "@erp/shared/forecast/rm/work-order.schema";

const TAKE = 20;

function formatTimestamp(value: Date | string): string {
    const d = typeof value === "string" ? new Date(value) : value;
    return d.toLocaleString("id-ID", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    });
}

function HistoryBadge({ type }: { type: ResponseRmWorkOrderHistoryDTO["type"] }) {
    switch (type) {
        case "CREATED":
            return <Badge variant="outline" className="border-primary/40 text-primary">Dibuat</Badge>;
        case "QUANTITY_UPDATED":
            return <Badge variant="outline">Kuantitas Diubah</Badge>;
        case "APPROVED":
            return <Badge variant="default" className="bg-success text-success-foreground hover:bg-success/90">Disetujui</Badge>;
        case "RESET":
            return <Badge variant="destructive">Direset</Badge>;
        case "CORRECTION_UPDATED":
            return <Badge variant="outline" className="border-warning/25 text-warning">Koreksi Diperbarui</Badge>;
        case "CORRECTION_CLEARED":
            return <Badge variant="outline" className="text-muted-foreground">Koreksi Dihapus</Badge>;
        case "PO_ALLOCATED":
            return <Badge variant="default">Alokasi PO</Badge>;
        case "PRIORITY_UPDATED":
            return <Badge variant="outline">Priority Diubah</Badge>;
        default:
            return <Badge variant="secondary">{type}</Badge>;
    }
}

function HistoryEventContent({ item }: { item: ResponseRmWorkOrderHistoryDTO }) {
    switch (item.type) {
        case "CREATED":
            return (
                <p className="text-xs text-foreground">
                    Kuantitas awal: <span className="font-bold tabular-nums">{formatRmQuantity(item.after.quantity ?? 0)}</span>
                </p>
            );
        case "QUANTITY_UPDATED": {
            const revertedToDraft = item.before?.status === "APPROVED" && item.after.status === "DRAFT";
            return (
                <div className="space-y-1">
                    <p className="text-xs text-foreground">
                        Kuantitas:{" "}
                        <span className="tabular-nums text-muted-foreground line-through">
                            {formatRmQuantity(item.before?.quantity ?? 0)}
                        </span>{" "}
                        →{" "}
                        <span className="font-bold tabular-nums text-foreground">
                            {formatRmQuantity(item.after.quantity ?? 0)}
                        </span>
                    </p>
                    {revertedToDraft && (
                        <p className="text-[11px] font-medium text-warning">
                            Status kembali ke DRAFT (perlu persetujuan ulang)
                        </p>
                    )}
                </div>
            );
        }
        case "APPROVED":
            return (
                <div className="space-y-0.5 text-xs text-foreground">
                    <p>Status: <span className="font-semibold text-success">APPROVED</span> (Versi {item.after.version ?? 1})</p>
                    {item.after.approved_by && (
                        <p className="text-[11px] text-muted-foreground">Oleh: {item.after.approved_by}</p>
                    )}
                </div>
            );
        case "RESET":
            return (
                <p className="text-xs text-muted-foreground">
                    Work Order direset / dihapus
                </p>
            );
        case "CORRECTION_UPDATED":
            return (
                <p className="text-xs text-foreground">
                    Usulan kuantitas koreksi:{" "}
                    <span className="font-bold tabular-nums">
                        {item.after.quantity !== null && item.after.quantity !== undefined
                            ? formatRmQuantity(item.after.quantity)
                            : "—"}
                    </span>
                </p>
            );
        case "CORRECTION_CLEARED":
            return (
                <p className="text-xs text-muted-foreground">
                    Usulan koreksi rekomendasi dibersihkan
                </p>
            );
        case "PRIORITY_UPDATED":
            // One text node, so the line reads and tests as one string (ui.md:143).
            return (
                <p className="text-xs text-foreground">
                    {`Priority: ${item.before?.priority ? PRIORITY_LABELS[item.before.priority] : "–"} → ${item.after.priority ? PRIORITY_LABELS[item.after.priority] : "–"}`}
                </p>
            );
        case "PO_ALLOCATED":
            return (
                <div className="space-y-0.5 text-xs text-foreground">
                    <p>
                        PO: <span className="font-semibold">{item.after.po_slug ?? "-"}</span>
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                        Alokasi: <span className="font-bold tabular-nums text-foreground">{item.after.allocated_qty ? formatRmQuantity(item.after.allocated_qty) : "-"}</span>
                    </p>
                </div>
            );
        default:
            return null;
    }
}

export function WorkOrderHistoryDialog({
    row,
    month,
    year,
    onOpenChange,
}: {
    row: ResponseForecastRmDTO | null;
    month: number;
    year: number;
    onOpenChange: (open: boolean) => void;
}) {
    const [page, setPage] = useState(1);

    useEffect(() => {
        setPage(1);
    }, [row?.item_id, month, year]);

    const historyQuery = useForecastRmWorkOrderHistory(
        row?.item_id ?? "",
        { month, year, page, take: TAKE },
        Boolean(row),
    );

    if (!row) return null;

    const total = historyQuery.data?.total ?? 0;
    const items = historyQuery.data?.items ?? [];
    const lastPage = Math.max(1, Math.ceil(total / TAKE));

    return (
        <Dialog open onOpenChange={onOpenChange}>
            <DialogContent className="max-w-2xl">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-primary/10 p-2.5">
                        <History className="size-5 text-primary" />
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">
                            Riwayat Work Order — {row.name}
                        </DialogTitle>
                        <DialogDescription className="text-xs text-muted-foreground">
                            SKU {row.sku} · Periode {formatForecastPeriod(month, year)} · {total} Catatan
                        </DialogDescription>
                    </div>
                </DialogHeader>

                <div className="max-h-[60vh] overflow-y-auto pr-1">
                    {historyQuery.isLoading ? (
                        <p className="py-8 text-center text-sm text-muted-foreground">Memuat riwayat…</p>
                    ) : historyQuery.isError ? (
                        <p className="py-8 text-center text-sm text-destructive">Gagal memuat riwayat Work Order.</p>
                    ) : items.length === 0 ? (
                        <p className="py-8 text-center text-sm text-muted-foreground">
                            Belum ada riwayat perubahan untuk periode ini.
                        </p>
                    ) : (
                        <div className="relative border-l border-border/80 pl-4 ml-3 space-y-4 my-2">
                            {items.map((item) => (
                                <div key={item.id} className="relative group">
                                    {/* Timeline dot */}
                                    <div className="absolute -left-[21px] top-1.5 size-2.5 rounded-full border-2 border-background bg-primary" />

                                    <div className="rounded-md border border-border bg-card p-3 shadow-none space-y-2">
                                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                            <div className="flex items-center gap-2">
                                                <HistoryBadge type={item.type} />
                                                <span className="font-medium text-foreground">{item.created_by}</span>
                                            </div>
                                            <span className="text-[11px] text-muted-foreground tabular-nums">
                                                {formatTimestamp(item.created_at)}
                                            </span>
                                        </div>

                                        <HistoryEventContent item={item} />

                                        {(item.reason || item.after.reason) && (
                                            <div className="rounded bg-muted/50 p-2 text-[11px] text-muted-foreground">
                                                <span className="font-semibold text-foreground">Alasan: </span>
                                                <span className="italic">{item.reason ?? item.after.reason}</span>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                {lastPage > 1 && (
                    <div className="flex items-center justify-between pt-2 border-t border-border">
                        <span className="text-[11px] font-semibold text-muted-foreground">
                            Halaman {page} dari {lastPage}
                        </span>
                        <div className="flex items-center gap-2">
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={page <= 1}
                                onClick={() => setPage((current) => Math.max(1, current - 1))}
                            >
                                Sebelumnya
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={page >= lastPage}
                                onClick={() => setPage((current) => Math.min(lastPage, current + 1))}
                            >
                                Berikutnya
                            </Button>
                        </div>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}
