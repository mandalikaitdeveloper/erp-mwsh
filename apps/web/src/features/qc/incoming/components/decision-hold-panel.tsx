import type { ReactNode } from "react";
import { OctagonAlert } from "lucide-react";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { formatNumber } from "@/lib/utils";
import type { PresentQualityHold } from "../incoming-ba-state";
import { activeBaFiles, baHoldOf, holdSample, type DecisionContext } from "../incoming-decision-forms";
import { StoredDefectLines } from "./decision-defect-lines";
import type { ShownDefectPhoto } from "./defect-photo-dialog";
import { isVisualDefect, ownSpecialTests, StoredSpecialTests } from "./incoming-decision-history";
import { LotBaSection, type HoldDialog } from "./lot-ba-section";

type DecisionHoldPanelProps = {
  context: DecisionContext;
  /** The HOLD of the BA in the present detail. The rest of the panel belongs to the entries. */
  ba: PresentQualityHold | undefined;
  category: ResponseQCIncomingDTO["po"]["category"];
  /** The save of the follow-up has an unknown result (DS-M07). */
  uncertain: boolean;
  onOpen: (dialog: HoldDialog) => void;
  onPrint: (ba: PresentQualityHold) => void;
  printing: boolean;
  onOpenPhoto: (photo: ShownDefectPhoto) => void;
  /** What the follow-up still waits for, such as the supplier batch of "Tolak seluruh lot" (ui.md → Batch gate). */
  notice?: ReactNode;
};

/** A lot that the quality check holds (D12): why it is held, and its BA. The form below it decides the lot (BR53). */
export function DecisionHoldPanel({ context, ba, category, uncertain, onOpen, onPrint, printing, onOpenPhoto, notice }: DecisionHoldPanelProps) {
  const { hold, first } = context;
  if (!hold) return null;
  const { plan, defectQty, defects } = holdSample(hold, first);
  // special-test BR16: the stored special tests of the sample that the HOLD reads: its own, or those of the first decision (BR44).
  const tested = hold.sample_decision_slug === null ? hold : first ?? hold;
  const tests = ownSpecialTests(tested);
  // special-test BR15: sorting cannot check what a destructive test found, so the follow-up says so; every action stays.
  const destroyedAtRe = tests.some((test) => test.destructive && test.defect_qty >= test.sampling_plan.re);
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
      {destroyedAtRe && <p role="note" className="rounded-md border border-warning/40 px-3 py-2.5 text-sm">Uji khusus merusak sampel: sortir tidak bisa memeriksa karakteristik ini.</p>}
      <StoredDefectLines title={plan ? "Issue sampel" : "Issue"} defects={defects.filter(isVisualDefect)} uom={plan ? null : context.uom} onOpenPhoto={onOpenPhoto} />
      <StoredSpecialTests decision={tested} uom={context.uom} onOpenPhoto={onOpenPhoto} />
      {ba && <LotBaSection hold={baHoldOf(ba, ba.hold)} state={ba.state} texts={ba.hold.hold_action} category={category} files={activeBaFiles(ba.hold)} uncertain={uncertain} onOpen={onOpen} printing={printing}
        onPrint={() => onPrint(ba)} />}
    </>
  );
}
