import type { ReactNode } from "react";
import type { ResponseQCHoldActionDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { BaUploadNotice, BaUploadProvider, useBaUpload } from "@/features/qc/incoming/components/ba-upload-provider";
import { HoldActionNotice, HoldActionProvider, useHoldAction } from "@/features/qc/incoming/components/hold-action-provider";
import type { BaHold } from "@/features/qc/incoming/incoming-decision-forms";
import { useIncomingBaUpload } from "@/features/qc/incoming/use.ba-upload";
import { useIncomingHoldAction } from "@/features/qc/incoming/use.incoming-hold-action";

type WithBaUploadProps = { slug?: string; children: ReactNode };

/** The parts of the Incoming page that own "Unggah BA" and "Isi Berita Acara". */
export function WithBaUpload({ slug = "inc-1", children }: WithBaUploadProps) {
  return (
    <BaUploadProvider upload={useIncomingBaUpload(slug)}>
      <HoldActionProvider holdAction={useIncomingHoldAction(slug)}>{children}</HoldActionProvider>
    </BaUploadProvider>
  );
}

/** An opener of "Unggah BA" on the page, with the notice of the page. */
export function BaOpener({ hold }: { hold: BaHold }) {
  const upload = useBaUpload();
  return <><h1>Incoming</h1><BaUploadNotice /><button type="button" onClick={() => upload.open(hold)}>Buka {hold.lot_code}</button></>;
}

/** An opener of "Isi Berita Acara" on the page, with the notice of the page. */
export function HoldActionOpener({ hold, texts }: { hold: BaHold; texts: ResponseQCHoldActionDTO | null }) {
  const holdAction = useHoldAction();
  return <><h1>Incoming</h1><HoldActionNotice /><button type="button" onClick={() => holdAction.open(hold, texts)}>Isi {hold.ba_number}</button></>;
}
