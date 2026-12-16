import { useState } from "react";
import { useSetAtom } from "jotai";
import { RotateCcw } from "lucide-react";
import { StockReasonSchema } from "@erp/shared/inventory/stock-condition/stock-condition.schema";
import type { ResponseQCPenyerahanDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { errorAtom } from "@/shared/store";
import { penyerahanToastMessage } from "../penyerahan-errors";
import { useActionReversePenyerahan } from "../use.penyerahan";

const REASON_ID = "penyerahan-reverse-reason";
const REASON_MAX = 500;

// "Balik" of a POSTED document, once and whole (BR42). A destructive confirm with a required reason of 1-500.
// The hook owns idempotency_key and reloads the document on a 409; the dialog stays open on a failure (FF08).
export function PenyerahanReverseDialog({ penyerahan }: { penyerahan: Pick<ResponseQCPenyerahanDTO, "slug" | "version"> }) {
  const reverse = useActionReversePenyerahan(penyerahan.slug);
  const notifyError = useSetAtom(errorAtom);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const parsed = StockReasonSchema.safeParse(reason);
  const tooLong = reason.length > REASON_MAX;

  const changeOpen = (next: boolean) => {
    if (next) setReason("");
    setOpen(next);
  };
  const confirm = async () => {
    if (!parsed.success) return;
    try {
      await reverse.mutateAsync({ expected_version: penyerahan.version, reason: parsed.data });
    } catch (error) {
      notifyError({ message: penyerahanToastMessage(error) });
      throw error;
    }
  };

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={changeOpen}
      trigger={
        <Button type="button" size="sm" variant="outline">
          <RotateCcw className="mr-1.5 size-3.5" aria-hidden /> Balik
        </Button>
      }
      title="Balik Penyerahan?"
      description="Barang GOOD kembali dari gudang utama ke Gudang QC. Dokumen hanya bisa dibalik satu kali."
      confirmLabel="Balik"
      variant="destructive"
      confirmDisabled={!parsed.success}
      onConfirm={confirm}
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={REASON_ID} className="text-[10px] font-extrabold uppercase text-muted-foreground">Alasan</Label>
        <Textarea id={REASON_ID} value={reason} maxLength={REASON_MAX} onChange={(event) => setReason(event.target.value)} aria-invalid={tooLong} />
        <p className="text-right text-xs text-muted-foreground">{reason.length}/{REASON_MAX}</p>
      </div>
    </ConfirmDialog>
  );
}
