import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { BadgeCheck, CircleX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { TextareaForm } from "@/components/ui/form/text.area";
import { StockReasonSchema } from "@erp/shared/inventory/stock-condition/stock-condition.schema";
import type { ResponseQCHandoverDTO } from "@erp/shared/qc/handover/handover.schema";
import { useHandoverApproveQC, useHandoverApproveRM, useHandoverReject } from "../use.handover";
import { applyQCIssues, showQCApiError } from "@/features/qc/qc-form";
import { useQCDialogSession } from "@/features/qc/use.qc-dialog-session";
import { QCDialogHeader, QCForm, QCFormError, qty } from "@/features/qc/components/qc-ui";

type Values = { reason: string };
const reasonPath = (path: string): "reason" | null => (path === "reason" ? "reason" : null);

const STAGE_LABEL = { QC: "Kepala QC", RM: "Kepala Gudang RM" } as const;

// Approval of the active stage, or a reasoned rejection. Approval moves no stock (QC-18).
// The request carries the revision on screen; a newer revision refuses the decision with 409.
export function HandoverApprovalDialog({ open, onOpenChange, handover, decision }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  handover: ResponseQCHandoverDTO;
  decision: "approve" | "reject";
}) {
  const approveQc = useHandoverApproveQC(handover.slug);
  const approveRm = useHandoverApproveRM(handover.slug);
  const reject = useHandoverReject(handover.slug);
  const form = useForm<Values>({ defaultValues: { reason: "" } });
  const startRequest = useQCDialogSession(open);
  const { errors, isSubmitting } = form.formState;
  const stage = handover.pending_stage;
  const rejecting = decision === "reject";

  useEffect(() => {
    if (open) form.reset({ reason: "" });
  }, [open, form]);

  const submit = form.handleSubmit(async ({ reason }) => {
    const target = { expected_version: handover.version, expected_revision: handover.revision };
    const isCurrent = startRequest();
    try {
      if (rejecting) {
        const parsed = StockReasonSchema.safeParse(reason);
        if (!parsed.success) {
          applyQCIssues(parsed.error.issues.map((issue) => ({ ...issue, path: ["reason"] })), form.setError, reasonPath);
          return;
        }
        await reject.mutateAsync({ ...target, reason: parsed.data });
      } else if (stage === "QC") {
        await approveQc.mutateAsync(target);
      } else {
        await approveRm.mutateAsync(target);
      }
      if (!isCurrent()) return;
      onOpenChange(false);
    } catch (error) {
      if (isCurrent()) showQCApiError(error, form.setError, reasonPath);
    }
  });

  const stageLabel = stage ? STAGE_LABEL[stage] : "—";
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent role={rejecting ? "alertdialog" : "dialog"} className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <QCDialogHeader
          icon={rejecting ? CircleX : BadgeCheck}
          title={rejecting ? `Tolak Penyerahan (${stageLabel})` : `Setujui sebagai ${stageLabel}`}
          description={`${handover.handover_number} revisi ${handover.revision}. ${rejecting ? "Dokumen ditolak dengan alasan; alokasi GOOD dilepas." : "Approval tidak memindahkan stok."}`}
        />
        <QCForm methods={form} onSubmit={submit} className="flex flex-col gap-3">
          <ul className="flex flex-col gap-1 rounded-md border border-border p-3 text-xs">
            {(handover.items ?? []).map((item) => (
              <li key={item.slug} className="flex justify-between gap-2">
                <span>{item.lot.rm.name} · <span className="font-mono">{item.lot.lot_code}</span></span>
                <span className="font-mono font-bold tabular-nums">{qty(item.qty, item.lot.rm.uom)}</span>
              </li>
            ))}
            <li className="flex justify-between gap-2 border-t border-border pt-1 font-bold">
              <span>{handover.source_warehouse.name} → {handover.destination_warehouse.name}</span>
              <span className="font-mono tabular-nums">{qty(handover.summary.total_qty)}</span>
            </li>
          </ul>
          {rejecting && <TextareaForm name="reason" control={form.control} label="Alasan penolakan" maxLength={500} error={errors.reason} />}
          <QCFormError message={errors.root?.message} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Batal
            </Button>
            <Button type="submit" size="sm" variant={rejecting ? "destructive" : "success"} disabled={isSubmitting || stage === null}>
              {isSubmitting ? "Memproses..." : rejecting ? "Tolak" : "Setujui"}
            </Button>
          </div>
        </QCForm>
      </DialogContent>
    </Dialog>
  );
}
