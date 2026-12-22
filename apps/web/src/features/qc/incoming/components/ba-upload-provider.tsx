import { createContext, useContext, type ReactNode } from "react";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { QCCommandNotice, QCSavedNotice } from "@/features/qc/components/qc-command-notice";
import type { BaUpload, BaUploadRefused } from "../use.ba-upload";
import { DecisionBaUploadDialog } from "./decision-ba-upload-dialog";

const BaUploadContext = createContext<BaUpload | null>(null);

/** The "Unggah BA" of the page. Each opener below the provider uses the same files and the same attempt. */
export function useBaUpload(): BaUpload {
  const upload = useContext(BaUploadContext);
  if (!upload) throw new Error("useBaUpload needs a BaUploadProvider");
  return upload;
}

type BaUploadProviderProps = { upload: BaUpload; children: ReactNode };

export function BaUploadProvider({ upload, children }: BaUploadProviderProps) {
  return (
    <BaUploadContext value={upload}>
      {children}
      {upload.shown && upload.session && <DecisionBaUploadDialog upload={upload} session={upload.session} />}
    </BaUploadContext>
  );
}

// The counts are about this choice of files only, because another account can have stored a file too (form-templates AB7).
const refusedText = ({ ba_number, stored, total }: BaUploadRefused) => (stored === 0
  ? `Data lot berubah. Tidak ada file dari pilihan ini yang terunggah untuk BA ${ba_number}. Periksa file yang sudah tersimpan dan cocokkan BA terbaru dengan BA yang ditandatangani, lalu unggah file yang belum ada.`
  : `Data lot berubah. ${stored} dari ${total} file pilihan ini terunggah untuk BA ${ba_number}. Periksa file yang tersimpan, lalu unggah sisanya dari halaman Incoming.`);

/** The refused, unknown, or unread result of an upload while its dialog is closed (DS-M01, DS-M07). */
export function BaUploadNotice() {
  const upload = useBaUpload();
  if (upload.shown) return null;
  if (upload.uncertain) {
    return <QCCommandNotice command={upload.command} subject="unggahan BA" onCheck={() => void upload.check()} open={{ label: "Lihat Unggahan BA", onClick: upload.reopen }} />;
  }
  if (upload.refused) {
    // One strip: the failed refresh of an own stored file adds its action here.
    const reload = upload.saved === "failed" ? { actionLabel: "Muat Ulang", onAction: () => void upload.check() } : {};
    return <MutationOutcomeNotice description={refusedText(upload.refused)} {...reload} />;
  }
  return upload.saved === "failed" ? <QCSavedNotice what="BA" onReload={() => void upload.check()} /> : null;
}
