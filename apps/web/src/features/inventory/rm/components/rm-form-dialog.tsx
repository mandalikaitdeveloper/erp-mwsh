import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import type { ReactNode } from "react";

interface Props {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    children: ReactNode;
}

export function CreateRMDialog({ open, onOpenChange, children }: Props) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-5xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Tambah Raw Material</DialogTitle>
                    <DialogDescription>
                        Buat master raw material baru. Unit & kategori diisi bebas (dibuat
                        otomatis); supplier dipilih dari master Vendor RM.
                    </DialogDescription>
                </DialogHeader>
                {children}
            </DialogContent>
        </Dialog>
    );
}

interface EditProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    children: ReactNode;
}

export function EditRMDialog({ open, onOpenChange, children }: EditProps) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-5xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Ubah Raw Material</DialogTitle>
                    <DialogDescription>
                        Perbarui master raw material dan hubungan suppliernya.
                    </DialogDescription>
                </DialogHeader>
                {children}
            </DialogContent>
        </Dialog>
    );
}
