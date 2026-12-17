import { PackageCheck, ShieldCheck } from "lucide-react";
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
  show: (view: DecisionView | null) => void;
  /** Both keys of the two dialogs, and whether the user holds them. */
  permissions: PermissionKey[];
  allowed: boolean;
};

const STEP = {
  QUALITY: { label: "Cek Kualitas", icon: ShieldCheck },
  FINAL: { label: "Keputusan Akhir", icon: PackageCheck },
} as const;

type IncomingDecisionButtonProps = {
  step: DecisionView;
  /** An earlier step of the lots comes first, so this one is not the primary action (DS-B01). */
  secondary: boolean;
  onClick: () => void;
};

export function IncomingDecisionButton({ step, secondary, onClick }: IncomingDecisionButtonProps) {
  const { label, icon: Icon } = STEP[step];
  return (
    <Button type="button" size="sm" variant={secondary ? "outline" : "default"} onClick={onClick}>
      <Icon className="mr-1.5 size-3.5" aria-hidden /> {label}
    </Button>
  );
}

/** The uncertain decision on the page while its dialog is closed (DS-M07). */
export function IncomingDecisionNotice({ decision: { recovery, open, show, permissions } }: { decision: IncomingDecisionPart }) {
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
      {command.canResend && <Can allOf={permissions}>
        <Button size="sm" variant="outline" disabled={command.isSaving} onClick={resend}>Kirim Ulang</Button>
      </Can>}
    </div>
  );
}

/** `visible`: the page shows the detail. The dialogs stay mounted, so a hidden detail does not end its attempt. */
export function IncomingDecisionDialogs({ decision: { recovery, open, show, permissions, allowed }, incoming, visible }: {
  decision: IncomingDecisionPart;
  incoming: ResponseQCIncomingDTO;
  visible: boolean;
}) {
  const shown = visible && allowed ? open : null;
  return (
    <Can allOf={permissions}>
      <IncomingDecisionDialog {...recovery} incoming={incoming} open={shown === "QUALITY"} onOpenChange={(next) => show(next ? "QUALITY" : null)} onFinal={() => show("FINAL")} />
      <IncomingFinalDialog incoming={incoming} recovery={recovery} open={shown === "FINAL"} onClose={() => show(null)} />
    </Can>
  );
}
