import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";

export type TrackingShipmentCloseDialogProps = {
    open: boolean;
    uncertain: boolean;
    onOpenChange: (open: boolean) => void;
    onConfirm: () => void;
};

export function TrackingShipmentCloseDialog({ open, uncertain, onOpenChange, onConfirm }: TrackingShipmentCloseDialogProps) {
    return (
        <ConfirmDialog
            open={open}
            title={uncertain ? "Tutup tanpa memastikan status?" : "Buang perubahan?"}
            description={uncertain ? "Periksa daftar pengiriman sebelum menyimpan lagi agar tidak ganda." : "Isian yang belum disimpan akan hilang."}
            confirmLabel={uncertain ? "Tutup" : "Buang perubahan"}
            variant={uncertain ? "default" : "destructive"}
            onOpenChange={onOpenChange}
            onConfirm={onConfirm}
        />
    );
}
