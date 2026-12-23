import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { qty } from "@/features/qc/qc-format";
import { useReturnFocus } from "../use.return-focus";

export type CountConfirmation = { received_qty: number; counted_qty: number };

/** The question before a count above 110% of Jumlah diterima (BR25, AC26). The focus starts on "Batal". */
export function CountConfirmDialog({ confirmation, unit, onCancel, onConfirm, onClosed }: {
  confirmation: CountConfirmation | null;
  unit: string | null;
  onCancel: () => void;
  onConfirm: () => void;
  /** The question gave the focus back. Radix does that after the exit animation. */
  onClosed: () => void;
}) {
  const returnFocus = useReturnFocus(confirmation !== null);
  return (
    <ConfirmDialog
      open={confirmation !== null} onOpenChange={(open) => { if (!open) onCancel(); }} onCloseAutoFocus={(event) => { returnFocus(event); onClosed(); }}
      title={`Simpan ${qty(confirmation?.counted_qty, unit)}?`}
      description="Hasil hitung lebih dari 110% jumlah diterima. Periksa lagi isi per box dan jumlah box."
      confirmLabel="Simpan" onConfirm={onConfirm}
    >
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm tabular-nums">
        <dt className="text-muted-foreground">Jumlah diterima</dt>
        <dd className="text-right font-semibold text-foreground">{qty(confirmation?.received_qty, unit)}</dd>
        <dt className="text-muted-foreground">Hasil hitung</dt>
        <dd className="text-right font-semibold text-foreground">{qty(confirmation?.counted_qty, unit)}</dd>
      </dl>
    </ConfirmDialog>
  );
}
