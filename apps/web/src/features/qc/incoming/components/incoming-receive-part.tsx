import { useState } from "react";
import { useSetAtom } from "jotai";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { notificationAtom } from "@/shared/store";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { useIncomingReceive, useIncomingReceiveSlot } from "../use.incoming";

/** The "Terima Fisik" part of the Incoming page: the attempt, its saved refresh, and the read of its dialog (FS12-1, AB28). */
export type IncomingReceivePart = {
  command: ReturnType<typeof useIncomingReceive>;
  /** The receive was saved, and the read after it failed. */
  stale: boolean;
  /** Periksa Data found the uncertain receive landed: its dialog closes as a success (FS12-1). */
  landed: boolean;
  /** True while the dialog waits for its read after a 409 STALE_VERSION: the page keeps the detail through a failed read (AB28). */
  setRecovering: (pending: boolean) => void;
  /** The page keeps the detail while one of the states above is open. */
  pending: boolean;
  /** A read of the Incoming succeeded. */
  onReloaded: (incoming: ResponseQCIncomingDTO) => void;
  /** The page hides the detail: the saved refresh and the read of the dialog end. */
  clear: () => void;
};

/** Call it in the page that stays mounted while the detail hides, so the attempt outlives the dialog (FS12-1). */
export function useIncomingReceivePart(slug: string): IncomingReceivePart {
  const notify = useSetAtom(notificationAtom);
  const slot = useIncomingReceiveSlot();
  const [stale, setStale] = useState(false);
  const [landed, setLanded] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const command = useIncomingReceive(slug, slot, (fresh) => setStale(!fresh));
  // The Periksa Data reload learns whether an uncertain receive landed. A received Incoming ends the attempt as a confirmed
  // success, so no resend can commit it again (FS12-1).
  const onReloaded = (incoming: ResponseQCIncomingDTO) => {
    setStale(false);
    const attempt = slot.get();
    if (attempt?.phase !== "uncertain" || incoming.status === "AWAITING_RECEIPT" || incoming.status === "CANCELLED") return;
    slot.release(attempt.key, true);
    // The discard resets the local outcome of the attempt, so the dialog never reads it as still uncertain.
    command.discard();
    notify({ title: "QC Incoming", message: `Incoming ${incoming.incoming_number} diterima.` });
    setLanded(true);
  };
  const clear = () => {
    setStale(false);
    setRecovering(false);
  };
  return { command, stale, landed, setRecovering, pending: Boolean(command.attempt || stale || recovering), onReloaded, clear };
}

type IncomingReceiveNoticeProps = {
  receive: IncomingReceivePart;
  onReload: () => Promise<boolean>;
  /** The receive dialog is open and shows the attempt itself. */
  open: boolean;
};

/** An uncertain receive while its dialog is closed (DS-M07). */
export function IncomingReceiveNotice({ receive, onReload, open }: IncomingReceiveNoticeProps) {
  const { command } = receive;
  if (open || command.attempt?.phase !== "uncertain") return null;
  return (
    <MutationOutcomeNotice title="Status penyimpanan belum pasti" description="Buka Terima Fisik untuk memastikan status."
      actionLabel={command.canResend ? "Periksa Data" : "Periksa Akses"} onAction={() => void onReload()} />
  );
}
