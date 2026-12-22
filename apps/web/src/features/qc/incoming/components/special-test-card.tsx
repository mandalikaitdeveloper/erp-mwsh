import { useId, useRef, useState } from "react";
import { Controller, useFieldArray, type UseFormReturn } from "react-hook-form";
import { Plus, X } from "lucide-react";
import { QC_DECISION_MAX_SPECIAL_TESTS, QC_SPECIAL_TEST_NAME_MAX } from "@erp/shared/qc/incoming/incoming-decision.schema";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { InputForm } from "@/components/ui/form/input";
import { Label } from "@/components/ui/label";
import { formatNumber } from "@/lib/utils";
import { QCIconButton } from "@/features/qc/components/qc-icon-button";
import { qty } from "@/features/qc/qc-format";
import {
  blankDefectLine, blankSpecialTest, destructiveRefusal, readQuantity, specialTestsLocked, type DecisionContext, type DecisionFormValues, type SpecialTestLine,
} from "../incoming-decision-forms";
import { samplingVersionName } from "../incoming-decision-plans";
import type { IncomingDecisionForm } from "../use.incoming-decision-form";
import { DecisionDefectLines } from "./decision-defect-lines";
import type { ShownDefectPhoto } from "./defect-photo-dialog";
import { Amount, CARD, PlanRow } from "./incoming-decision-lot";
import { DecisionStandardField } from "./incoming-decision-standard";
import type { StandardSearch } from "./incoming-sampling-standard-combobox";
import { touchField } from "./lot-fields";

// "Ada uji khusus" and the special test cards of "Cek Kualitas" (docs/modules/qc/special-test/ui.md → Cek Kualitas dialog).

type Special = IncomingDecisionForm["special"];
type TickName = "has_special_tests" | `special_tests.${number}.destructive`;

type TickFieldProps = {
  form: UseFormReturn<DecisionFormValues>;
  name: TickName;
  label: string;
  disabled?: boolean;
  /** The tick shows on whatever the form holds (a locked tick of a flagged item). */
  forcedOn?: boolean;
  /** Why the tick is off or locked (DS-O03), under the tick. */
  hint?: string | null;
  onChecked?: (checked: boolean) => void;
};

/** A checkbox that saves with the form, with its hint and its message under it (DS-O01, DS-O02, DS-M01). */
function TickField({ form, name, label, disabled, forcedOn, hint, onChecked }: TickFieldProps) {
  const message = form.getFieldState(name, form.formState).error?.message;
  const described = [hint ? `${name}-hint` : null, message ? `${name}-error` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2 max-sm:min-h-11">
        <Controller control={form.control} name={name} render={({ field }) => (
          <Checkbox id={name} className="peer" checked={forcedOn === true || field.value === true} disabled={disabled} aria-invalid={message ? true : undefined} aria-describedby={described}
            onCheckedChange={(checked) => { field.onChange(checked === true); onChecked?.(checked === true); }} />
        )} />
        <Label htmlFor={name} className="text-sm font-medium">{label}</Label>
      </div>
      {hint && <p id={`${name}-hint`} className="text-xs text-muted-foreground">{hint}</p>}
      {message && <p id={`${name}-error`} role="alert" className="text-xs text-destructive">{message}</p>}
    </div>
  );
}

/** A card that QC has not filled in leaves without a question (DS-M03). */
const isBlank = (test: SpecialTestLine | undefined): boolean => !test || (test.name.trim() === "" && !test.destructive && test.sampling_standard_slug === ""
  && test.sampling_reason.trim() === "" && test.total_issue_qty.trim() === "" && test.defects.length === 0);

// The combobox of a card has no default entry: the card names "(Default Uji Khusus)" itself, and a lot without one shows the
// placeholder. No version slug is "~", so the combobox never maps a picked version to its default.
const NO_DEFAULT = "~";

type SpecialTestSectionProps = {
  form: UseFormReturn<DecisionFormValues>;
  values: DecisionFormValues;
  context: DecisionContext;
  special: Special;
  canChoose: boolean;
  search: StandardSearch;
  disabled: boolean;
  onPreparing: (change: 1 | -1) => void;
  onOpenPhoto: (photo: ShownDefectPhoto) => void;
};

/** BR1, BR2: the tick, one to three cards, and "Tambah Uji Khusus". Only a first check of a lot with a plan offers it (BR8, BR16). */
export function SpecialTestSection({ form, values, context, special, canChoose, search, disabled, onPreparing, onOpenPhoto }: SpecialTestSectionProps) {
  const { fields, append, remove } = useFieldArray({ control: form.control, name: "special_tests" });
  const [leaving, setLeaving] = useState<number | null>(null);
  const add = useRef<HTMLButtonElement>(null);
  if (!context.special.offered) return null;
  // BR7: without a Default Uji Khusus only a user who picks a version can add a special test (AC17).
  const off = special.defaultPlan === null && !canChoose;
  // special-test-required BR5: a flagged item keeps the tick on and locked, and its last card cannot leave.
  const locked = specialTestsLocked(context);
  const ticked = values.has_special_tests || locked;
  const full = fields.length >= QC_DECISION_MAX_SPECIAL_TESTS;
  const removeCard = (index: number) => {
    // The reads of the other cards stay with them (ui.md → States).
    special.forget(index);
    remove(index);
    // The button of the removed card had the focus.
    add.current?.focus();
  };
  const askRemove = (index: number) => (isBlank(form.getValues(`special_tests.${index}`)) ? removeCard(index) : setLeaving(index));
  return (
    <section aria-label="Uji khusus" className="flex flex-col gap-3">
      <TickField form={form} name="has_special_tests" label="Ada uji khusus" disabled={locked || (off && !ticked)} forcedOn={locked}
        hint={locked ? "Item ini wajib uji khusus" : off ? "Belum ada standar default uji khusus" : null}
        onChecked={(checked) => {
          if (checked && form.getValues("special_tests").length === 0) append(blankSpecialTest(), { focusName: "special_tests.0.name" });
          special.onTick(checked);
        }} />
      {ticked && (
        <>
          {fields.map((field, index) => (
            <SpecialTestCard key={field.id} form={form} index={index} context={context} special={special} canChoose={canChoose} search={search} disabled={disabled}
              onRemove={locked && fields.length <= 1 ? undefined : () => askRemove(index)} onPreparing={onPreparing} onOpenPhoto={onOpenPhoto} />
          ))}
          <div className="flex flex-col gap-1">
            <Button ref={add} type="button" variant="outline" size="sm" className="w-fit max-sm:h-11" disabled={full} aria-describedby={full ? "special-tests-full" : undefined}
              onClick={() => append(blankSpecialTest(), { focusName: `special_tests.${fields.length}.name` })}>
              <Plus className="size-3.5" aria-hidden /> Tambah Uji Khusus
            </Button>
            {full && <p id="special-tests-full" className="text-xs text-muted-foreground">{`Paling banyak ${formatNumber(QC_DECISION_MAX_SPECIAL_TESTS)} uji khusus`}</p>}
          </div>
        </>
      )}
      {/* DS-W01: "Keluarkan" an unsaved line; its entries are lost (DS-M03). */}
      <ConfirmDialog open={leaving !== null} onOpenChange={(open) => { if (!open) setLeaving(null); }} title="Keluarkan uji khusus ini?" description="Isiannya hilang."
        confirmLabel="Keluarkan" cancelLabel="Batal" variant="destructive"
        onConfirm={() => { if (leaving !== null) removeCard(leaving); setLeaving(null); }} />
    </section>
  );
}

/** `onRemove` is undefined for the last card of a flagged item (special-test-required BR5). */
type SpecialTestCardProps = Omit<SpecialTestSectionProps, "values"> & { index: number; onRemove: (() => void) | undefined };

/** One special test (BR3–BR5, BR7, BR10, BR12): its name, its own plan and version, the destructive tick, Total Issue, and its lines. */
function SpecialTestCard({ form, index, context, special, canChoose, search, disabled, onRemove, onPreparing, onOpenPhoto }: SpecialTestCardProps) {
  const id = useId();
  const [opened, setOpened] = useState(false);
  const path = `special_tests.${index}` as const;
  const test = form.watch(path) ?? blankSpecialTest();
  const n = index + 1;
  const owner = `Uji Khusus ${n}`;
  const plan = special.plans[index]?.plan;
  const loading = special.loading(index);
  const defaultPlan = special.defaultPlan;
  const slug = test.sampling_standard_slug;
  const defaultName = defaultPlan ? `${samplingVersionName(defaultPlan.standard)} (Default Uji Khusus)` : "";
  const shownName = slug ? special.selectedName(index) ?? (plan ? samplingVersionName(plan.standard) : "") : defaultName;
  // A card without a default opens with the picker: its version must be picked (BR7). A failed read shows its retry (ui.md → States).
  const pickerOpen = slug !== "" || defaultPlan === null || opened || special.readFailed(index);
  const refusal = destructiveRefusal(context, index);
  const slugError = form.getFieldState(`${path}.sampling_standard_slug`, form.formState).error?.message;
  // BR4: the lines stay open while Total Issue is above 0, also after the last line left, so "Tambah Keterangan" brings one back.
  const counts = readQuantity(test.total_issue_qty) > 0;
  const { uom } = context;
  return (
    <section role="group" aria-labelledby={`${id}-title`} className="flex flex-col gap-3 rounded-md border border-border p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 id={`${id}-title`} className="text-sm font-semibold text-foreground">{owner}</h3>
        {onRemove && (
          <QCIconButton label={`Keluarkan uji khusus ${n}`} onClick={onRemove}>
            <X className="size-4" aria-hidden />
          </QCIconButton>
        )}
      </div>
      <InputForm name={`${path}.name`} control={form.control} label="Nama uji" required maxLength={QC_SPECIAL_TEST_NAME_MAX} autoComplete="off" className={touchField} />
      <div className="flex flex-col gap-1.5">
        <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Standar</p>
        {/* An open picker names the version itself. */}
        {shownName && !(canChoose && pickerOpen) && <p className="text-sm">{shownName}</p>}
        {canChoose && (
          <DecisionStandardField form={form} id={`${id}-standard`} label={`Standar sampling ${owner}`} reasonName={`${path}.sampling_reason`}
            picker={{ value: slug || NO_DEFAULT, defaultStandard: { slug: NO_DEFAULT, name: "" }, selectedName: shownName }}
            chosen={slug !== ""} loading={loading} readFailed={special.readFailed(index)}
            onChoose={(picked) => void special.choose(index, picked)} onRetry={() => void special.retry(index)}
            open={pickerOpen} onOpen={() => setOpened(true)} disabled={disabled} search={search} />
        )}
        {slugError && <p role="alert" tabIndex={-1} data-field-error className="text-xs text-destructive">{slugError}</p>}
      </div>
      <TickField form={form} name={`${path}.destructive`} label="Uji merusak sampel" disabled={refusal !== null && !test.destructive} hint={refusal} />
      <div role="group" aria-labelledby={`${id}-formula`} className={CARD}>
        <h4 id={`${id}-formula`} className="text-sm font-semibold text-foreground">Rumus pengecekan</h4>
        {loading ? <p role="status" className="text-sm text-muted-foreground">Memuat rencana sampling...</p> : plan ? (
          <>
            <dl className="divide-y divide-border text-sm">
              <PlanRow label="Diperiksa"><strong>{qty(plan.sample_size, uom)}</strong></PlanRow>
              <PlanRow label="Diterima">Issue {plan.ac > 0 && "0–"}{qty(plan.ac, uom)} <span className="text-xs text-muted-foreground">(Ac {formatNumber(plan.ac)})</span></PlanRow>
              <PlanRow label="Ditahan">Issue {qty(plan.re, uom)} atau lebih <span className="text-xs text-muted-foreground">(Re {formatNumber(plan.re)})</span></PlanRow>
            </dl>
            {/* BR11: the save posts the n unit of the plan as one Goods Issue. */}
            {test.destructive && <p className="text-xs font-semibold">{qty(plan.sample_size, uom)} keluar dari stok saat disimpan</p>}
          </>
        ) : <p className="text-sm text-muted-foreground">Pilih standar sampling untuk uji ini.</p>}
      </div>
      <div role="group" aria-labelledby={`${id}-result`} className={CARD}>
        <div>
          <h4 id={`${id}-result`} className="text-sm font-semibold text-foreground">Hasil pemeriksaan</h4>
          <p className="text-xs text-muted-foreground">Isi jumlah cacat saja. Isi 0 bila tidak ada issue.</p>
        </div>
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3">
          <Amount id={`${id}-checked`} label="Diperiksa">{plan ? qty(plan.sample_size, uom) : "—"}</Amount>
          <InputForm name={`${path}.total_issue_qty`} control={form.control} label="Total Issue" required inputMode="numeric" autoComplete="off" className={touchField}
            suffix={uom && <span className="text-xs text-muted-foreground">{uom}</span>}
            onChange={(event) => {
              // The first line opens by itself, as for the visual test (BR4).
              if (readQuantity(event.target.value) > 0 && form.getValues(`${path}.defects`).length === 0) form.setValue(`${path}.defects`, [blankDefectLine()]);
            }} />
        </div>
      </div>
      {counts && (
        <DecisionDefectLines form={form} name={`${path}.defects`} owner={owner} whole onPreparing={onPreparing} onOpenPhoto={onOpenPhoto}
          hint="Satu pcs dicatat satu kali. Jumlah semua baris harus sama dengan total issue." />
      )}
    </section>
  );
}
