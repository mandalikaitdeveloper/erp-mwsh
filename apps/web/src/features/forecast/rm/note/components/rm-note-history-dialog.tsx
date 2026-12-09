import { useEffect, useState } from "react";
import { History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatForecastPeriod } from "@/features/forecast/components/period-label";
import { useRmNoteHistory } from "../use.rm-note";
import { formatNoteTime, revisionAction } from "./rm-note-format";

const TAKE = 20;

// Dialog "Riwayat Catatan": every month and every revision of one item, newest first, paged (ui.md, D10).
interface Props {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    itemId: string;
    sku: string;
    name: string;
    period: { month: number; year: number };
}

export function RmNoteHistoryDialog({ open, onOpenChange, itemId, sku, name, period }: Props) {
    const [page, setPage] = useState(1);
    const [scope, setScope] = useState<"ALL" | "PERIOD">("ALL");
    useEffect(() => { if (open) { setPage(1); setScope("ALL"); } }, [open]);
    const query = { page, take: TAKE, ...(scope === "PERIOD" ? { month: period.month, year: period.year } : {}) };
    const history = useRmNoteHistory(itemId, query, open);
    const items = history.data?.items ?? [];
    const total = history.data?.total ?? 0;
    const lastPage = Math.max(1, Math.ceil(total / TAKE));
    const periodLabel = formatForecastPeriod(period.month, period.year);

    return <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-2xl gap-4">
            <DialogHeader className="flex flex-row items-center gap-3">
                <div className="rounded-md bg-primary/10 p-2.5"><History className="size-5 text-primary" /></div>
                <div className="min-w-0">
                    <DialogTitle className="text-base font-bold text-foreground">Riwayat Catatan — {name}</DialogTitle>
                    <p className="text-[9px] text-muted-foreground">SKU {sku}</p>
                    <DialogDescription className="text-xs text-muted-foreground">{total} perubahan</DialogDescription>
                </div>
            </DialogHeader>
            <div className="flex items-center gap-2">
                <span className="text-[10px] font-extrabold uppercase text-muted-foreground">Periode</span>
                <Select value={scope} onValueChange={(value) => { setScope(value as "ALL" | "PERIOD"); setPage(1); }}>
                    <SelectTrigger aria-label="Filter periode riwayat" className="h-9 w-48 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                        <SelectItem value="ALL">Semua periode</SelectItem>
                        <SelectItem value="PERIOD">{periodLabel}</SelectItem>
                    </SelectContent>
                </Select>
            </div>
            <div className="max-h-[60vh] overflow-y-auto pr-1">
                {history.isLoading ? (
                    <p className="py-8 text-center text-sm text-muted-foreground">Memuat riwayat…</p>
                ) : history.isError ? (
                    <p role="alert" className="py-8 text-center text-sm text-destructive">Gagal memuat riwayat catatan. Tutup dialog lalu coba lagi.</p>
                ) : items.length === 0 ? (
                    <p className="py-8 text-center text-sm text-muted-foreground">
                        {scope === "PERIOD" ? `Belum ada catatan untuk ${periodLabel}.` : "Belum ada catatan untuk item ini."}
                    </p>
                ) : (
                    <ol className="space-y-3">
                        {items.map((item) => (
                            <li key={item.id} className="rounded-md border border-border p-3">
                                <p className="text-xs text-foreground">
                                    <span className="font-bold">{formatForecastPeriod(item.month, item.year)}</span>
                                    <span className="text-muted-foreground"> · {item.changed_by} · {formatNoteTime(item.changed_at)} · </span>
                                    <span className="font-semibold">{revisionAction(item)}</span>
                                </p>
                                {item.text_before !== null && <p className="mt-1 whitespace-pre-wrap text-xs text-muted-foreground [overflow-wrap:anywhere]">Sebelum: {item.text_before}</p>}
                                {item.text_after !== null && <p className="mt-1 whitespace-pre-wrap text-xs text-foreground [overflow-wrap:anywhere]">Sesudah: {item.text_after}</p>}
                            </li>
                        ))}
                    </ol>
                )}
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
                <span className="text-xs text-muted-foreground tabular-nums">Halaman {page} dari {lastPage}</span>
                <div className="flex gap-2">
                    <Button type="button" size="sm" variant="outline" disabled={page <= 1 || history.isFetching} onClick={() => setPage((value) => value - 1)}>Sebelumnya</Button>
                    <Button type="button" size="sm" variant="outline" disabled={page >= lastPage || history.isFetching} onClick={() => setPage((value) => value + 1)}>Berikutnya</Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => onOpenChange(false)}>Tutup</Button>
                </div>
            </div>
        </DialogContent>
    </Dialog>;
}
