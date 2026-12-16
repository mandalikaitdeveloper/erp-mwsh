import { useId, type ReactNode } from "react";
import { Controller, type UseFormReturn } from "react-hook-form";
import { entryRecommendation, isHoldRequired, sumDefects } from "@erp/shared/qc/incoming/decision-calculation";
import { CheckboxForm } from "@/components/ui/form/checkbox";
import { InputForm } from "@/components/ui/form/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { formatNumber, formatQuantity } from "@/lib/utils";
import { samplingPlanReason } from "../../components/qc-labels";
import { round2 } from "../../qc-form";
import {
  asksDeviationReason, correctedFirstDecision, decisionEntry, entryResult, readQuantity, sampleDefects, shownQuantities, showsSorting,
  type DecisionContext, type DecisionFormValues, type IncomingLot,
} from "../incoming-decision-forms";
import { samplingVersionName } from "../incoming-decision-plans";
import type { IncomingDecisionForm } from "../use.incoming-decision-form";
import { DecisionDefectLines, sectionTitle, StoredDefectLines, touchField } from "./decision-defect-lines";
import { DecisionRecommendation } from "./decision-recommendation";
import type { ShownDefectPhoto } from "./defect-photo-dialog";

const REASON_MAX = 500;
const NOTES_MAX = 2000;
const SECTION_ERROR = "no_defects-message";

type Form = UseFormReturn<DecisionFormValues>;

type DecisionPlanLineProps = { plan: IncomingDecisionForm["plan"]; isDefault: boolean; changed: boolean; loading: boolean };

/** The plan of the shown lot (BR36, BR42), or that it has none. */
export function DecisionPlanLine({ plan, isDefault, changed, loading }: DecisionPlanLineProps) {
  if (loading) return <p role="status" className="text-sm text-muted-foreground">Memuat rencana sampling...</p>;
  if (!plan) return null;
  return (
    <div className="flex flex-col gap-0.5 text-sm">
      {plan.state === "APPLICABLE" ? (
        <>
          <p className="tabular-nums">
            Periksa {formatNumber(plan.sample_size)} unit · Terima sampai {formatNumber(plan.ac)} cacat (Ac) · Tolak mulai {formatNumber(plan.re)} cacat (Re)
          </p>
          <p className="text-xs text-muted-foreground">Standar sampling: {samplingVersionName(plan.standard)}{isDefault && " (Default)"}</p>
        </>
      ) : (
        <>
          <p>Lot ini tidak memakai rencana sampling.</p>
          <p className="text-xs text-muted-foreground">{samplingPlanReason(plan)}</p>
        </>
      )}
      {changed && <p className="text-xs font-semibold">Rencana berubah</p>}
    </div>
  );
}

type DecisionLotFormProps = {
  form: Form;
  values: DecisionFormValues;
  context: DecisionContext;
  lot: IncomingLot;
  onPreparing: (change: 1 | -1) => void;
  onOpenPhoto: (photo: ShownDefectPhoto) => void;
  /** "Permintaan Sampel": it shows only for a decision with GOOD and REJECT. */
  samples?: ReactNode;
};

/** The entries of one lot: the cacat, the recommendation, the result, and GOOD and REJECT (ui.md → Keputusan Kualitas dialog). */
export function DecisionLotForm({ form, values, context, lot, onPreparing, onOpenPhoto, samples }: DecisionLotFormProps) {
  const { stage, first } = context;
  const whole = context.lot.plan !== null;
  const result = entryResult(values, context);
  const sampled = sampleDefects(values, context);
  const quantities = shownQuantities(values, context);
  const sectionError = form.formState.errors.no_defects?.message;
  const sampleTitle = whole ? "Cacat sampel" : "Cacat";
  // Without a line or the tick the numbers say nothing yet.
  const known = stage !== "FIRST" || values.no_defects || sampled.some((defect) => defect.defect_qty > 0);
  const defectQty = stage === "FIRST" ? sumDefects(sampled) : first?.sample_defect_qty ?? 0;
  return (
    <>
      {stage === "FIRST" && (
        <DecisionDefectLines form={form} name="defects" title={sampleTitle} addLabel="Tambah Cacat" whole={whole} canAdd={!values.no_defects}
          errorId={sectionError && values.defects.length > 0 ? SECTION_ERROR : undefined} onPreparing={onPreparing} onOpenPhoto={onOpenPhoto}
          hint={<>
            Satu unit dicatat satu kali. Bila ada dua cacat, tulis keduanya di alasan.
            {correctedFirstDecision(lot) && <span className="block font-semibold text-foreground">Diisi dari keputusan yang dikoreksi. Periksa lagi.</span>}
          </>}>
          {/* D9: the tick and a line never show together. */}
          {values.defects.length === 0 ? <CheckboxForm name="no_defects" control={form.control} label="Tidak ada cacat" error={form.formState.errors.no_defects} />
            : sectionError && <p id={SECTION_ERROR} role="alert" className="text-xs text-destructive">{sectionError}</p>}
        </DecisionDefectLines>
      )}
      {stage === "LATER" && <StoredDefectLines title={sampleTitle} defects={(first?.defects ?? []).filter((defect) => defect.source === "SAMPLE")} uom={whole ? null : context.uom} onOpenPhoto={onOpenPhoto} />}
      {stage !== "HOLD" && <DecisionRecommendation recommendation={known ? entryRecommendation(context.lot, sampled) : null} defectQty={defectQty} plan={context.lot.plan} />}
      {stage !== "HOLD" && <ResultField form={form} forced={isHoldRequired(context.lot, sampled)} />}
      {result === "HOLD" ? <DeviationReason form={form} show={asksDeviationReason(values, context)} label="Alasan Menahan Lot" /> : (
        <>
          <SortingLines form={form} values={values} context={context} whole={whole} onPreparing={onPreparing} onOpenPhoto={onOpenPhoto} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <QuantityField form={form} name="good_qty" label="GOOD" touched="good_touched" shown={quantities.good_qty} uom={context.uom} />
            <QuantityField form={form} name="reject_qty" label="REJECT" touched="reject_touched" shown={quantities.reject_qty} uom={context.uom} />
          </div>
          <DeviationReason form={form} show={asksDeviationReason(values, context)} label="Alasan Berbeda dari Rekomendasi" />
        </>
      )}
      <InputForm name="notes" control={form.control} label="Catatan (opsional)" maxLength={NOTES_MAX} autoComplete="off" className={touchField} />
      {result === "DECIDED" && samples}
    </>
  );
}

type ResultFieldProps = { form: Form; forced: boolean };

function ResultField({ form, forced }: ResultFieldProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <p id={id} className={sectionTitle}>Hasil pemeriksaan</p>
      {forced ? <p className="text-sm font-semibold text-destructive">Tahan lot (HOLD)</p> : (
        <Controller control={form.control} name="result" render={({ field }) => (
          <RadioGroup aria-labelledby={id} value={field.value} onValueChange={field.onChange} className="flex flex-wrap gap-x-6 gap-y-2">
            <RadioChoice id={`${id}-decided`} value="DECIDED" label="Terima" />
            <RadioChoice id={`${id}-hold`} value="HOLD" label="Tahan lot (HOLD)" />
          </RadioGroup>
        )} />
      )}
    </div>
  );
}

type RadioChoiceProps = { id: string; value: string; label: string; disabled?: boolean; describedBy?: string; invalid?: boolean };

export function RadioChoice({ id, value, label, disabled, describedBy, invalid }: RadioChoiceProps) {
  return (
    <div className="flex items-center gap-2 max-sm:min-h-11">
      <RadioGroupItem id={id} value={value} disabled={disabled} aria-describedby={describedBy} aria-invalid={invalid || undefined} />
      <Label htmlFor={id} className="text-sm font-medium">{label}</Label>
    </div>
  );
}

type DeviationReasonProps = { form: Form; show: boolean; label: string };

/** The text stays in the form while the field is hidden, so it shows again with the rule (ui.md → Forms). */
function DeviationReason({ form, show, label }: DeviationReasonProps) {
  return show ? <InputForm name="deviation_reason" control={form.control} label={label} required maxLength={REASON_MAX} autoComplete="off" className={touchField} /> : null;
}

type SortingLinesProps = Omit<DecisionLotFormProps, "lot" | "samples"> & { whole: boolean };

function SortingLines({ form, values, context, whole, onPreparing, onOpenPhoto }: SortingLinesProps) {
  // An open HOLD shows the lines only for its action; another decision can always add them (BR47).
  if (context.stage === "HOLD" && !showsSorting(values, context)) return null;
  return (
    <DecisionDefectLines form={form} name="sorting" title="Cacat sortir" addLabel="Tambah Cacat Sortir" whole={whole} onPreparing={onPreparing} onOpenPhoto={onOpenPhoto}
      hint="Catat cacat di luar sampel. Cacat ini tidak mengubah rekomendasi." />
  );
}

type QuantityFieldProps = {
  form: Form;
  name: "good_qty" | "reject_qty";
  label: string;
  touched: "good_touched" | "reject_touched";
  /** What QC typed, else what the form calculates (BR38). */
  shown: string;
  uom: string | null;
};

function QuantityField({ form, name, label, touched, shown, uom }: QuantityFieldProps) {
  return (
    <InputForm name={name} shownValue={shown} control={form.control} label={label} inputMode="decimal" autoComplete="off" className={touchField}
      suffix={uom && <span className="text-xs text-muted-foreground">{uom}</span>} onChange={() => form.setValue(touched, true)} />
  );
}

/** GOOD without the samples of this save (BR55). */
const sampledRest = (values: DecisionFormValues, good: number): number =>
  round2(values.samples.reduce((rest, sample) => rest - readQuantity(sample.qty), good));

/** The result of the entries in the footer (D7): Jumlah cacat, what stays undecided, and what QC can hand over. */
export function decisionSummary(values: DecisionFormValues, context: DecisionContext): string {
  const entry = decisionEntry(values, context);
  const shown = shownQuantities(values, context);
  const left = round2(context.lot.undecided_qty - (entry.good_qty ?? 0) - (entry.reject_qty ?? 0));
  const parts = [`Belum diputuskan ${formatQuantity(left)}`];
  if (context.stage === "FIRST") {
    const { plan } = context.lot;
    parts.unshift(`Jumlah cacat ${formatQuantity(sumDefects(sampleDefects(values, context)))}${plan ? ` dari ${formatNumber(plan.sample_size)}` : ""}`);
  }
  if (entry.result === "DECIDED" && values.samples.length > 0 && shown.good_qty) parts.push(`Dapat diserahkan ${formatQuantity(sampledRest(values, entry.good_qty ?? 0))}`);
  return parts.join(" · ");
}
