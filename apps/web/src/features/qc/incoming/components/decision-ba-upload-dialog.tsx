import { useRef, useState } from "react";
import { useSetAtom } from "jotai";
import { FileUp, Upload, X } from "lucide-react";
import { QC_BA_MAX_ACTIVE, QC_BA_MAX_BYTES } from "@erp/shared/qc/attachment/attachment.schema";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { ApiClientError } from "@/lib/api";
import { notificationAtom } from "@/shared/store";
import { defaultQCAttachmentTitle, formatFileSize, QC_ATTACHMENT_ACCEPT, validateQCAttachmentFile } from "../../attachment/qc-attachment-files";
import { useAttachmentUpload } from "../../attachment/use.attachment";
import { QCDialogHeader, QCFormError, qty } from "../../components/qc-ui";
import { selectQCFile, type QCFileSelection } from "../../qc-file-selection";
import { useQCDialogSession } from "../../use.qc-dialog-session";

const UNKNOWN_RESULT = "Status unggahan belum pasti. Tekan Unggah lagi untuk memastikan; file yang sama tidak tersimpan dua kali.";

/** The HOLD that the signed BA belongs to. The decision dialog, the lot menu, and Penyerahan give it. */
export type BaHold = {
  slug: string;
  ba_number: string;
  held_qty: number;
  uom: string | null;
  item_name: string;
  lot_code: string;
  /** The version of the lot: every upload raises it. */
  lot_version: number;
  /** Signed files that the HOLD has already. */
  file_count: number;
};

/** "Unggah BA" (BR52): 1–5 files of at most 10 MB, one request per file. Mount it while it is open. */
export function DecisionBaUploadDialog({ hold, onClose }: { hold: BaHold; onClose: () => void }) {
  const upload = useAttachmentUpload("DECISION", hold.slug);
  const notify = useSetAtom(notificationAtom);
  const startRequest = useQCDialogSession(true);
  const input = useRef<HTMLInputElement>(null);
  const choose = useRef<HTMLButtonElement>(null);
  const [files, setFiles] = useState<QCFileSelection[]>([]);
  const [sent, setSent] = useState(0);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ file?: string; message: string } | null>(null);
  // An upload whose answer was lost keeps its version, so the next try is the same request and not a second file (FS10).
  const unsure = useRef<{ file: string; version: number } | null>(null);
  // The files of this dialog may already be in the count of the fresh detail, so the first count stays.
  const [before] = useState(hold.file_count);
  const total = before + sent + files.length;

  function add(chosen: File[]) {
    let message: string | null = null;
    const next = [...files];
    for (const file of chosen) {
      message = validateQCAttachmentFile(file) ?? (file.size > QC_BA_MAX_BYTES ? "Ukuran maksimal 10 MB" : null)
        ?? (before + sent + next.length >= QC_BA_MAX_ACTIVE ? `Paling banyak ${QC_BA_MAX_ACTIVE} file BA per HOLD` : null);
      if (message) { message = `${file.name}: ${message}`; break; }
      next.push(selectQCFile(file));
    }
    setFiles(next);
    setProblem(message ? { message } : null);
  }

  async function send() {
    if (busy) return;
    if (files.length === 0) {
      setProblem({ message: "Pilih file BA" });
      choose.current?.focus();
      return;
    }
    setBusy(true);
    setProblem(null);
    const isCurrent = startRequest();
    let version = hold.lot_version;
    try {
      for (const { id, file } of files) {
        const expected_version = unsure.current?.file === id ? unsure.current.version : version;
        try {
          const saved = await upload.mutateAsync({ file, title: defaultQCAttachmentTitle(file.name) || "Berita Acara", document_type: "BERITA_ACARA", expected_version, selection_id: id });
          unsure.current = null;
          version = saved.owner_version ?? version + 1;
          if (!isCurrent()) return;
          setSent((count) => count + 1);
          setFiles((rest) => rest.filter((entry) => entry.id !== id));
        } catch (error) {
          if (!isCurrent()) return;
          const known = error instanceof ApiClientError && error.status >= 400;
          unsure.current = known && error.status < 500 ? null : { file: id, version: expected_version };
          // Only a refusal of the file itself belongs to its row; the rest is about the HOLD (ui.md → Forms).
          const ofFile = known && [400, 413, 422].includes(error.status);
          setProblem({ file: ofFile ? id : undefined, message: known ? error.message : UNKNOWN_RESULT });
          return;
        }
      }
      notify({ title: `BA ${hold.ba_number} terunggah`, message: "" });
      onClose();
    } finally {
      if (isCurrent()) setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <QCDialogHeader icon={Upload} title={`Unggah BA ${hold.ba_number}`} description={`${hold.item_name} · ${hold.lot_code} · HOLD ${qty(hold.held_qty, hold.uom)}`} />
        <div className="flex flex-col gap-3">
          <p className="text-xs text-muted-foreground">BA yang sudah ditandatangani. PDF, JPEG, PNG, atau WebP, maks. 10 MB per file.</p>
          {files.length > 0 && (
            <ul aria-label="File BA" className="flex flex-col gap-1">
              {files.map(({ id, file }) => (
                <li key={id} className="flex flex-col gap-1 rounded-md border border-border px-2 py-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-xs font-bold">{file.name}</span>
                    <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                      {formatFileSize(file.size)}
                      <Button type="button" variant="ghost" size="icon" className="size-8 max-sm:size-11" disabled={busy} aria-label={`Hapus ${file.name}`}
                        onClick={() => { setProblem(null); setFiles(files.filter((entry) => entry.id !== id)); choose.current?.focus(); }}>
                        <X className="size-4" aria-hidden />
                      </Button>
                    </span>
                  </div>
                  {problem?.file === id && <p role="alert" className="text-xs text-destructive">{problem.message}</p>}
                </li>
              ))}
            </ul>
          )}
          <div className="flex items-center justify-between gap-2">
            <Button ref={choose} type="button" variant="outline" size="sm" className="max-sm:h-11" disabled={busy || total >= QC_BA_MAX_ACTIVE} onClick={() => input.current?.click()}>
              <FileUp className="size-3.5" aria-hidden /> Pilih File
            </Button>
            <span aria-live="polite" className="text-xs tabular-nums text-muted-foreground">{total} dari {QC_BA_MAX_ACTIVE} file</span>
          </div>
          <input ref={input} type="file" multiple accept={QC_ATTACHMENT_ACCEPT} className="hidden" tabIndex={-1} aria-label="File BA bertanda tangan"
            onChange={(event) => { const chosen = Array.from(event.target.files ?? []); event.target.value = ""; add(chosen); }} />
          <QCFormError message={problem && !problem.file ? problem.message : undefined} />
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" disabled={busy} onClick={() => void send()}>{busy ? "Mengunggah…" : "Unggah"}</Button>
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onClose}>{sent > 0 ? "Tutup" : "Batal"}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
