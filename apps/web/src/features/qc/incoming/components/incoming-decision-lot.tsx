import { canRejectLot, startDecisionQuantities } from "@erp/shared/qc/incoming/decision-calculation";
import type { UseFormReturn } from "react-hook-form";
import { InputForm } from "@/components/ui/form/input";
import { cn, formatNumber, formatQuantity } from "@/lib/utils";
import { samplingPlanReason } from "../../components/qc-labels";
import { qty } from "../../qc-format";
import {
  asksDeviationReason, blankDefectLine, checkedGood, correctedFirstDecision, defectSum, entryResult, readQuantity, rejectsLot, shownRecommendation, showsDefects,
  type DecisionContext, type DecisionFormValues, type IncomingLot,
} from "../incoming-decision-forms";
import { samplingVersionName } from "../incoming-decision-plans";
import type { IncomingDecisionForm } from "../use.incoming-decision-form";
import { DecisionDefectLines, StoredDefectLines } from "./decision-defect-lines";
import { DecisionRecommendation } from "./decision-recommendation";
import type { ShownDefectPhoto } from "./defect-photo-dialog";
import { touchField } from "./lot-fields";
import { checkOutcomes, LotOutcomeField } from "./lot-outcome-field";

const REASON_MAX = 500;
const NOTES_MAX = 2000;

type DecisionPlanLineProps = { plan: IncomingDecisionForm["plan"]; context: DecisionContext; isDefault: boolean; changed: boolean; loading: boolean };

/** How many units QC checks and where they come from (final-decision BR8), or that the lot has no plan (BR42). */
export function DecisionPlanLine({ plan, context, isDefault, changed, loading }: DecisionPlanLineProps) {
  if (loading) return <p role="status" className="text-sm text-muted-foreground">Memuat rencana sampling...</p>;
  if (!plan) return null;
  const boxes = context.opened_boxes;
  return (
    <div className="flex flex-col gap-0.5 text-sm">
      {plan.state === "APPLICABLE" ? (
        <>
          <p className="tabular-nums">
            Periksa <strong>{qty(plan.sample_size, context.uom)}</strong>{boxes !== null && ` dari ${formatNumber(boxes)} box yang dibuka`} · Terima sampai {formatNumber(plan.ac)} (Ac) · Tolak mulai {formatNumber(plan.re)} (Re)
          </p>
          <p className="text-xs text-muted-foreground">Standar sampling: {samplingVersionName(plan.standard)}{isDefault && " (Default)"}</p>
        </>
      ) : (
        <>
          <p>Lot ini tidak memakai rencana sampling.{boxes !== null && ` Periksa dari ${formatNumber(boxes)} box yang dibuka.`}</p>
          <p className="text-xs text-muted-foreground">{samplingPlanReason(plan)}</p>
        </>
      )}
      {changed && <p className="text-xs font-semibold">Rencana berubah</p>}
    </div>
  );
}

const CHECK_HINT: Record<DecisionFormValues["result"], string> = {
  "": "Ada reject. Pilih kelanjutan lot ini.",
  RECHECK: "Pemeriksaan ini tersimpan di riwayat, lalu lot diperiksa lagi.",
  RELEASED: "Cek kualitas selesai. Keputusan Akhir terbuka sesudah cek kuantitas juga selesai.",
  HOLD: "Lot ditahan dengan Berita Acara. Lot dilanjutkan sesudah BA bertanda tangan diunggah.",
  REJECT_LOT: "",
};
const HOLD_HINT: Record<DecisionFormValues["result"], string> = {
  "": "", RECHECK: "", HOLD: "",
  RELEASED: "Isi total reject hasil sortir. Isi 0 bila tidak ada tambahan reject.",
  REJECT_LOT: "Semua barang yang belum diputuskan menjadi REJECT. Tidak ada yang dikirim ke gudang tujuan.",
};
const REASON_LABEL = { RECHECK: "Alasan", RELEASED: "Alasan release di atas batas", HOLD: "Alasan menahan lot", REJECT_LOT: "Alasan menolak lot" } as const;

type DecisionLotFormProps = {
  form: UseFormReturn<DecisionFormValues>;
  values: DecisionFormValues;
  context: DecisionContext;
  lot: IncomingLot;
  onPreparing: (change: 1 | -1) => void;
  onOpenPhoto: (photo: ShownDefectPhoto) => void;
};

/** The entries of one quality check: Total Reject, its lines, and what QC does with the lot (final-decision ui.md → Cek Kualitas). */
export function DecisionLotForm({ form, values, context, lot, onPreparing, onOpenPhoto }: DecisionLotFormProps) {
  const { stage, first } = context;
  const whole = context.lot.plan !== null;
  const held = stage === "HOLD";
  // The rest of an older lot that is partly GOOD or issued is rejected with its lines (lot-inspection AC66).
  // BR28: that rejection moves the stock, so it waits for the count.
  const rejectable = context.counted && canRejectLot(context.lot);
  const result = entryResult(values, context);
  const asksTotal = !held || values.result === "RELEASED";
  const rejected = readQuantity(values.total_reject_qty);
  const sum = defectSum(values, context);
  const good = checkedGood(values, context);
  const outcome = (
    <LotOutcomeField form={form} name="result" title="Kelanjutan lot" hint={held && !rejectable
      ? `Semua sisa lot reject? Isi ${qty(startDecisionQuantities(context.lot).good_qty, context.uom)} pada Total Reject Hasil Sortir.`
      : (held ? HOLD_HINT : CHECK_HINT)[values.result]}
      options={held
        ? [{ value: "RELEASED", label: "Release" }, ...(rejectable ? [{ value: "REJECT_LOT" as const, label: "Tolak seluruh lot" }] : [])]
        : checkOutcomes(context.rechecks_left)} />
  );
  return (
    <>
      {stage === "LATER" && (
        <StoredDefectLines title={whole ? "Reject sampel" : "Reject"} defects={(first?.defects ?? []).filter((defect) => defect.source === "SAMPLE")}
          uom={whole ? null : context.uom} onOpenPhoto={onOpenPhoto} />
      )}
      {held && outcome}
      {asksTotal && (
        <div className="grid grid-cols-2 items-start gap-3">
          <InputForm name="total_reject_qty" control={form.control} label={stage === "FIRST" ? "Total Reject" : "Total Reject Hasil Sortir"} required
            inputMode={whole ? "numeric" : "decimal"} autoComplete="off" className={touchField}
            suffix={context.uom && <span className="text-xs text-muted-foreground">{context.uom}</span>}
            onChange={(event) => {
              // The first line opens by itself (final-decision BR10).
              if (readQuantity(event.target.value) > 0 && form.getValues("defects").length === 0) form.setValue("defects", [blankDefectLine()]);
            }} />
          <div className="space-y-1.5">
            <p id="checked-good" className="text-[10px] font-extrabold uppercase text-muted-foreground">Good</p>
            <output aria-labelledby="checked-good" htmlFor="total_reject_qty" className="flex h-9 items-center text-sm font-semibold tabular-nums max-sm:h-11">
              {good === null ? "—" : qty(good, context.uom)}
            </output>
          </div>
        </div>
      )}
      {showsDefects(values, context) && (
        <DecisionDefectLines form={form} whole={whole} onPreparing={onPreparing} onOpenPhoto={onOpenPhoto}
          hint={<>
            Satu pcs dicatat satu kali. Jumlah semua baris harus sama dengan total reject.
            {correctedFirstDecision(lot) && <span className="block font-semibold text-foreground">Diisi dari pemeriksaan yang dikoreksi. Periksa lagi.</span>}
          </>}>
          {/* The region stays mounted, so a screen reader hears each change. */}
          <p aria-live="polite" className={cn("text-sm font-semibold tabular-nums", sum?.matches === false && "text-destructive")}>
            {sum?.text}{sum?.matches === false && ". Samakan dulu untuk menyimpan."}
          </p>
        </DecisionDefectLines>
      )}
      {!held && <DecisionRecommendation recommendation={shownRecommendation(values, context)} plan={context.lot.plan}
        defectQty={stage === "FIRST" ? rejected : first?.sample_defect_qty ?? 0} />}
      {!held && rejected > 0 && outcome}
      {asksDeviationReason(values, context) && result && (
        <InputForm name="deviation_reason" control={form.control} label={REASON_LABEL[result]} required maxLength={REASON_MAX} autoComplete="off" className={touchField} />
      )}
      {(!held || values.result !== "") && (
        <InputForm name="notes" control={form.control} label="Catatan (opsional)" maxLength={NOTES_MAX} autoComplete="off" className={touchField} />
      )}
    </>
  );
}

/** The result of the entries in the footer (D7). */
export function decisionSummary(values: DecisionFormValues, context: DecisionContext): string {
  if (rejectsLot(values, context)) return `REJECT ${qty(context.lot.undecided_qty, context.uom)}`;
  const good = checkedGood(values, context);
  if (good === null) return "Good — · Reject —";
  const typed = readQuantity(values.total_reject_qty);
  // After a HOLD the rejects of its sample count too, so Good and Reject add up to the lot (final-decision BR13).
  const sampled = context.stage === "FIRST" ? 0 : startDecisionQuantities(context.lot).reject_qty;
  const parts = sampled > 0 ? ` (${formatQuantity(sampled)} sampel + ${formatQuantity(typed)} sortir)` : "";
  return `Good ${formatQuantity(good)} · Reject ${qty(sampled + typed, context.uom)}${parts}`;
}
