import { CircleCheck, OctagonAlert } from "lucide-react";
import type { QCDecisionRecommendationDTO } from "@erp/shared/enums";
import type { DecisionPlan } from "@erp/shared/qc/incoming/decision-calculation";
import { cn, formatNumber } from "@/lib/utils";
import type { SpecialTestOnHold } from "../incoming-decision-forms";

const VIEW = {
  ACCEPT: { label: "Rekomendasi: Terima", icon: CircleCheck, tone: "border-success/25 bg-success/10 text-success" },
  HOLD: { label: "Rekomendasi: HOLD", icon: OctagonAlert, tone: "border-destructive/25 bg-destructive/10 text-destructive" },
} as const;

type DecisionRecommendationProps = {
  recommendation: QCDecisionRecommendationDTO | null;
  /** Total Reject of the sample. */
  defectQty: number;
  plan: DecisionPlan | null;
  /** The check has special tests: the visual line names its test (special-test BR9). */
  hasSpecialTests?: boolean;
  /** The special tests at or above their Re, which a HOLD names (special-test AC19). */
  specialTests?: readonly SpecialTestOnHold[];
};

/** BR37: what the numbers recommend. QC decides. The region stays mounted, so a screen reader hears each change. */
export function DecisionRecommendation({ recommendation, defectQty, plan, hasSpecialTests = false, specialTests = [] }: DecisionRecommendationProps) {
  const view = recommendation && VIEW[recommendation];
  // special-test BR9: the visual line tells its own limit; a special test can hold the lot alone.
  const visualHold = plan !== null && defectQty > plan.ac;
  return (
    <div aria-live="polite">
      {view && plan && (
        <div className={cn("flex gap-3 rounded-md border px-4 py-3 text-sm", view.tone)}>
          <view.icon className="mt-0.5 size-4 shrink-0" aria-hidden />
          <div>
            <p className="font-bold">{view.label}</p>
            <p>
              {hasSpecialTests && "Uji Visual: "}{formatNumber(defectQty)} issue dari {formatNumber(plan.sample_size)} unit,{" "}
              {visualHold ? `tolak mulai ${formatNumber(plan.ac + 1)}.` : `terima sampai ${formatNumber(plan.ac)}.`}
            </p>
            {specialTests.map((test) => (
              <p key={test.position}>{`${test.name}: ${formatNumber(test.defect_qty)} cacat, batas ${formatNumber(test.ac)}`}</p>
            ))}
            {recommendation === "HOLD" && <p>Release di atas batas ini wajib memakai alasan. Alasan tercetak di Laporan Kualitas.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
