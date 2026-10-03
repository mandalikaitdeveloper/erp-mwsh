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
      <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto p-4 sm:max-w-5xl sm:p-6">
        <DialogHeader className="flex flex-row items-center gap-3 border-b border-border pb-4 text-left">
          <div className="p-2.5 bg-primary/10 rounded-md">
            <Package className="w-5 h-5 text-primary" />
          </div>
          <div>
            <DialogTitle className="text-base font-bold text-foreground">
              Tambah Produk Baru
            </DialogTitle>
            <p className="text-[11px] text-muted-foreground">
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
      <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto p-4 sm:max-w-5xl sm:p-6">
        <DialogHeader className="flex flex-row items-center gap-3 border-b border-border pb-4 text-left">
          <div className="p-2.5 bg-info/10 rounded-md">
            <Pencil className="w-5 h-5 text-info" />
          </div>
          <div>
            <DialogTitle className="text-base font-bold text-foreground">
              Edit Produk {id ? `#${id}` : ""}
            </DialogTitle>
            <p className="text-[11px] text-muted-foreground">
              Perbarui informasi master data produk.
            </p>
          </div>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}
