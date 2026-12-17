import { ClipboardCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import type { IncomingCountPart } from "../use.incoming-count";
import { CountSavedNotice, CountStatusNotice } from "./count-lot-dialog";
import { IncomingCountCorrectionDialog } from "./incoming-count-correction-dialog";
import { IncomingCountDialog } from "./incoming-count-dialog";

// The count part of the Incoming page. The page decides who may count; the button, the notices, and the dialogs live here.

/** The first step of the lots, so it is the primary action while a lot waits for it. */
export function IncomingCountButton({ onClick, disabled }: { onClick: () => void; disabled: boolean }) {
  return (
    <Button type="button" size="sm" disabled={disabled} onClick={onClick}>
      <ClipboardCheck className="mr-1.5 size-3.5" aria-hidden /> Cek Kuantitas
    </Button>
  );
}

/** The unknown or unread result of a count while its dialog is closed (DS-M07). `allowed`: the user may count. */
export function IncomingCountNotice({ count, allowed, reload }: { count: IncomingCountPart; allowed: boolean; reload: () => Promise<boolean> }) {
  const { command, saved } = count.recovery;
  if (count.target) return null;
  if (saved === "failed") return <CountSavedNotice reload={reload} />;
  if (!count.uncertain) return null;
  const resend = () => {
    // The dialog shows the entries of the attempt while the answer is awaited, and its errors after a refusal.
    count.open({ kind: "COUNT" });
    const sent = command.attempt?.payload;
    command.resend().then((result) => {
      if (!result.sent) return;
      if (sent && !("correction_kind" in sent.body)) count.finish(sent.lot.slug);
      else count.close();
    }).catch(() => undefined);
  };
  return (
    <div className="flex flex-col gap-2">
      <CountStatusNotice canResend={command.canResend && allowed} busy={command.isSaving} reload={reload} />
      {command.canResend && allowed && <Button type="button" size="sm" variant="outline" className="w-fit max-sm:h-11" disabled={command.isSaving} onClick={resend}>Kirim Ulang</Button>}
    </div>
  );
}

/** Mount it at the page root: the correction opens from another tab than the count. */
export function IncomingCountDialogs({ incoming, count, reload }: { incoming: ResponseQCIncomingDTO; count: IncomingCountPart; reload: () => Promise<boolean> }) {
  const shared = { incoming, recovery: count.recovery, reload, onClose: count.close };
  if (count.target === null) return null;
  return count.target.kind === "COUNT" ? <IncomingCountDialog {...shared} onFinish={count.finish} /> : <IncomingCountCorrectionDialog {...shared} target={count.target} />;
}
