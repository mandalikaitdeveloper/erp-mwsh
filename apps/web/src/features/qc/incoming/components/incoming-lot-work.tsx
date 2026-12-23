import { ClipboardCheck, PackageCheck, ShieldCheck, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { lotSteps, openFullInspection, type CheckStep } from "@erp/shared/qc/incoming/final-decision-calculation";
import type { ReactNode } from "react";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { FULL_INSPECTION_WAIT, type QCTone } from "@/features/qc/components/qc-labels";
import { QCStatusBadge } from "@/features/qc/components/qc-ui";
import { isCountableLot } from "../incoming-count-forms";
import { FullInspectionMoveButton, type MoveAction } from "./full-inspection-move-card";
import { IncomingLotStatus } from "./incoming-lot-status";

type Lot = NonNullable<ResponseQCIncomingDTO["items"]>[number]["lots"][number];
type LotAction = {
  start: (lotSlug: string) => void;
  disabled: boolean;
  /** The lot of a save with an unknown result: its button opens that save again, also when the step looks done (DS-M07). */
  keptLot?: string | undefined;
};
/** What the user may start on a lot. A step without an action shows only its status. */
export type LotActions = {
  count?: LotAction | undefined; quality?: LotAction | undefined; final?: LotAction | undefined;
  /** Kepala QC moves a HOLD to a full inspection. It has its own keys, so it shows without the action of the check (full-inspection BR13). */
  move?: MoveAction | undefined;
};

type Badge = { label: string; tone: QCTone };
const checkBadge = (step: CheckStep, checks: readonly { reversed: boolean }[]): Badge => {
  if (step === "DONE") return { label: "Selesai", tone: "success" };
  if (step === "HOLD") return { label: "Hold", tone: "warning" };
  const done = checks.filter((check) => !check.reversed).length;
  return done > 0 ? { label: `Menunggu cek ke-${done + 1}`, tone: "info" } : { label: "Belum dicek", tone: "neutral" };
};

/**
 * A ready lot without a supplier batch says so in place of its wait for the release (final-decision BR43, ui.md:47). An internal
 * number is a batch (BR60): a marked lot has it in `supplier_batch`, so it never shows "Batch supplier belum diisi".
 */
const finalBadge = (step: ReturnType<typeof lotSteps>["final"], lot: Lot): Badge => {
  if (step === "DONE") return { label: "Selesai", tone: "success" };
  if (step !== "READY") return { label: "Menunggu kedua cek", tone: "neutral" };
  return { label: lot.supplier_batch === null ? "Batch supplier belum diisi" : "Menunggu keputusan rilis", tone: "warning" };
};

type StepProps = { name: string; icon: LucideIcon; badge: Badge; open: boolean; action: LotAction | undefined; lot: Lot; held?: boolean; waits?: boolean; holdBa?: ReactNode; holdMove?: ReactNode };

/**
 * One step of a lot: its button while the user may start it, otherwise its name; then its status. A held step has its BA, its
 * follow-up (BR34), and its move. A HOLD that waits for its full inspection takes the result instead (full-inspection BR5).
 */
function Step({ name, icon: Icon, badge, open, action, lot, held = false, waits = false, holdBa, holdMove }: StepProps) {
  if (held) {
    return (
      <li className="flex flex-col gap-1 rounded-md border border-warning/40 px-3 py-2">
        <div className="flex items-center justify-between gap-3">
          <span className="flex min-h-8 items-center text-xs font-semibold"><Icon className="mr-1.5 size-3.5 text-muted-foreground" aria-hidden /> {name}</span>
          <QCStatusBadge {...badge} />
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {action && <Button type="button" size="sm" variant="outline" className="max-sm:h-11" aria-description={`${name} ${lot.lot_code}`} disabled={action.disabled} onClick={() => action.start(lot.slug)}>{waits ? "Isi Hasil" : "Tindak Lanjut Hold"}</Button>}
          {holdMove}
          {holdBa}
        </div>
      </li>
    );
  }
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
export function IncomingLotWork({ lot, uom, actions, countBa, qualityBa }: {
  lot: Lot; uom: string | null; actions: LotActions;
  /** "Unduh BA" of an open HOLD of each check. */
  countBa?: ReactNode; qualityBa?: ReactNode;
}) {
  const received = lot.counted_at !== null || isCountableLot(lot);
  if (!received) return <QCStatusBadge label="Penerimaan dikoreksi" tone="neutral" />;
  const steps = lotSteps(lot);
  const countWaits = steps.count === "HOLD" && openFullInspection(lot.counts) !== null;
  const qualityWaits = steps.quality === "HOLD" && openFullInspection(lot.decisions) !== null;
  const kept = [actions.quality, actions.final].some((action) => action?.keptLot === lot.slug);
  if (steps.count === "DONE" && steps.final === "DONE" && !kept) return <IncomingLotStatus lot={lot} uom={uom} />;
  return (
    <div className="flex w-full min-w-0 flex-col gap-2 lg:flex-1">
      <ul aria-label={`Pekerjaan ${lot.lot_code}`} className="grid gap-2 lg:grid-cols-3">
        <Step name="Cek Kuantitas" icon={ClipboardCheck} badge={countWaits ? FULL_INSPECTION_WAIT.COUNT : checkBadge(steps.count, lot.counts)} open={steps.count !== "DONE"} action={actions.count} lot={lot} held={steps.count === "HOLD"} waits={countWaits} holdBa={countBa}
          holdMove={actions.move && <FullInspectionMoveButton action={actions.move} lot={lot} check="COUNT" />} />
        <Step name="Cek Kualitas" icon={ShieldCheck} badge={qualityWaits ? FULL_INSPECTION_WAIT.QUALITY : checkBadge(steps.quality, lot.decisions)} open={steps.quality !== "DONE"} action={actions.quality} lot={lot} held={steps.quality === "HOLD"} waits={qualityWaits} holdBa={qualityBa}
          holdMove={actions.move && <FullInspectionMoveButton action={actions.move} lot={lot} check="QUALITY" />} />
        {/* The dialog still opens and names the way to the batch (final-decision BR43, ui.md → Batch gate). */}
        <Step name="Keputusan Akhir" icon={PackageCheck} badge={finalBadge(steps.final, lot)} open={steps.final === "READY"} action={actions.final} lot={lot} />
      </ul>
      {/* The rest of a partly decided older lot keeps its result. An open HOLD is on its own step. */}
      {lot.hold_qty > 0 && lot.quality_status !== "HOLD" && <div><IncomingLotStatus lot={lot} uom={uom} /></div>}
    </div>
  );
}
