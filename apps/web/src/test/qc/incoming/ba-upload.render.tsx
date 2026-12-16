import type { ReactNode } from "react";
import { BaUploadNotice, BaUploadProvider, useBaUpload } from "@/features/qc/incoming/components/ba-upload-provider";
import type { BaHold } from "@/features/qc/incoming/incoming-decision-forms";
import { useIncomingBaUpload } from "@/features/qc/incoming/use.ba-upload";

type WithBaUploadProps = { slug?: string; children: ReactNode };

/** The part of the Incoming page that owns "Unggah BA". */
export function WithBaUpload({ slug = "inc-1", children }: WithBaUploadProps) {
  return <BaUploadProvider upload={useIncomingBaUpload(slug)}>{children}</BaUploadProvider>;
}

/** An opener of "Unggah BA" on the page, with the notice of the page. */
export function BaOpener({ hold }: { hold: BaHold }) {
  const upload = useBaUpload();
  return <><h1>Incoming</h1><BaUploadNotice /><button type="button" onClick={() => upload.open(hold)}>Buka {hold.lot_code}</button></>;
}
