import { useLayoutEffect, useRef } from "react";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";

type LotDiscardDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The result of the last save is unknown, so the question is about its status, not about the entries. */
  uncertain: boolean;
  onConfirm: () => void;
};

/** The question of a lot dialog before it drops entries (D5, DS-W04) or leaves an unknown save (DS-M07). */
export function LotDiscardDialog({ open, onOpenChange, uncertain, onConfirm }: LotDiscardDialogProps) {
  const asked = useRef<Element | null>(null);
  // Before the question takes the focus: "Batal" gives it back.
  useLayoutEffect(() => {
    if (open) asked.current = document.activeElement;
  }, [open]);
  const text = uncertain
    ? { title: "Tutup tanpa memastikan status?", description: "Status penyimpanan terakhir belum pasti. Periksa hasilnya di halaman Incoming.", confirmLabel: "Tutup" }
    : { title: "Buang perubahan?", description: "Isian yang belum disimpan akan hilang.", confirmLabel: "Buang", variant: "destructive" as const };
  return (
    <ConfirmDialog {...text} open={open} onOpenChange={onOpenChange} onConfirm={onConfirm}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        if (asked.current instanceof HTMLElement && asked.current.isConnected) asked.current.focus();
      }} />
  );
}
