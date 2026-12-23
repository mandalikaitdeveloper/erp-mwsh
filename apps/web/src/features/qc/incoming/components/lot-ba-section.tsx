import { useState } from "react";
import { Download, FilePenLine, Trash2, Upload } from "lucide-react";
import { QC_BA_MAX_ACTIVE, type ResponseQCAttachmentDTO } from "@erp/shared/qc/attachment/attachment.schema";
import { QC_HOLD_ACTION_FIELDS, type ResponseQCHoldActionDTO, type ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { Button } from "@/components/ui/button";
import { QCIconButton } from "@/features/qc/components/qc-icon-button";
import { cn } from "@/lib/utils";
import { AttachmentDeleteDialog } from "@/features/qc/attachment/components/attachment-delete-dialog";
import { AttachmentPreviewDialog } from "@/features/qc/attachment/components/attachment-preview-dialog";
import { formatFileSize } from "@/features/qc/attachment/qc-attachment-files";
import type { BaState } from "../incoming-ba-state";
import type { BaHold } from "../incoming-decision-forms";
import { HOLD_ACTION_LABEL } from "../incoming-hold-action-form.schema";
import { useActionBaPrint } from "../use.ba-hold-print";
import { useCanChangeHoldAction } from "../use.incoming-hold-action";
import { BaUploadNotice, useBaUpload } from "./ba-upload-provider";
import { HoldActionNotice, useHoldAction } from "./hold-action-provider";
import { sectionTitle } from "./lot-fields";

/** A dialog of the HOLD. It has its own form, so it stays outside the form of the check. */
export type HoldDialog = { kind: "preview" | "delete"; file: ResponseQCAttachmentDTO };

type LotBaSectionProps = {
  incoming: ResponseQCIncomingDTO;
  lotSlug: string;
  hold: BaHold;
  /** What the BA still allows. The follow-up can outlive its HOLD while it keeps the entries of the user. */
  state: BaState;
  /** The four texts of the HOLD. Null: never filled in. */
  texts: ResponseQCHoldActionDTO | null | undefined;
  /** The signed files that were not deleted. */
  files: readonly ResponseQCAttachmentDTO[];
  /** The save of this dialog has an unknown result, so the texts wait for it (DS-M07). */
  uncertain: boolean;
  onOpen: (dialog: HoldDialog) => void;
};

/** The Berita Acara of a HOLD: its texts, its print, and its signed files. A quantity HOLD and a quality HOLD share it. */
export function LotBaSection({ incoming, lotSlug, hold, state, texts, files, uncertain, onOpen }: LotBaSectionProps) {
  const upload = useBaUpload();
  const holdAction = useHoldAction();
  const { printBa, isPending } = useActionBaPrint();
  const corrected = state === "CORRECTED";
  const canChange = useCanChangeHoldAction(incoming.po.category)(hold.owner) && !corrected;
  const open = state === "OPEN";
  // One unknown save at a time: each other write of this part waits for its result (DS-M07).
  const waiting = upload.uncertain || holdAction.uncertain;
  return (
    <section aria-label="Berita Acara" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className={sectionTitle}>Berita Acara {hold.ba_number}{corrected && " (Dibatalkan)"}</h3>
        <div className="flex flex-wrap gap-2">
          {canChange && files.length === 0 && !waiting && !uncertain && (
            <Button type="button" variant="outline" size="sm" className="max-sm:h-11" onClick={() => holdAction.open(hold, texts)}>
              <FilePenLine className="size-3.5" aria-hidden /> Isi Berita Acara
            </Button>
          )}
          <Button type="button" variant="outline" size="sm" className="max-sm:h-11" disabled={isPending || holdAction.isUnsettled(hold.slug)}
            onClick={() => void printBa(incoming.slug, lotSlug, hold.slug)}>
            <Download className="size-3.5" aria-hidden /> Unduh BA
          </Button>
        </div>
      </div>
      <dl className="flex flex-col gap-2 rounded-md border border-border px-3 py-2">
        {QC_HOLD_ACTION_FIELDS.map((field) => (
          <div key={field}>
            <dt className="text-xs text-muted-foreground">{HOLD_ACTION_LABEL[field]}</dt>
            <dd className={cn("whitespace-pre-wrap break-words text-sm", !texts?.[field] && "text-muted-foreground")}>{texts?.[field] || "Belum diisi"}</dd>
          </div>
        ))}
      </dl>
      {canChange && files.length > 0 && (
        <p className="text-xs text-muted-foreground">
          {/* The files of an ended HOLD cannot be deleted, so this way out exists only for an open one. */}
          Isi Berita Acara terkunci karena BA bertanda tangan sudah diunggah.{open && " Hapus semua file itu dulu untuk mengubahnya."}
        </p>
      )}
      <HoldActionNotice />
      <BaUploadNotice />
      {files.length === 0 ? open && <p className="text-sm text-warning">BA bertanda tangan belum ada. Lot tetap bisa dilanjutkan.</p> : (
        <ul aria-label="BA bertanda tangan" className="flex flex-col gap-1">
          {files.map((file) => (
            <li key={file.slug} className="flex items-center justify-between gap-2 rounded-md border border-border px-2 py-1">
              <Button type="button" variant="link" size="sm" className="min-w-0 px-0 text-xs max-sm:h-11" aria-label={`Lihat ${file.original_name}`} onClick={() => onOpen({ kind: "preview", file })}>
                <span className="truncate">{file.original_name}</span>
              </Button>
              <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                {formatFileSize(file.size_bytes)}
                {open && <QCIconButton className="size-8" disabled={waiting} label={`Hapus ${file.original_name}`} onClick={() => onOpen({ kind: "delete", file })}>
                  <Trash2 className="size-4" aria-hidden />
                </QCIconButton>}
              </span>
            </li>
          ))}
        </ul>
      )}
      {open && files.length < QC_BA_MAX_ACTIVE && !waiting && (
        <Button type="button" variant="outline" size="sm" className="w-fit max-sm:h-11" disabled={upload.awaitsRead(hold)} onClick={() => upload.open(hold)}>
          <Upload className="size-3.5" aria-hidden /> Unggah BA
        </Button>
      )}
    </section>
  );
}

type LotBaDialogsProps = { dialog: HoldDialog; hold: BaHold | undefined; onClose: () => void };

/** The open dialog of the HOLD. Render it beside the check dialog. "Unggah BA" belongs to the page (BaUploadProvider). */
export function LotBaDialogs({ dialog, hold: current, onClose }: LotBaDialogsProps) {
  // The dialog keeps its HOLD through a reload that ends it, so its answer still shows.
  const [opened] = useState(current);
  const hold = current?.slug === opened?.slug ? current : opened;
  if (!hold) return null;
  const change = (open: boolean) => { if (!open) onClose(); };
  if (dialog.kind === "preview") return <AttachmentPreviewDialog open onOpenChange={change} attachment={dialog.file} ownerType={hold.owner} ownerSlug={hold.slug} />;
  return <AttachmentDeleteDialog open onOpenChange={change} attachment={dialog.file} ownerType={hold.owner} ownerSlug={hold.slug} ownerVersion={hold.lot_version} />;
}
