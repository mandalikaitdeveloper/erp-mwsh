import type { ComponentProps, ReactNode } from "react";
import { Package, Pencil } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface FormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus?: ComponentProps<typeof DialogContent>["onCloseAutoFocus"];
  children: ReactNode;
}

function FGFormDialog({ open, onOpenChange, onCloseAutoFocus, children, title, description, icon }: FormDialogProps & {
  title: string;
  description: string;
  icon: ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent onCloseAutoFocus={onCloseAutoFocus} className="flex max-h-[90dvh] w-[calc(100%-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl">
        <DialogHeader className="flex shrink-0 flex-row items-center gap-3 border-b border-border px-4 py-4 pr-12 text-left sm:px-6 sm:pr-12">
          <div className="shrink-0 rounded-md bg-primary/10 p-2.5 text-primary" aria-hidden="true">
            {icon}
          </div>
          <div className="min-w-0 space-y-1">
            <DialogTitle className="break-words text-base font-bold text-foreground">{title}</DialogTitle>
            <DialogDescription className="text-xs leading-relaxed text-muted-foreground">{description}</DialogDescription>
          </div>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

export function CreateFGDialog(props: FormDialogProps) {
  return (
    <FGFormDialog
      {...props}
      title="Tambah Produk Baru"
      description="Isi informasi produk, atur perencanaan, lalu pilih grouping bila diperlukan."
      icon={<Package className="h-5 w-5" />}
    />
  );
}

interface EditProps extends FormDialogProps {
  id: string | null;
}

export function EditFGDialog({ id, ...props }: EditProps) {
  return (
    <FGFormDialog
      {...props}
      title={id ? `Edit Produk #${id.toUpperCase()}` : "Edit Produk"}
      description="Perbarui informasi produk, parameter perencanaan, dan grouping."
      icon={<Pencil className="h-5 w-5" />}
    />
  );
}
