import type { UseFormReturn } from "react-hook-form";
import { InputForm } from "@/components/ui/form/input";
import { formatNumber } from "@/lib/utils";
import { qty } from "@/features/qc/qc-format";
import {
  checkedQuantity, holdSample, sortMoveNeedsReason, sortResultBlocker, type DecisionContext, type DecisionFormValues, type IncomingLot,
} from "../incoming-decision-forms";
import type { ShownDefectPhoto } from "./defect-photo-dialog";
import { DestructiveSortWarning } from "./full-inspection-move-card";
import { Amount, CARD, CheckDefectLines, NotesInput, shownGood, Sign, TotalIssueInput } from "./incoming-decision-lot";
import { touchField } from "./lot-fields";

type SortResultFormProps = {
  form: UseFormReturn<DecisionFormValues>;
  values: DecisionFormValues;
  context: DecisionContext;
  lot: IncomingLot;
  onPreparing: (change: 1 | -1) => void;
  onOpenPhoto: (photo: ShownDefectPhoto) => void;
};

/** "Hasil Sortir 100%" (full-inspection ui.md): what the sample found, then the checked quantity and the issues of the whole rest (BR6, BR7). */
export function SortResultForm({ form, values, context, lot, onPreparing, onOpenPhoto }: SortResultFormProps) {
  const { hold, first, uom, counted } = context;
  if (!hold) return null;
  const { plan, defectQty } = holdSample(hold, first);
  const blocker = sortResultBlocker(context);
  const good = shownGood(values, context);
  return (
    <>
      {plan && defectQty !== null && (
        <p className={CARD}>
          {`Sampel: ${formatNumber(defectQty)} issue dari ${formatNumber(plan.sample_size)} unit.${counted ? ` Sisa yang disortir: ${qty(checkedQuantity(context), uom)}` : ""}`}
        </p>
      )}
      {sortMoveNeedsReason(hold) && <DestructiveSortWarning />}
      {blocker !== null ? <p role="status" className="rounded-md border border-warning/40 px-3 py-2.5 text-sm">{blocker}</p> : (
        <>
          <section role="group" aria-labelledby="sort-result" className={CARD}>
            <div>
              <h3 id="sort-result" className="text-sm font-semibold text-foreground">Hasil sortir</h3>
              <p className="text-xs text-muted-foreground">Isi jumlah yang diperiksa dan jumlah issue. Good terhitung otomatis. Isi 0 bila tidak ada issue.</p>
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto_auto] items-start gap-x-3">
              <InputForm name="checked_qty" control={form.control} label="Jumlah diperiksa" required inputMode="numeric" autoComplete="off" className={touchField}
                suffix={uom && <span className="text-xs text-muted-foreground">{uom}</span>} />
              <Sign>−</Sign>
              <TotalIssueInput form={form} context={context} label="Total Issue" />
              <Sign>=</Sign>
              <Amount id="checked-good" label="Good" htmlFor="checked_qty total_reject_qty">{good === null ? "—" : qty(good, uom)}</Amount>
            </div>
          </section>
          <CheckDefectLines form={form} values={values} context={context} lot={lot} onPreparing={onPreparing} onOpenPhoto={onOpenPhoto} />
          <NotesInput form={form} />
        </>
      )}
    </>
  );
}
