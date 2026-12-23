import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import type { PermissionKey } from "@/shared/permissions";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import type { DecisionRecovery, DecisionView } from "../use.incoming-decision-recovery";
import { IncomingDecisionDialog } from "./incoming-decision-dialog";
import { IncomingFinalDialog } from "./incoming-final-dialog";
import { DecisionStatusNotice } from "./incoming-decision-status";

/** The decision part of the Incoming page. The page owns its state, so it outlives the dialog (L472). */
export type IncomingDecisionPart = {
  recovery: DecisionRecovery;
  /** The open dialog: "Cek Kualitas" or "Keputusan Akhir". */
  open: DecisionView | null;
  /** The lot that the user chose for it. */
  lot: string | undefined;
  show: (view: DecisionView | null, lotSlug?: string) => void;
  /** The keys of "Cek Kualitas", and whether the user holds them. */
  permissions: PermissionKey[];
  allowed: boolean;
  /** The keys of "Keputusan Akhir": the release of a lot has its own key (final-decision BR36). */
  finalPermissions: PermissionKey[];
  finalAllowed: boolean;
};

/** The uncertain decision on the page while its dialog is closed (DS-M07). */
export function IncomingDecisionNotice({ decision: { recovery, open, show, permissions, finalPermissions } }: { decision: IncomingDecisionPart }) {
  const { command, reload } = recovery;
  if (!command.attempt?.replay || open) return null;
  const resend = () => {
    // The kept attempt opens its own dialog, whatever the page asks for.
    show("QUALITY");
    void command.resend().then((result) => { if (result.sent) show(null); }).catch(() => undefined);
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <DecisionStatusNotice canResend={command.canResend} busy={command.isSaving} reload={reload} />
      {command.canResend && <Can allOf={command.attempt.payload.kind === "FINAL" ? finalPermissions : permissions}>
        <Button size="sm" variant="outline" disabled={command.isSaving} onClick={resend}>Kirim Ulang</Button>
      </Can>}
    </div>
  );
}

/** `visible`: the page shows the detail. The dialogs stay mounted, so a hidden detail does not end its attempt. */
export function IncomingDecisionDialogs({ decision: { recovery, open, lot, show, permissions, allowed, finalPermissions, finalAllowed }, incoming, visible, onEditBatch }: {
  decision: IncomingDecisionPart;
  incoming: ResponseQCIncomingDTO;
  visible: boolean;
  /** Opens "Ubah Terima Fisik" in place of the decision; undefined when the page does not offer it (final-decision BR46). */
  onEditBatch: (() => void) | undefined;
}) {
  const shown = visible ? open : null;
  const editBatch = onEditBatch && (() => { show(null); onEditBatch(); });
  return <>
    <Can allOf={permissions}>
      <IncomingDecisionDialog {...recovery} incoming={incoming} initialLot={lot} open={shown === "QUALITY" && allowed} onOpenChange={(next) => show(next ? "QUALITY" : null)} onFinal={(next) => show(finalAllowed ? "FINAL" : null, next)} onEditBatch={editBatch} />
    </Can>
    <Can allOf={finalPermissions}>
      <IncomingFinalDialog incoming={incoming} recovery={recovery} initialLot={lot} open={shown === "FINAL" && finalAllowed} onClose={() => show(null)} onEditBatch={editBatch} />
    </Can>
  </>;
}
