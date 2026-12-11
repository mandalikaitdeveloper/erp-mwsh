import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";

export type TrackingShipmentCloseDialogProps = {
    open: boolean;
    uncertain: boolean;
    /** The hint of the uncertain close. The default names the shipment list. */
    uncertainHint?: string;
    onOpenChange: (open: boolean) => void;
    onConfirm: () => void;
};

export function TrackingShipmentCloseDialog({ open, uncertain, uncertainHint = "Periksa daftar pengiriman sebelum menyimpan lagi agar tidak ganda.", onOpenChange, onConfirm }: TrackingShipmentCloseDialogProps) {
    return (
        <ConfirmDialog
            open={open}
            title={uncertain ? "Tutup tanpa memastikan status?" : "Buang perubahan?"}
            description={uncertain ? uncertainHint : "Isian yang belum disimpan akan hilang."}
            confirmLabel={uncertain ? "Tutup" : "Buang perubahan"}
            variant={uncertain ? "default" : "destructive"}
            onOpenChange={onOpenChange}
            onConfirm={onConfirm}
        />
    );
}
