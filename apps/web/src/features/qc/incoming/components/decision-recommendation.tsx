import { CircleCheck, OctagonAlert } from "lucide-react";
import type { QCDecisionRecommendationDTO } from "@erp/shared/enums";
import type { DecisionPlan } from "@erp/shared/qc/incoming/decision-calculation";
import { cn, formatNumber } from "@/lib/utils";

const VIEW = {
  ACCEPT: { label: "Rekomendasi: Terima", icon: CircleCheck, tone: "border-success/25 bg-success/10 text-success" },
  HOLD: { label: "Rekomendasi: HOLD", icon: OctagonAlert, tone: "border-destructive/25 bg-destructive/10 text-destructive" },
} as const;

type DecisionRecommendationProps = {
  recommendation: QCDecisionRecommendationDTO | null;
  /** Total Reject of the sample. */
  defectQty: number;
  plan: DecisionPlan | null;
};

/** BR37: what the numbers recommend. QC decides. The region stays mounted, so a screen reader hears each change. */
export function DecisionRecommendation({ recommendation, defectQty, plan }: DecisionRecommendationProps) {
  const view = recommendation && VIEW[recommendation];
  return (
    <div aria-live="polite">
      {view && plan && (
        <div className={cn("flex gap-3 rounded-md border px-4 py-3 text-sm", view.tone)}>
          <view.icon className="mt-0.5 size-4 shrink-0" aria-hidden />
          <div>
            <p className="font-bold">{view.label}</p>
            <p>
              {formatNumber(defectQty)} reject dari {formatNumber(plan.sample_size)} unit,{" "}
              {recommendation === "HOLD" ? `tolak mulai ${formatNumber(plan.ac + 1)}.` : `terima sampai ${formatNumber(plan.ac)}.`}
            </p>
            {recommendation === "HOLD" && <p>Release di atas batas ini wajib memakai alasan. Alasan tercetak di Laporan Kualitas.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
