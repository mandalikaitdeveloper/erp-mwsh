import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import type { ComponentProps, ReactNode } from "react";
import { Package } from "lucide-react";

interface Props {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    children: ReactNode;
}

export function CreateRMDialog({ open, onOpenChange, children }: Props) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="min-w-0 sm:max-w-5xl max-h-[90vh] overflow-y-auto">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-primary/10 p-2.5"><Package className="size-5 text-primary" /></div>
                    <div className="min-w-0 text-left">
                    <DialogTitle className="text-base font-bold text-foreground">Tambah Raw Material</DialogTitle>
                    <DialogDescription>
                        Buat master raw material baru. Unit & kategori diisi bebas (dibuat
                        otomatis); supplier dipilih dari master Vendor RM.
                    </DialogDescription>
                    </div>
                </DialogHeader>
                {children}
            </DialogContent>
        </Dialog>
    );
}

interface EditProps extends Props {
    onCloseAutoFocus?: ComponentProps<typeof DialogContent>["onCloseAutoFocus"];
}

export function EditRMDialog({ open, onOpenChange, onCloseAutoFocus, children }: EditProps) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent onCloseAutoFocus={onCloseAutoFocus} className="min-w-0 sm:max-w-5xl max-h-[90vh] overflow-y-auto">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-primary/10 p-2.5"><Package className="size-5 text-primary" /></div>
                    <div className="min-w-0 text-left">
                    <DialogTitle className="text-base font-bold text-foreground">Ubah Raw Material</DialogTitle>
                    <DialogDescription>
                        Perbarui master raw material dan hubungan suppliernya.
                    </DialogDescription>
                    </div>
                </DialogHeader>
                {children}
            </DialogContent>
        </Dialog>
    );
}
