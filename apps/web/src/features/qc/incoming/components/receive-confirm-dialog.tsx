import { useRef } from "react";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { qty } from "@/features/qc/qc-format";
import type { ReceiveAboveTolerance, ReferenceBasis } from "@/features/qc/incoming/incoming-forms";
import { useReturnFocus } from "@/features/qc/incoming/use.return-focus";

/** One listed item with the name and unit of its PO item. */
export type ReceiveConfirmationItem = ReceiveAboveTolerance & { name: string; unit: string | null };

export type ReceiveConfirmDialogProps = {
  items: readonly ReceiveConfirmationItem[] | null;
  basis: ReferenceBasis;
  onCancel: () => void;
  /** Sends the request; the dialog shows its busy state until the promise settles. */
  onConfirm: () => Promise<void>;
  /**
   * Runs when the closed question gives the focus back: after its exit animation (Radix), so later than the work of the form.
   * Returns true when the form gives the focus itself, for example to a field that the answer refused; else the opener gets it.
   */
  onFocusReturn?: () => boolean;
};

/**
 * The question before a receive with an item above 110% of its reference (receive-quantity-difference BR3, AC16, AC27).
 * One question for every listed item. The focus starts on "Batal"; "Batal" keeps the form entries. While the request
 * runs, Escape, the close button, and a click outside do not close it (ui.md → States).
 */
export function ReceiveConfirmDialog({ items, basis, onCancel, onConfirm, onFocusReturn }: ReceiveConfirmDialogProps) {
  const open = items !== null;
  const returnFocus = useReturnFocus(open);
  const sending = useRef(false);
  const confirm = async () => {
    sending.current = true;
    try {
      await onConfirm();
    } finally {
      sending.current = false;
    }
  };
  return (
    <ConfirmDialog
      open={open} onOpenChange={(next) => { if (!next && !sending.current) onCancel(); }} onCloseAutoFocus={(event) => {
        if (onFocusReturn?.()) event.preventDefault();
        else returnFocus(event);
      }}
      title="Simpan jumlah di atas 110%?"
      description={`Jumlah diterima lebih dari 110% jumlah ${basis}. Periksa lagi isi per box dan jumlah box.`}
      confirmLabel="Simpan" variant="success" onConfirm={confirm}
    >
      <dl className="grid grid-cols-[1fr_auto_auto] gap-x-4 gap-y-1 text-sm tabular-nums">
        <dt className="text-xs font-semibold text-muted-foreground">Item</dt>
        <dd className="text-right text-xs font-semibold text-muted-foreground">{basis === "dikirim" ? "Dikirim" : "Dialokasikan"}</dd>
        <dd className="text-right text-xs font-semibold text-muted-foreground">Diterima</dd>
        {(items ?? []).map((item) => (
          <div key={item.po_item_slug} className="contents">
            <dt className="text-foreground">{item.name}</dt>
            <dd className="text-right text-foreground">{qty(item.reference_qty, item.unit)}</dd>
            <dd className="text-right font-semibold text-foreground">{qty(item.received_qty, item.unit)}</dd>
          </div>
        ))}
      </dl>
    </ConfirmDialog>
  );
}
