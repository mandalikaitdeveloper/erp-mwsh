import { canRejectLot, startDecisionQuantities } from "@erp/shared/qc/incoming/decision-calculation";
import type { ReactNode } from "react";
import type { UseFormReturn } from "react-hook-form";
import { InputForm } from "@/components/ui/form/input";
import { cn, formatNumber, formatQuantity } from "@/lib/utils";
import { samplingPlanReason } from "../../components/qc-labels";
import { qty } from "../../qc-format";
import {
  asksDeviationReason, blankDefectLine, checkedGood, checkedQuantity, defectSum, entryResult, hasDecisionIssue, readQuantity, recheckRefusal, recommendsSpecialTests,
  rejectsLot, savesSortResult, shownRecommendation, showsDefects, sortMissesDestructiveTest, specialTestsOnHold, startingCheck,
  type DecisionContext, type DecisionFormValues, type IncomingLot,
} from "../incoming-decision-forms";
import { samplingVersionName } from "../incoming-decision-plans";
import type { IncomingDecisionForm } from "../use.incoming-decision-form";
import { DecisionDefectLines, StoredDefectLines } from "./decision-defect-lines";
import { DecisionRecommendation } from "./decision-recommendation";
import { isVisualDefect, StoredSpecialTests } from "./incoming-decision-history";
import type { ShownDefectPhoto } from "./defect-photo-dialog";
import { DestructiveSortWarning } from "./full-inspection-move-card";
import { touchField } from "./lot-fields";
import { checkOutcomes, LotOutcomeField } from "./lot-outcome-field";

const REASON_MAX = 500;
const NOTES_MAX = 2000;

type DecisionPlanCardProps = { plan: IncomingDecisionForm["plan"]; context: DecisionContext; isDefault: boolean; changed: boolean; loading: boolean; children?: ReactNode };

export const CARD = "flex flex-col gap-3 rounded-md border border-border bg-muted/40 px-3 py-2.5";

/** "± 17 Pcs per box": the units to check, spread over the opened boxes. */
function perBoxText(units: number, boxes: number, uom: string | null): string {
  const each = units / boxes;
  return `${Number.isInteger(each) ? "" : "± "}${qty(Math.max(1, Math.round(each)), uom)} per box`;
}

type PlanRowProps = { label: string; children: ReactNode };

export function PlanRow({ label, children }: PlanRowProps) {
  return (
    <div className="grid grid-cols-[6.5rem_1fr] gap-3 py-1.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="tabular-nums text-foreground">{children}</dd>
    </div>
  );
}

/** "Rumus pengecekan": how many units QC checks, where the number comes from, and its limits (final-decision BR8, BR33), or that the lot has no plan (BR42). */
export function DecisionPlanCard({ plan, context, isDefault, changed, loading, children }: DecisionPlanCardProps) {
  if (!plan && !loading) return null;
  const { opened_boxes: boxes, uom } = context;
  return (
    <section role="group" aria-labelledby="check-formula" className={CARD}>
      <h3 id="check-formula" className="text-sm font-semibold text-foreground">Rumus pengecekan</h3>
      {loading ? <p role="status" className="text-sm text-muted-foreground">Memuat rencana sampling...</p> : plan?.state === "APPLICABLE" ? (
        <dl className="divide-y divide-border text-sm">
          <PlanRow label="Jumlah lot">
            {qty(plan.lot_qty, uom)}
            <span className="block text-xs text-muted-foreground">
              Masuk rentang {formatNumber(plan.lot_min)}{plan.lot_max === null ? " ke atas" : `–${formatNumber(plan.lot_max)}`}, level {plan.level}
            </span>
          </PlanRow>
          <PlanRow label="Diperiksa">
            <strong>{qty(plan.sample_size, uom)}</strong>{boxes !== null && ` dari ${formatNumber(boxes)} box yang dibuka`}
            {boxes !== null && boxes > 0 && <span className="block text-xs text-muted-foreground">{perBoxText(plan.sample_size, boxes, uom)}</span>}
          </PlanRow>
          <PlanRow label="Diterima">Issue {plan.ac > 0 && "0–"}{qty(plan.ac, uom)} <span className="text-xs text-muted-foreground">(Ac {formatNumber(plan.ac)})</span></PlanRow>
          <PlanRow label="Ditahan">Issue {qty(plan.re, uom)} atau lebih <span className="text-xs text-muted-foreground">(Re {formatNumber(plan.re)})</span></PlanRow>
          <PlanRow label="Standar">{samplingVersionName(plan.standard)}{isDefault && " (Default)"}</PlanRow>
        </dl>
      ) : plan && (
        <div className="flex flex-col gap-0.5 text-sm">
          <p>Lot ini tidak memakai rencana sampling.{boxes !== null && ` Periksa dari ${formatNumber(boxes)} box yang dibuka.`}</p>
          <p className="text-xs text-muted-foreground">{samplingPlanReason(plan)}</p>
        </div>
      )}
      {changed && <p className="text-xs font-semibold">Rencana berubah</p>}
      {children}
    </section>
  );
}

/** full-inspection BR19: the issues of each earlier "Cek ulang" that this check does not see. */
export function EarlierIssues({ context: { lot } }: { context: DecisionContext }) {
  const waiting = lot.waiting_issue_qty ?? 0;
  if (waiting <= 0) return null;
  return <p className="text-sm font-semibold tabular-nums text-foreground">{formatQuantity(waiting)} issue dari cek sebelumnya tetap dihitung</p>;
}

const CHECK_HINT: Record<DecisionFormValues["result"], string> = {
  "": "Ada issue. Pilih kelanjutan lot ini.",
  RECHECK: "Pisahkan barang issue. Issue cek ini tetap dihitung.",
  RELEASED: "Cek kualitas selesai. Sesudah kedua cek selesai, lot menunggu keputusan rilis Kepala QC.",
  HOLD: "Cek selesai dan lot ditahan di Gudang QC. Berita Acara bisa langsung diunduh.",
  REJECT_LOT: "",
};
const FULL_SORT_HINT = "Sisa lot disortir semua. Lot ditahan dan Berita Acara dibuat.";
const HOLD_HINT: Record<DecisionFormValues["result"], string> = {
  "": "", RECHECK: "", HOLD: "",
  RELEASED: "Lot diterima tanpa cek lagi. Isi total issue hasil sortir hanya bila ada tambahan issue.",
  REJECT_LOT: "Semua barang yang belum diputuskan menjadi ISSUE. Tidak ada yang dikirim ke gudang tujuan.",
};
const REASON_LABEL = { RECHECK: "Alasan cek ulang", RELEASED: "Alasan release di atas batas", HOLD: "Alasan menahan lot", REJECT_LOT: "Alasan menolak lot" } as const;

type AmountProps = { id: string; label: string; htmlFor?: string; children: ReactNode };

/** One number of "Diperiksa − Total Issue = Good" that QC does not type. */
export function Amount({ id, label, htmlFor, children }: AmountProps) {
  return (
    <div className="space-y-1.5">
      <p id={id} className="text-[10px] font-extrabold uppercase text-muted-foreground">{label}</p>
      <output aria-labelledby={id} htmlFor={htmlFor} className="flex h-9 items-center text-sm font-semibold tabular-nums max-sm:h-11">{children}</output>
    </div>
  );
}
export const Sign = ({ children }: { children: string }) => <span aria-hidden className="mt-5 flex h-9 items-center text-sm text-muted-foreground max-sm:h-11">{children}</span>;

type DecisionFormOnly = { form: UseFormReturn<DecisionFormValues> };

/** Total Issue of a check or of a sort result. */
export function TotalIssueInput({ form, context, label }: DecisionFormOnly & { context: DecisionContext; label: string }) {
  return (
    <InputForm name="total_reject_qty" control={form.control} label={label} required
      inputMode={context.lot.plan ? "numeric" : "decimal"} autoComplete="off" className={touchField}
      suffix={context.uom && <span className="text-xs text-muted-foreground">{context.uom}</span>}
      onChange={(event) => {
        // The first line opens by itself (final-decision BR10).
        if (readQuantity(event.target.value) > 0 && form.getValues("defects").length === 0) form.setValue("defects", [blankDefectLine()]);
      }} />
  );
}

export function NotesInput({ form }: DecisionFormOnly) {
  return <InputForm name="notes" control={form.control} label="Catatan (opsional)" maxLength={NOTES_MAX} autoComplete="off" className={touchField} />;
}

/** "Alasan cek lagi" of a new check that replaces an open HOLD (full-inspection BR16). */
export function RecheckReasonInput({ form }: DecisionFormOnly) {
  return <InputForm name="recheck_reason" control={form.control} label="Alasan cek lagi" required maxLength={REASON_MAX} autoComplete="off" className={touchField} />;
}

type CheckDefectLinesProps = DecisionFormOnly & {
  values: DecisionFormValues;
  context: DecisionContext;
  lot: IncomingLot;
  onPreparing: (change: 1 | -1) => void;
  onOpenPhoto: (photo: ShownDefectPhoto) => void;
};

/** The baris issue below a Total Issue above 0, with their sum (final-decision BR10, BR11). */
export function CheckDefectLines({ form, values, context, lot, onPreparing, onOpenPhoto }: CheckDefectLinesProps) {
  if (!showsDefects(values, context)) return null;
  // A form that started empty has a corrected check too, but no line of it (full-inspection BR20).
  const start = startingCheck(lot, values.recheck);
  const before = start?.defects.some(({ reason }) => values.defects.some((line) => line.reason === reason)) ? start : undefined;
  const sum = defectSum(values, context);
  return (
    <DecisionDefectLines form={form} whole={context.lot.plan !== null} onPreparing={onPreparing} onOpenPhoto={onOpenPhoto}
      hint={<>
        Satu pcs dicatat satu kali. Jumlah semua baris harus sama dengan total issue.
        {before && <span className="block font-semibold text-foreground">Diisi dari {before.reversed ? "pemeriksaan yang dikoreksi" : `Cek ${context.check_number - 1}`}. Periksa lagi.</span>}
      </>}>
      {/* The region stays mounted, so a screen reader hears each change. */}
      <p aria-live="polite" className={cn("text-sm font-semibold tabular-nums", sum?.matches === false && "text-destructive")}>
        {sum?.text}{sum?.matches === false && ". Samakan dulu untuk menyimpan."}
      </p>
    </DecisionDefectLines>
  );
}

type DecisionLotFormProps = CheckDefectLinesProps & {
  /** "Tolak seluruh lot" waits for the supplier batch of the lot (final-decision BR43). */
  rejectOff?: boolean;
  /** "Ada uji khusus" and its cards, between the visual lines and Rekomendasi (special-test ui.md → Region order). */
  special?: ReactNode;
};

/** The entries of one quality check: Total Reject, its lines, and what QC does with the lot (final-decision ui.md → Cek Kualitas). */
export function DecisionLotForm({ form, values, context, lot, onPreparing, onOpenPhoto, rejectOff = false, special }: DecisionLotFormProps) {
  const { stage, first } = context;
  const whole = context.lot.plan !== null;
  const held = stage === "HOLD";
  // The rest of an older lot that is partly GOOD or issued is rejected with its lines (lot-inspection AC66).
  // BR28: that rejection moves the stock, so it waits for the count.
  const rejectable = context.counted && canRejectLot(context.lot);
  const result = entryResult(values, context);
  const asksTotal = !held || values.result === "RELEASED";
  const rejected = readQuantity(values.total_reject_qty);
  const good = checkedGood(values, context);
  // full-inspection BR15: a Cek ulang without a recheck left is off for that reason alone.
  const refusal = context.rechecks_left > 0 ? recheckRefusal(values, context) : null;
  const picksSort = values.result === "HOLD" && values.full_inspection;
  // A kept choice that the lot no longer offers is no choice (full-inspection BR4).
  const checkHint = picksSort ? (context.full_sort.offered ? FULL_SORT_HINT : CHECK_HINT[""]) : CHECK_HINT[values.result];
  const outcome = held ? (
    <LotOutcomeField form={form} name="result" title="Putuskan tanpa cek lagi" hint={rejectable ? HOLD_HINT[values.result]
      : `Semua sisa lot issue? Isi ${qty(startDecisionQuantities(context.lot).good_qty, context.uom)} pada Total Issue Hasil Sortir.`}
      options={[{ value: "RELEASED", label: "Release" }, ...(rejectable ? [{ value: "REJECT_LOT", label: "Tolak seluruh lot", disabled: rejectOff }] : [])]} />
  ) : (
    <LotOutcomeField form={form} name="result" title="Kelanjutan lot" hint={checkHint} note={refusal}
      fullInspection={{ chosen: values.full_inspection, onChange: (chosen) => form.setValue("full_inspection", chosen) }}
      options={checkOutcomes(context.rechecks_left, true, { fullInspection: context.full_sort.offered ? "Sortir 100%" : undefined, recheckRefused: refusal !== null })} />
  );
  return (
    <>
      {stage === "LATER" && (
        <>
          {/* special-test BR13: a special test line is not a visual issue of the sample. */}
          <StoredDefectLines title={whole ? "Issue sampel" : "Issue"} defects={(first?.defects ?? []).filter((defect) => defect.source === "SAMPLE" && isVisualDefect(defect))}
            uom={whole ? null : context.uom} onOpenPhoto={onOpenPhoto} />
          {/* special-test BR16: this check reuses the first sample, so its special tests show read-only and nothing is sent. */}
          {first && <StoredSpecialTests decision={first} uom={context.uom} onOpenPhoto={onOpenPhoto} />}
        </>
      )}
      {held && outcome}
      {asksTotal && (
        <section role="group" aria-labelledby="check-result" className={CARD}>
          <div>
            <h3 id="check-result" className="text-sm font-semibold text-foreground">{stage === "FIRST" ? "Hasil pemeriksaan" : "Hasil sortir"}</h3>
            <p className="text-xs text-muted-foreground">Isi jumlah issue saja. Good terhitung otomatis. Isi 0 bila tidak ada issue.</p>
          </div>
          <div className="grid grid-cols-[auto_auto_minmax(0,1fr)_auto_auto] items-start gap-x-3">
            <Amount id="checked-quantity" label="Diperiksa">{qty(checkedQuantity(context), context.uom)}</Amount>
            <Sign>−</Sign>
            <TotalIssueInput form={form} context={context} label={stage === "FIRST" ? "Total Issue" : "Total Issue Hasil Sortir"} />
            <Sign>=</Sign>
            <Amount id="checked-good" label="Good" htmlFor="total_reject_qty">{good === null ? "—" : qty(good, context.uom)}</Amount>
          </div>
        </section>
      )}
      <CheckDefectLines form={form} values={values} context={context} lot={lot} onPreparing={onPreparing} onOpenPhoto={onOpenPhoto} />
      {special}
      {!held && <DecisionRecommendation recommendation={shownRecommendation(values, context)} plan={context.lot.plan}
        defectQty={stage === "FIRST" ? rejected : first?.sample_defect_qty ?? 0}
        hasSpecialTests={recommendsSpecialTests(values, context)} specialTests={specialTestsOnHold(values, context)} />}
      {/* special-test BR24: an issue in the visual test or in any special test opens the choice. */}
      {!held && hasDecisionIssue(values, context) && outcome}
      {sortMissesDestructiveTest(values, context) && <DestructiveSortWarning />}
      {asksDeviationReason(values, context) && result && (
        <InputForm name="deviation_reason" control={form.control} label={held && result === "RELEASED" ? "Alasan release" : REASON_LABEL[result]} required maxLength={REASON_MAX} autoComplete="off" className={touchField} />
      )}
      {(!held || values.result !== "") && <NotesInput form={form} />}
    </>
  );
}

/** Good of the entries. A sort result has none until its checked quantity is the whole rest (full-inspection BR6). */
export const shownGood = (values: DecisionFormValues, context: DecisionContext): number | null =>
  savesSortResult(values, context) && readQuantity(values.checked_qty) !== checkedQuantity(context) ? null : checkedGood(values, context);

/** The result of the entries in the footer (D7). */
export function decisionSummary(values: DecisionFormValues, context: DecisionContext): string {
  const sorted = savesSortResult(values, context);
  if (context.stage === "HOLD" && !sorted && values.result === "") return "";
  if (rejectsLot(values, context)) return `ISSUE ${qty(context.lot.undecided_qty, context.uom)}`;
  const good = shownGood(values, context);
  // The fields of a sort result show what is missing.
  if (good === null) return sorted ? "" : "Total issue belum diisi";
  const typed = readQuantity(values.total_reject_qty);
  // After a HOLD the rejects before the sort count too: its sample and each earlier "Cek ulang" (final-decision BR13, full-inspection BR19).
  const sampled = context.stage === "FIRST" ? 0 : startDecisionQuantities(context.lot).reject_qty;
  const parts = sampled > 0 ? ` (${formatQuantity(sampled)} sebelum sortir + ${formatQuantity(typed)} sortir)` : "";
  return `Good ${formatQuantity(good)} · Issue ${qty(sampled + typed, context.uom)}${parts}`;
}
