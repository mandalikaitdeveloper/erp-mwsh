import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useActionResetForecastRm } from "../use.rm";

type Props = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    item_id: string;
    sku: string;
    name: string;
    month: number;
    year: number;
};

export function ResetConfirmDialog({ open, onOpenChange, item_id, sku, name, month, year }: Props) {
    const reset = useActionResetForecastRm();
    const onConfirm = () => reset.mutate({ item_id, month, year }, { onSuccess: () => onOpenChange(false) });

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-sm">
                <DialogHeader>
                    <DialogTitle className="text-base font-bold text-foreground">Reset Forecast RM</DialogTitle>
                </DialogHeader>
                <p className="text-sm text-muted-foreground">
                    Hapus data forecast &amp; safety stock periode berjalan ke depan untuk <strong>{name}</strong> (SKU {sku})?
                    Periode lama dan yang sudah finalized tidak akan terhapus. Master RM dan Work Order tetap tersimpan.
                    Reset ditolak jika Work Order pada periode tersebut digunakan PO. Tindakan ini tidak bisa dibatalkan.
                </p>
                <div className="flex gap-2 pt-2">
                    <Button type="button" variant="ghost" size="sm" className="w-1/4 font-bold text-muted-foreground" onClick={() => onOpenChange(false)}>
                        Batal
                    </Button>
                    <Button onClick={onConfirm} disabled={reset.isPending} variant="destructive" size="sm" className="w-3/4 font-bold">
                        {reset.isPending ? "Menghapus..." : "Reset Forecast RM"}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
