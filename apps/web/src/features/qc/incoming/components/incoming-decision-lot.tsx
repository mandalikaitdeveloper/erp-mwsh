import type { ReactNode } from "react";
import type { UseFormReturn } from "react-hook-form";
import { CheckboxForm } from "@/components/ui/form/checkbox";
import { InputForm } from "@/components/ui/form/input";
import type { QCSamplingPlanDTO, ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { cn, formatNumber } from "@/lib/utils";
import { samplingPlanReason } from "@/features/qc/components/qc-labels";
import { QCItemIdentity, qcItemUnitText, qcQty } from "@/features/qc/components/qc-item-display";
import { holdAfterDecision, itemQtyStep, updateDecisionReject, type DecisionRow, type DecisionValues } from "../incoming-forms";
import { samplingLimits } from "./incoming-sampling-plan";

type Item = NonNullable<ResponseQCIncomingDTO["items"]>[number];

/** One lot of "Keputusan Kualitas": HOLD, the confirmed plan line, the version choice slot, and the GOOD/REJECT fields. */
export function DecisionLotFieldset({ form, item, lot, index, row, plan, loading, changed, disabled, standard }: {
  form: UseFormReturn<DecisionValues>;
  item: Item;
  lot: Item["lots"][number];
  index: number;
  row: DecisionRow;
  plan: QCSamplingPlanDTO | undefined;
  loading: boolean;
  changed: boolean;
  disabled: boolean;
  standard: ReactNode;
}) {
  const left = row.include ? holdAfterDecision(lot.hold_qty, row.good_qty, row.reject_qty) : lot.hold_qty;
  return (
    <fieldset disabled={disabled} className="flex flex-col gap-2 rounded-md border border-border p-3">
      <legend className="px-1 text-sm font-bold text-foreground">
        <QCItemIdentity row={item} /> · <span className="font-mono">{lot.lot_code}</span>
      </legend>
      <p className="text-xs text-muted-foreground">
        HOLD {qcQty(item, lot.hold_qty)} · Sisa HOLD sesudah keputusan{" "}
        <span className={cn("font-mono font-bold tabular-nums", left < 0 ? "text-destructive" : "text-foreground")}>{qcQty(item, left)}</span>
        {qcItemUnitText(item, lot.hold_qty) && <span className="ml-1">{qcItemUnitText(item, lot.hold_qty)}</span>}
      </p>
      {/* DS-M04: only the lines that wait for the plans of a choice show the busy state. */}
      {loading ? <p className="text-sm text-muted-foreground" aria-live="polite">Memuat rencana sampling...</p>
        : plan && <p className="text-sm">{plan.state === "APPLICABLE"
          ? `Sampel ${formatNumber(plan.sample_size)} pcs · ${samplingLimits(plan)}`
          : `Rencana sampling tidak berlaku: ${samplingPlanReason(plan)}`}</p>}
      {changed && <p className="text-xs font-semibold">Rencana berubah</p>}
      {standard}
      <CheckboxForm name={`rows.${index}.include`} control={form.control} label="Putuskan lot ini" />
      {row.include && (
        <div className="grid grid-cols-1 gap-2">
          <InputForm
            name={`rows.${index}.good_qty`}
            control={form.control}
            type="number"
            step={itemQtyStep(item)}
            min="0"
            blankNumberValue={null}
            label="GOOD"
            onChange={() => form.setValue(`rows.${index}.good_touched`, true)}
          />
          <InputForm
            name={`rows.${index}.reject_qty`}
            control={form.control}
            type="number"
            step={itemQtyStep(item)}
            min="0"
            blankNumberValue={null}
            label="REJECT"
            onChange={(event) => {
              const reject = event.target.value === "" ? null : Number(event.target.value);
              const currentRow = form.getValues(`rows.${index}`);
              const next = updateDecisionReject({ ...currentRow, reject_qty: reject }, lot.hold_qty, reject);
              if (!currentRow.good_touched) form.setValue(`rows.${index}.good_qty`, next.good_qty);
            }}
          />
          {(row.reject_qty ?? 0) > 0 && (
            <InputForm name={`rows.${index}.reason`} control={form.control} label="Alasan reject" maxLength={500} />
          )}
          <InputForm name={`rows.${index}.notes`} control={form.control} label="Catatan (opsional)" maxLength={2000} />
        </div>
      )}
    </fieldset>
  );
}
