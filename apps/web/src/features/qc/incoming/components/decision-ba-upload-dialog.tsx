import { useRef } from "react";
import { FileUp, Upload, X } from "lucide-react";
import { QC_BA_MAX_ACTIVE, QC_BA_MAX_BYTES } from "@erp/shared/qc/attachment/attachment.schema";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { formatFileSize, QC_ATTACHMENT_ACCEPT, validateQCAttachmentFile } from "@/features/qc/attachment/qc-attachment-files";
import { LeaveUnknownSave, useLeaveUnknownSave } from "@/features/qc/components/leave-unknown-save";
import { QCCommandNotice } from "@/features/qc/components/qc-command-notice";
import { QCIconButton } from "@/features/qc/components/qc-icon-button";
import { QCDialogHeader, QCFormError } from "@/features/qc/components/qc-ui";
import { selectQCFile } from "@/features/qc/qc-file-selection";
import { qty } from "@/features/qc/qc-format";
import type { BaUpload, BaUploadSession } from "../use.ba-upload";
import { useReturnFocusToPage } from "../use.return-focus";

type DecisionBaUploadDialogProps = { upload: BaUpload; session: BaUploadSession };

/** "Unggah BA" (BR52): 1–5 files of at most 10 MB. BaUploadProvider mounts it while it is open. */
export function DecisionBaUploadDialog({ upload, session }: DecisionBaUploadDialogProps) {
  const { command, uncertain, problem, setProblem, busy } = upload;
  const { hold, files, sent } = session;
  const input = useRef<HTMLInputElement>(null);
  const choose = useRef<HTMLButtonElement>(null);
  const returnFocus = useReturnFocusToPage(true);
  const locked = busy || uncertain;
  const leave = useLeaveUnknownSave(uncertain, upload.close);
  const stored = hold.file_count + sent;
  const total = stored + files.length;

  function add(chosen: File[]) {
    let message: string | null = null;
    const next = [...files];
    for (const file of chosen) {
      message = validateQCAttachmentFile(file) ?? (file.size > QC_BA_MAX_BYTES ? "Ukuran maksimal 10 MB" : null)
        ?? (stored + next.length >= QC_BA_MAX_ACTIVE ? `Paling banyak ${QC_BA_MAX_ACTIVE} file BA per HOLD` : null);
      if (message) { message = `${file.name}: ${message}`; break; }
      next.push(selectQCFile(file));
    }
    upload.setFiles(next);
    setProblem(message ? { message } : null);
  }

  function send() {
    if (files.length > 0) return upload.send();
    setProblem({ message: "Pilih file BA" });
    choose.current?.focus();
  }

  return (
    <>
      <Dialog open onOpenChange={(open) => { if (!open) leave.requestClose(); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md" onCloseAutoFocus={returnFocus}>
          <QCDialogHeader icon={Upload} title={`Unggah BA ${hold.ba_number}`} description={`${hold.item_name} · ${hold.lot_code} · HOLD ${qty(hold.held_qty, hold.uom)}`} />
          <div className="flex flex-col gap-3">
            {uncertain && <QCCommandNotice command={command} subject="unggahan BA" onCheck={() => void upload.check()} />}
            <p className="text-xs text-muted-foreground">BA yang sudah ditandatangani. PDF, JPEG, PNG, atau WebP, maks. 10 MB per file.</p>
            <p className="text-xs text-warning">Sesudah BA diunggah, isi Berita Acara (akar permasalahan, tindakan, kesimpulan) terkunci.</p>
            {files.length > 0 && (
              <ul aria-label="File BA" className="flex flex-col gap-1">
                {files.map(({ id, file }) => (
                  <li key={id} className="flex flex-col gap-1 rounded-md border border-border px-2 py-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate text-xs font-bold">{file.name}</span>
                      <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                        {formatFileSize(file.size)}
                        <QCIconButton className="size-8" disabled={locked} label={`Hapus ${file.name}`}
                          onClick={() => { setProblem(null); upload.setFiles(files.filter((entry) => entry.id !== id)); choose.current?.focus(); }}>
                          <X className="size-4" aria-hidden />
                        </QCIconButton>
                      </span>
                    </div>
                    {problem?.file === id && <p role="alert" className="text-xs text-destructive">{problem.message}</p>}
                  </li>
                ))}
              </ul>
            )}
            <div className="flex items-center justify-between gap-2">
              <Button ref={choose} type="button" variant="outline" size="sm" className="max-sm:h-11" disabled={locked || total >= QC_BA_MAX_ACTIVE} onClick={() => input.current?.click()}>
                <FileUp className="size-3.5" aria-hidden /> Pilih File
              </Button>
              <span aria-live="polite" className="text-xs tabular-nums text-muted-foreground">{total} dari {QC_BA_MAX_ACTIVE} file</span>
            </div>
            <input ref={input} type="file" multiple accept={QC_ATTACHMENT_ACCEPT} className="hidden" tabIndex={-1} aria-label="File BA bertanda tangan"
              onChange={(event) => { const chosen = Array.from(event.target.files ?? []); event.target.value = ""; add(chosen); }} />
            <QCFormError message={problem && !problem.file ? problem.message : undefined} />
            <div className="flex justify-end gap-2 max-sm:[&>button]:h-11">
              {uncertain
                ? command.canResend && <Button type="button" size="sm" disabled={busy} onClick={upload.resend}>Kirim Ulang</Button>
                : <Button type="button" size="sm" disabled={busy} onClick={send}>{busy ? "Mengunggah…" : "Unggah"}</Button>}
              <Button type="button" variant="outline" size="sm" disabled={busy} onClick={leave.requestClose}>{uncertain || sent > 0 ? "Tutup" : "Batal"}</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <LeaveUnknownSave {...leave.question} />
    </>
  );
}
