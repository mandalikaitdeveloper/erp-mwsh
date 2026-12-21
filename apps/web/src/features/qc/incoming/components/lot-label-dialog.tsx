import { zodResolver } from "@hookform/resolvers/zod";
import { Tag } from "lucide-react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { InputForm } from "@/components/ui/form/input";
import { formatNumber } from "@/lib/utils";
import { QCDialogHeader, QCForm } from "@/features/qc/components/qc-ui";
import type { DecisionLotRow } from "../incoming-decision-forms";
import { LOT_LABEL_MAX, lotLabel, renderLotLabelPrint } from "../prints/lot-label-print";
import { parseQCNumber } from "../qc-number";
import { useActionLotPrint } from "../use.lot-print";
import { useReturnFocusToPage } from "../use.return-focus";

const inRange = (text: string) => { const count = parseQCNumber(text); return count !== null && count >= 1 && count <= LOT_LABEL_MAX; };
const labelForm = z.object({ count: z.string().refine(inRange, `Isi angka 1 sampai ${formatNumber(LOT_LABEL_MAX)}`) });

type LotLabelDialogProps = DecisionLotRow & { onClose: () => void };

/** "Cetak Label QC" of a RELEASE lot (BR10, BR11). It starts with one label per box of the last count. */
export function LotLabelDialog({ item, lot, onClose }: LotLabelDialogProps) {
  const { print, isPending } = useActionLotPrint();
  const boxes = lot.total_box_count || null;
  const form = useForm({ resolver: zodResolver(labelForm), defaultValues: { count: formatNumber(Math.min(boxes ?? 1, LOT_LABEL_MAX)) } });
  const label = lotLabel({ item, lot });
  const returnFocus = useReturnFocusToPage(true);
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md" onCloseAutoFocus={returnFocus}>
        <QCDialogHeader icon={Tag} title="Cetak Label QC" description={`${item.item.name} · ${lot.lot_code}`} />
        <QCForm methods={form} className="flex flex-col gap-4" onSubmit={form.handleSubmit(({ count }) => print(() => renderLotLabelPrint(label, parseQCNumber(count) ?? 1)))}>
          <div role="img" aria-label={`Contoh label: ${label.status}, ${label.date}, ${label.item_name}, ${label.lot_code}`}
            className="mx-auto flex size-40 flex-col overflow-hidden rounded-md border border-border bg-background p-2.5 text-xs text-foreground">
            <b className="text-base leading-none">{label.status}</b>
            <span>{label.date}</span>
            <span className="my-1 line-clamp-5 min-h-0 flex-1 break-words font-bold leading-tight">{label.item_name}</span>
            <span className="truncate">{label.lot_code}</span>
          </div>
          <div className="flex flex-col gap-1">
            <InputForm name="count" control={form.control} label="Jumlah label" inputMode="numeric" autoComplete="off" className="max-sm:h-11 max-sm:text-base" />
            <p className="text-xs text-muted-foreground">{boxes ? `${formatNumber(boxes)} box dari hitungan terakhir` : "Hitungan terakhir tidak punya jumlah box."}</p>
          </div>
          <p className="text-xs text-muted-foreground">Di jendela cetak, pilih kertas 2,5 × 2,5 cm, skala 100%, tanpa header browser.</p>
          <div className="flex justify-end gap-2">
            <Button type="submit" size="sm" className="max-sm:h-11" disabled={isPending}>{isPending ? "Menyiapkan…" : "Cetak"}</Button>
            <Button type="button" variant="outline" size="sm" className="max-sm:h-11" onClick={onClose}>Tutup</Button>
          </div>
        </QCForm>
      </DialogContent>
    </Dialog>
  );
}
