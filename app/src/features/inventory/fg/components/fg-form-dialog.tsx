import type { ReactNode } from "react";
import { Package, Pencil } from "lucide-react";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";

interface CreateProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    children: ReactNode;
}

export function CreateFGDialog({ open, onOpenChange, children }: CreateProps) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-2xl">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="p-2.5 bg-primary/10 rounded-md">
                        <Package className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-slate-800">
                            Tambah Produk Baru
                        </DialogTitle>
                        <p className="text-[11px] text-slate-500 font-medium">
                            Daftarkan Finished Goods baru ke dalam sistem.
                        </p>
                    </div>
                </DialogHeader>
                {children}
            </DialogContent>
        </Dialog>
    );
}

interface EditProps {
    id: string | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    children: ReactNode;
}

export function EditFGDialog({ id, open, onOpenChange, children }: EditProps) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-2xl">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="p-2.5 bg-blue-50 rounded-md">
                        <Pencil className="w-5 h-5 text-blue-600" />
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-slate-800">
                            Edit Produk {id ? `#${id}` : ""}
                        </DialogTitle>
                        <p className="text-[11px] text-slate-500 font-medium">
                            Perbarui informasi master data produk.
                        </p>
                    </div>
                </DialogHeader>
                {children}
            </DialogContent>
        </Dialog>
    );
}
