import { createContext, useContext, type ReactNode } from "react";
import { QCCommandNotice, QCSavedNotice } from "@/features/qc/components/qc-command-notice";
import type { BaUpload } from "../use.ba-upload";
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

/** The unknown or unread result of an upload while its dialog is closed (DS-M07). */
export function BaUploadNotice() {
  const upload = useBaUpload();
  if (upload.shown) return null;
  if (upload.uncertain) {
    return <QCCommandNotice command={upload.command} subject="unggahan BA" onCheck={() => void upload.check()} open={{ label: "Lihat Unggahan BA", onClick: upload.reopen }} />;
  }
  return upload.saved === "failed" ? <QCSavedNotice what="BA" onReload={() => void upload.check()} /> : null;
}
