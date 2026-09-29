import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import { useActionBulkResetForecast } from "../use.forecast";

type Row = { fg_slug: string; fg_code: string | null };

type Props = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    rows: Row[];
    month: number;
    year: number;
    onSuccess: () => void;
};

export function BulkResetConfirmDialog({ open, onOpenChange, rows, month, year, onSuccess }: Props) {
    const bulkReset = useActionBulkResetForecast();
    const onConfirm = () => bulkReset.mutate(
        { fg_slugs: rows.map((r) => r.fg_slug), month, year },
        { onSuccess: () => { onOpenChange(false); onSuccess(); } },
    );

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-sm">
                <DialogHeader>
                    <DialogTitle className="text-base font-bold text-foreground">Bulk Reset ({rows.length} FG)</DialogTitle>
                </DialogHeader>
                <div className="text-sm text-muted-foreground">
                    <p>
                        Hapus data forecast &amp; safety stock untuk periode berjalan ke depan pada FG berikut.
                        Periode lama dan yang sudah <strong>finalized</strong> tidak akan terhapus. Tindakan ini tidak bisa dibatalkan.
                    </p>
                    <div className="mt-3 max-h-32 overflow-y-auto rounded-md border border-border bg-muted/50 p-2">
                        <div className="flex flex-wrap gap-1.5">
                            {rows.map((r) => (
                                <span key={r.fg_slug} className="rounded-md border border-border bg-card px-2 py-0.5 font-mono text-[11px] font-bold text-foreground">
                                    {r.fg_code}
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
                        {bulkReset.isPending ? <><Loader2 className="mr-2 size-4 animate-spin" />Menghapus...</> : `Reset ${rows.length} FG`}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
