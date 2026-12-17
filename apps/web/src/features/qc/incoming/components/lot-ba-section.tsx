import { useState } from "react";
import { Download, Trash2, Upload } from "lucide-react";
import { QC_BA_MAX_ACTIVE, type ResponseQCAttachmentDTO } from "@erp/shared/qc/attachment/attachment.schema";
import { Button } from "@/components/ui/button";
import { QCIconButton } from "@/features/qc/components/qc-icon-button";
import { AttachmentDeleteDialog } from "../../attachment/components/attachment-delete-dialog";
import { AttachmentPreviewDialog } from "../../attachment/components/attachment-preview-dialog";
import { formatFileSize } from "../../attachment/qc-attachment-files";
import type { BaHold } from "../incoming-decision-forms";
import { BaUploadNotice, useBaUpload } from "./ba-upload-provider";
import { sectionTitle } from "./lot-fields";

/** A dialog of the HOLD. It has its own form, so it stays outside the form of the check. */
export type HoldDialog = { kind: "preview" | "delete"; file: ResponseQCAttachmentDTO };

type LotBaSectionProps = {
  hold: BaHold;
  /** The signed files that were not deleted. */
  files: readonly ResponseQCAttachmentDTO[];
  onOpen: (dialog: HoldDialog) => void;
  onPrint: () => void;
  printing: boolean;
};

/** The Berita Acara of a HOLD: its print and its signed files. A quantity HOLD and a quality HOLD share it. */
export function LotBaSection({ hold, files, onOpen, onPrint, printing }: LotBaSectionProps) {
  const upload = useBaUpload();
  return (
    <section aria-label="Berita Acara" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className={sectionTitle}>Berita Acara {hold.ba_number}</h3>
        <Button type="button" variant="outline" size="sm" className="max-sm:h-11" disabled={printing} onClick={onPrint}>
          <Download className="size-3.5" aria-hidden /> Unduh BA
        </Button>
      </div>
      <BaUploadNotice />
      {files.length === 0 ? <p className="text-sm text-muted-foreground">BA bertanda tangan: belum ada. Unggah dulu untuk melanjutkan lot ini.</p> : (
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
        <Button type="button" variant={files.length === 0 ? "default" : "outline"} size="sm" className="w-fit max-sm:h-11" onClick={() => upload.open(hold)}>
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
