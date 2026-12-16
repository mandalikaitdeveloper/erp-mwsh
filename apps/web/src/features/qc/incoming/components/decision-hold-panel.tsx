import { useState } from "react";
import { Controller, type UseFormReturn } from "react-hook-form";
import { Download, OctagonAlert, Trash2, Upload } from "lucide-react";
import type { ResponseQCAttachmentDTO } from "@erp/shared/qc/attachment/attachment.schema";
import { QC_BA_MAX_ACTIVE } from "@erp/shared/qc/attachment/attachment.schema";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { QCIconButton } from "@/features/qc/components/qc-icon-button";
import { RadioGroup } from "@/components/ui/radio-group";
import { formatNumber } from "@/lib/utils";
import { AttachmentDeleteDialog } from "../../attachment/components/attachment-delete-dialog";
import { AttachmentPreviewDialog } from "../../attachment/components/attachment-preview-dialog";
import { formatFileSize } from "../../attachment/qc-attachment-files";
import { activeBaFiles, baHoldOf, holdSample, rejectsWholeLot, type DecisionContext, type DecisionFormValues, type DecisionLotRow } from "../incoming-decision-forms";
import { useBaUpload, BaUploadNotice } from "./ba-upload-provider";
import { sectionTitle, StoredDefectLines } from "./decision-defect-lines";
import type { ShownDefectPhoto } from "./defect-photo-dialog";
import { RadioChoice } from "./incoming-decision-lot";

const ACTION_HINT = "decision-action-hint";
const ACTION_ERROR = "decision-action-error";
/** A dialog of the HOLD. It has its own form, so it stays outside the form of the decision. */
export type HoldDialog = { kind: "preview" | "delete"; file: ResponseQCAttachmentDTO };

type DecisionHoldPanelProps = {
  form: UseFormReturn<DecisionFormValues>;
  context: DecisionContext;
  row: DecisionLotRow;
  onOpen: (dialog: HoldDialog) => void;
  onPrint: (hold: NonNullable<DecisionContext["hold"]>) => void;
  printing: boolean;
  onOpenPhoto: (photo: ShownDefectPhoto) => void;
};

/** A lot on HOLD (D12): why it is held, its BA, and what QC does with it once the signed BA is there (BR53). */
export function DecisionHoldPanel({ form, context, row, onOpen, onPrint, printing, onOpenPhoto }: DecisionHoldPanelProps) {
  const upload = useBaUpload();
  const { hold, first } = context;
  if (!hold) return null;
  const files = activeBaFiles(hold);
  const { plan, defectQty, defects } = holdSample(hold, first);
  const error = form.formState.errors.action?.message;
  // Another action starts from its own quantities.
  const choose = (action: DecisionFormValues["action"]) => {
    form.setValue("good_touched", false);
    form.setValue("reject_touched", false);
    form.setValue("action", action);
  };
  return (
    <>
      <Alert variant="destructive" role="status" className="rounded-md border-destructive/25 bg-destructive/10">
        <OctagonAlert aria-hidden />
        <AlertTitle>Lot ditahan.</AlertTitle>
        <AlertDescription>
          {plan && defectQty !== null && <p>{formatNumber(defectQty)} cacat dari {formatNumber(plan.sample_size)} unit, tolak mulai {formatNumber(plan.re)}.</p>}
          {hold.deviation_reason && <p className="break-words">Alasan: {hold.deviation_reason}</p>}
        </AlertDescription>
      </Alert>
      <StoredDefectLines title={plan ? "Cacat sampel" : "Cacat"} defects={defects} uom={plan ? null : context.uom} onOpenPhoto={onOpenPhoto} />
      <section aria-label="Berita Acara" className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className={sectionTitle}>Berita Acara {hold.ba_number}</h3>
          <Button type="button" variant="outline" size="sm" className="max-sm:h-11" disabled={printing} onClick={() => onPrint(hold)}>
            <Download className="size-3.5" aria-hidden /> Unduh BA
          </Button>
        </div>
        <BaUploadNotice />
        {files.length === 0 ? <p className="text-sm text-muted-foreground">BA bertanda tangan: belum ada</p> : (
          <ul aria-label="BA bertanda tangan" className="flex flex-col gap-1">
            {files.map((file) => (
              <li key={file.slug} className="flex items-center justify-between gap-2 rounded-md border border-border px-2 py-1">
                <Button type="button" variant="link" size="sm" className="min-w-0 px-0 text-xs max-sm:h-11" aria-label={`Lihat ${file.original_name}`} onClick={() => onOpen({ kind: "preview", file })}>
                  <span className="truncate">{file.original_name}</span>
                </Button>
                <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                  {formatFileSize(file.size_bytes)}
                  <QCIconButton className="size-8" disabled={upload.uncertain} label={`Hapus ${file.original_name}`} onClick={() => onOpen({ kind: "delete", file })}>
                    <Trash2 className="size-4" aria-hidden />
                  </QCIconButton>
                </span>
              </li>
            ))}
          </ul>
        )}
        {files.length < QC_BA_MAX_ACTIVE && !upload.uncertain && (
          <Button type="button" variant="outline" size="sm" className="w-fit max-sm:h-11" onClick={() => upload.open(baHoldOf(row, hold))}>
            <Upload className="size-3.5" aria-hidden /> Unggah BA
          </Button>
        )}
      </section>
      <div className="flex flex-col gap-2">
        <p id="decision-action" className={sectionTitle}>Tindakan untuk lot ini</p>
        <Controller control={form.control} name="action" render={({ field }) => (
          <RadioGroup aria-labelledby="decision-action" value={field.value} disabled={files.length === 0} className="flex flex-wrap gap-x-6 gap-y-2"
            aria-describedby={files.length === 0 ? ACTION_HINT : error ? ACTION_ERROR : undefined}
            onValueChange={(value) => choose(value === "REJECT_ALL" ? "REJECT_ALL" : "SORT")}>
            <RadioChoice id="decision-action-sort" value="SORT" label="Sortir lot" invalid={Boolean(error)} />
            <RadioChoice id="decision-action-reject" value="REJECT_ALL" label={rejectsWholeLot(context) ? "Tolak seluruh lot" : "Tolak sisa lot"} invalid={Boolean(error)} />
          </RadioGroup>
        )} />
        {files.length === 0 && <p id={ACTION_HINT} className="text-xs text-muted-foreground">Unggah BA yang sudah ditandatangani dulu.</p>}
        {error && <p id={ACTION_ERROR} role="alert" className="text-xs text-destructive">{error}</p>}
      </div>
    </>
  );
}

type DecisionHoldDialogsProps = { dialog: HoldDialog; row: DecisionLotRow; context: DecisionContext; onClose: () => void };

/** The open dialog of the HOLD. Render it beside the decision dialog. "Unggah BA" belongs to the page (BaUploadProvider). */
export function DecisionHoldDialogs({ dialog, row, context, onClose }: DecisionHoldDialogsProps) {
  // The dialog keeps its HOLD through a reload that ends it, so its answer still shows.
  const [hold] = useState(context.hold);
  if (!hold) return null;
  const change = (open: boolean) => { if (!open) onClose(); };
  if (dialog.kind === "preview") return <AttachmentPreviewDialog open onOpenChange={change} attachment={dialog.file} ownerType="DECISION" ownerSlug={hold.slug} />;
  return <AttachmentDeleteDialog open onOpenChange={change} attachment={dialog.file} ownerType="DECISION" ownerSlug={hold.slug} ownerVersion={row.lot.version} />;
}
