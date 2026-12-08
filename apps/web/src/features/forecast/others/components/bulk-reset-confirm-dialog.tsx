import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import { useActionBulkResetForecastOthers } from "../use.others";

type Row = { item_id: string; sku: string };
type Props = { open: boolean; onOpenChange: (open: boolean) => void; rows: Row[]; month: number; year: number; onSuccess: () => void };

export function BulkResetOthersConfirmDialog({ open, onOpenChange, rows, month, year, onSuccess }: Props) {
    const bulkReset = useActionBulkResetForecastOthers();
    const onConfirm = () => bulkReset.mutate(
        { item_ids: rows.map((row) => row.item_id), month, year },
        { onSuccess: () => { onOpenChange(false); onSuccess(); } },
    );
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-sm">
                <DialogHeader><DialogTitle className="text-base font-bold">Bulk Reset Forecast Others ({rows.length} FG)</DialogTitle></DialogHeader>
                <div className="text-sm text-muted-foreground">
                    <p>Hapus forecast dan safety stock dari periode mulai ke depan. Periode lama dan yang sudah <strong>finalized</strong> tetap aman.</p>
                    <div className="mt-3 max-h-32 overflow-y-auto rounded-md border border-border bg-muted/50 p-2">
                        <div className="flex flex-wrap gap-1.5">{rows.map((row) => <span key={row.item_id} className="rounded-md border border-border bg-card px-2 py-0.5 font-mono text-[11px] font-bold">{row.sku}</span>)}</div>
                    </div>
                </div>
                <div className="flex gap-2 pt-2">
                    <Button type="button" variant="ghost" size="sm" className="w-1/4 font-bold" onClick={() => onOpenChange(false)}>Batal</Button>
                    <Button onClick={onConfirm} disabled={bulkReset.isPending} variant="destructive" size="sm" className="w-3/4 font-bold">{bulkReset.isPending ? <><Loader2 className="mr-2 size-4 animate-spin" />Menghapus...</> : `Reset ${rows.length} FG`}</Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
