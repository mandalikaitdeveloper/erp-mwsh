import type { ReactNode } from "react";
import { OctagonAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { formatNumber } from "@/lib/utils";
import { activeBaFiles, baHoldOf, holdSample, type DecisionContext, type DecisionLotRow } from "../incoming-decision-forms";
import { StoredDefectLines } from "./decision-defect-lines";
import type { ShownDefectPhoto } from "./defect-photo-dialog";
import { LotBaSection, type HoldDialog } from "./lot-ba-section";

type DecisionHoldPanelProps = {
  context: DecisionContext;
  row: DecisionLotRow;
  onOpen: (dialog: HoldDialog) => void;
  onPrint: (hold: NonNullable<DecisionContext["hold"]>) => void;
  printing: boolean;
  onOpenPhoto: (photo: ShownDefectPhoto) => void;
  /** What the follow-up still waits for, such as the supplier batch of "Tolak seluruh lot" (ui.md → Batch gate). */
  notice?: ReactNode;
};

/** A lot that the quality check holds (D12): why it is held, and its BA. The form below it decides the lot (BR53). */
export function DecisionHoldPanel({ context, row, onOpen, onPrint, printing, onOpenPhoto, notice }: DecisionHoldPanelProps) {
  const { hold, first } = context;
  if (!hold) return null;
  const { plan, defectQty, defects } = holdSample(hold, first);
  return (
    <>
      {notice}
      <Alert variant="destructive" role="status" className="rounded-md border-destructive/25 bg-destructive/10">
        <OctagonAlert aria-hidden />
        <AlertTitle>Lot ditahan.</AlertTitle>
        <AlertDescription>
          {plan && defectQty !== null && <p>{formatNumber(defectQty)} issue dari {formatNumber(plan.sample_size)} unit, tolak mulai {formatNumber(plan.re)}.</p>}
          {hold.deviation_reason && <p className="break-words">Alasan: {hold.deviation_reason}</p>}
        </AlertDescription>
      </Alert>
      <StoredDefectLines title={plan ? "Issue sampel" : "Issue"} defects={defects} uom={plan ? null : context.uom} onOpenPhoto={onOpenPhoto} />
      <LotBaSection hold={baHoldOf(row, hold)} files={activeBaFiles(hold)} onOpen={onOpen} printing={printing} onPrint={() => onPrint(hold)} />
    </>
  );
}
