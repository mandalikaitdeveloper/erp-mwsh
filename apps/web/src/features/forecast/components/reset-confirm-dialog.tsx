// apps/web/src/features/forecast/components/reset-confirm-dialog.tsx
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useActionResetForecast } from "../use.forecast";

type Props = { open: boolean; onOpenChange: (open: boolean) => void; fg_id: string; fg_name: string };

export function ResetConfirmDialog({ open, onOpenChange, fg_id, fg_name }: Props) {
    const reset = useActionResetForecast();
    const onConfirm = () => reset.mutate(fg_id, { onSuccess: () => onOpenChange(false) });

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-sm">
                <DialogHeader>
                    <DialogTitle className="text-base font-bold text-slate-800">Reset Forecast</DialogTitle>
                </DialogHeader>
                <p className="text-sm text-slate-500">
                    Hapus seluruh data forecast &amp; safety stock untuk <strong>{fg_name}</strong>? Tindakan ini tidak bisa dibatalkan.
                </p>
                <div className="flex gap-2 pt-2">
                    <Button type="button" variant="ghost" size="sm" className="w-1/4 font-bold text-slate-500" onClick={() => onOpenChange(false)}>
                        Batal
                    </Button>
                    <Button onClick={onConfirm} disabled={reset.isPending} variant="destructive" size="sm" className="w-3/4 font-bold">
                        {reset.isPending ? "Menghapus..." : "Reset Forecast"}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
