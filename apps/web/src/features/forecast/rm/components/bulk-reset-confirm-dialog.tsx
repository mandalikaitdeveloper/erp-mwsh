import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import { formatSignOffPeriod } from "@/lib/utils/print-signature";
import { useActionBulkResetForecastRm } from "../use.rm";

type Row = { item_id: string; sku: string };

type Props = {
    responsive?: boolean;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    rows: Row[];
    month: number;
    year: number;
    onSuccess: () => void;
};

export function BulkResetConfirmDialog({ responsive, open, onOpenChange, rows, month, year, onSuccess }: Props) {
    const bulkReset = useActionBulkResetForecastRm();
    const onConfirm = () => bulkReset.mutate(
        { item_ids: rows.map((r) => r.item_id), month, year },
        { onSuccess: () => { onOpenChange(false); onSuccess(); } },
    );

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-sm">
                <DialogHeader>
                    <DialogTitle className="text-base font-bold text-foreground">{responsive ? "Hapus Forecast?" : `Bulk Reset (${rows.length} RM)`}</DialogTitle>
                </DialogHeader>
                <div className="text-sm text-muted-foreground">
                    {responsive ? <div className="grid gap-2">
                        <p>Hapus forecast dan safety stock untuk {rows.length} RM mulai {formatSignOffPeriod(month, year)}?</p>
                        <p>Periode sebelumnya, periode terkunci, Master RM, dan WO tetap tersimpan.</p>
                        <p>Jika PO memakai salah satu WO terpilih, seluruh penghapusan dibatalkan.</p>
                        <strong className="text-foreground">Tindakan ini tidak bisa dibatalkan.</strong>
                    </div> : <p>
                        Hapus data forecast &amp; safety stock untuk periode berjalan ke depan pada RM berikut.
                        Periode lama dan yang sudah <strong>finalized</strong> tidak akan terhapus. Master RM dan Work Order tetap tersimpan.
                        Seluruh reset ditolak jika ada Work Order dalam pilihan ini yang digunakan PO. Tindakan ini tidak bisa dibatalkan.
                    </p>}
                    <div className="mt-3 max-h-32 overflow-y-auto rounded-md border border-border bg-muted/50 p-2">
                        <div className="flex flex-wrap gap-1.5">
                            {rows.map((r) => (
                                <span key={r.item_id} className="rounded-md border border-border bg-card px-2 py-0.5 font-mono text-[11px] font-bold text-foreground">
                                    {r.sku}
                                </span>
                            ))}
                        </div>
                    </div>
                </div>
                <div className="flex gap-2 pt-2">
                    <Button type="button" variant="ghost" size="sm" className="w-1/4 font-bold text-muted-foreground" onClick={() => onOpenChange(false)}>
                        Batal
                    </Button>
                    <Button onClick={onConfirm} disabled={bulkReset.isPending} variant="destructive" size="sm" className="w-3/4 font-bold">
                        {bulkReset.isPending ? <><Loader2 className="mr-2 size-4 animate-spin" />Menghapus...</> : responsive ? "Hapus" : `Reset ${rows.length} RM`}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
