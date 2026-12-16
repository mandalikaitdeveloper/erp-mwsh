import { ShieldCheck } from "lucide-react";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import type { PermissionKey } from "@/shared/permissions";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import type { DecisionRecovery } from "../use.incoming-decision-recovery";
import { IncomingDecisionDialog } from "./incoming-decision-dialog";
import { DecisionStatusNotice } from "./incoming-decision-status";

/** The decision part of the Incoming page. The page owns its state, so it outlives the dialog (L472). */
export type IncomingDecisionPart = {
  recovery: DecisionRecovery;
  open: boolean;
  show: (open: boolean) => void;
  /** Both keys of "Keputusan Kualitas", and whether the user holds them. */
  permissions: PermissionKey[];
  allowed: boolean;
};

/** `secondary`: another action of the page comes first, so this one is not the primary action (DS-B01). */
export function IncomingDecisionButton({ secondary, onClick }: { secondary: boolean; onClick: () => void }) {
  return (
    <Button type="button" size="sm" variant={secondary ? "outline" : "default"} onClick={onClick}>
      <ShieldCheck className="mr-1.5 size-3.5" aria-hidden /> Keputusan Kualitas
    </Button>
  );
}

/** The uncertain decision on the page while its dialog is closed (DS-M07). */
export function IncomingDecisionNotice({ decision: { recovery, open, show, permissions } }: { decision: IncomingDecisionPart }) {
  const { command, reload } = recovery;
  if (!command.attempt?.replay || open) return null;
  const resend = () => {
    show(true);
    void command.resend().then((result) => { if (result.sent) show(false); }).catch(() => undefined);
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <DecisionStatusNotice canResend={command.canResend} busy={command.isSaving} reload={reload} />
      {command.canResend && <Can allOf={permissions}>
        <Button size="sm" variant="outline" disabled={command.isSaving} onClick={resend}>Kirim Ulang</Button>
      </Can>}
    </div>
  );
}

/** `visible`: the page shows the detail. The dialog stays mounted, so a hidden detail does not end its attempt. */
export function IncomingDecisionDialogs({ decision: { recovery, open, show, permissions, allowed }, incoming, visible }: {
  decision: IncomingDecisionPart;
  incoming: ResponseQCIncomingDTO;
  visible: boolean;
}) {
  return (
    <Can allOf={permissions}>
      <IncomingDecisionDialog {...recovery} incoming={incoming} onOpenChange={show} open={open && visible && allowed} />
    </Can>
  );
}
