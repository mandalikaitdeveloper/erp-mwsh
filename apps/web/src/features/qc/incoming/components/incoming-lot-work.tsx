import { ClipboardCheck, PackageCheck, ShieldCheck, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { lotSteps, type CheckStep } from "@erp/shared/qc/incoming/final-decision-calculation";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import type { QCTone } from "../../components/qc-labels";
import { QCStatusBadge } from "../../components/qc-ui";
import { isCountableLot } from "../incoming-count-forms";
import { IncomingLotStatus } from "./incoming-lot-status";

type Lot = NonNullable<ResponseQCIncomingDTO["items"]>[number]["lots"][number];
type LotAction = {
  start: (lotSlug: string) => void;
  disabled: boolean;
  /** The lot of a save with an unknown result: its button opens that save again, also when the step looks done (DS-M07). */
  keptLot?: string | undefined;
};
/** What the user may start on a lot. A step without an action shows only its status. */
export type LotActions = { count?: LotAction | undefined; quality?: LotAction | undefined; final?: LotAction | undefined };

type Badge = { label: string; tone: QCTone };
const checkBadge = (step: CheckStep, checks: readonly { reversed: boolean }[]): Badge => {
  if (step === "DONE") return { label: "Selesai", tone: "success" };
  if (step === "HOLD") return { label: "Hold", tone: "warning" };
  const done = checks.filter((check) => !check.reversed).length;
  return done > 0 ? { label: `Menunggu cek ke-${done + 1}`, tone: "info" } : { label: "Belum dicek", tone: "neutral" };
};

/** One step of a lot: its button while the user may start it, otherwise its name; then its status. */
function Step({ name, icon: Icon, badge, open, action, lot }: { name: string; icon: LucideIcon; badge: Badge; open: boolean; action: LotAction | undefined; lot: Lot }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-md border border-border px-3 py-2">
      {action && (open || action.keptLot === lot.slug) ? (
        <Button type="button" size="sm" variant="outline" className="max-sm:h-11" aria-description={lot.lot_code} disabled={action.disabled} onClick={() => action.start(lot.slug)}>
          <Icon className="mr-1.5 size-3.5" aria-hidden /> {name}
        </Button>
      ) : (
        <span className="flex min-h-8 items-center text-xs font-semibold"><Icon className="mr-1.5 size-3.5 text-muted-foreground" aria-hidden /> {name}</span>
      )}
      <QCStatusBadge {...badge} />
    </li>
  );
}

/** The two checks of one lot, in any order, and the final decision that waits for both (final-decision BR28). */
export function IncomingLotWork({ lot, uom, actions }: { lot: Lot; uom: string | null; actions: LotActions }) {
  const received = lot.counted_at !== null || isCountableLot(lot);
  if (!received) return <QCStatusBadge label="Penerimaan dikoreksi" tone="neutral" />;
  const steps = lotSteps(lot);
  const kept = [actions.quality, actions.final].some((action) => action?.keptLot === lot.slug);
  if (steps.count === "DONE" && steps.final === "DONE" && !kept) return <IncomingLotStatus lot={lot} uom={uom} />;
  return (
    <div className="flex w-full min-w-0 flex-col gap-2 lg:flex-1">
      <ul aria-label={`Pekerjaan ${lot.lot_code}`} className="grid gap-2 lg:grid-cols-3">
        <Step name="Cek Kuantitas" icon={ClipboardCheck} badge={checkBadge(steps.count, lot.counts)} open={steps.count !== "DONE"} action={actions.count} lot={lot} />
        <Step name="Cek Kualitas" icon={ShieldCheck} badge={checkBadge(steps.quality, lot.decisions)} open={steps.quality !== "DONE"} action={actions.quality} lot={lot} />
        <Step name="Keputusan Akhir" icon={PackageCheck} open={steps.final === "READY"} action={actions.final} lot={lot}
          badge={steps.final === "DONE" ? { label: "Selesai", tone: "success" } : steps.final === "READY" ? { label: "Siap diputuskan", tone: "info" } : { label: "Menunggu kedua cek", tone: "neutral" }} />
      </ul>
      {/* The rest of a partly decided older lot keeps its result. An open HOLD is on its own step. */}
      {lot.hold_qty > 0 && lot.quality_status !== "HOLD" && <div><IncomingLotStatus lot={lot} uom={uom} /></div>}
    </div>
  );
}
