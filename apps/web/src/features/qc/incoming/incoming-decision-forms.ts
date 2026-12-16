import type { FieldPath } from "react-hook-form";
import {
  findSampleDecision, hasOpenHold, isHoldRequired, needsDeviationReason, startDecisionQuantities, summarizeLotDecisions,
  type DecisionDefectInput, type DecisionLot, type LotDecision,
} from "@erp/shared/qc/incoming/decision-calculation";
import type { QCDecisionDefectInputDTO, QCDecisionItemInputDTO, QCDecisionSamplePurposeDTO } from "@erp/shared/qc/incoming/incoming-decision.schema";
import type { QCSamplingPlanDTO, ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import type { QCDecisionResultDTO } from "@erp/shared/enums";
import { formatQuantity } from "@/lib/utils";
import { optionalText, round2 } from "../qc-form";
import type { QCFileSelection } from "../qc-file-selection";
import { isExactQuantity, parseQCNumber } from "./qc-number";

// Form model of "Keputusan Kualitas": one lot per save (docs/modules/qc/lot-inspection/ui.md). The check of its entries is in
// incoming-decision-form.schema.ts. The other forms: incoming-forms.ts and incoming-count-forms.ts.

// The plan of a decided lot as the dialog showed it, and the version chosen for it (sampling-standard-simplify BR12, BR13).
export type DecisionPlanChoice = Pick<QCDecisionItemInputDTO, "sampling_plan_key" | "sampling_standard_slug" | "sampling_reason">;

type IncomingItem = NonNullable<ResponseQCIncomingDTO["items"]>[number];
export type IncomingLot = IncomingItem["lots"][number];
export type DecisionLotRow = { item: IncomingItem; lot: IncomingLot };

/** Only a counted lot with an undecided quantity can get a decision. */
export const decidableLots = (incoming: ResponseQCIncomingDTO): DecisionLotRow[] =>
  (incoming.items ?? []).flatMap((item) => item.lots.filter((lot) => lot.hold_qty > 0 && lot.counted_at !== null).map((lot) => ({ item, lot })));

type LotDecisionResponse = IncomingLot["decisions"][number];

/** The HOLD that a signed BA belongs to. The decision dialog, the menu of the lot, and Penyerahan give it. */
export type BaHold = {
  slug: string;
  ba_number: string;
  held_qty: number;
  uom: string | null;
  item_name: string;
  lot_code: string;
  /** The version of the lot: every upload raises it. */
  lot_version: number;
  /** Signed files that the HOLD has already. */
  file_count: number;
};

/** A new photo, or a stored photo of a corrected decision of the same lot (AB11). */
export type DefectPhoto = QCFileSelection | { slug: string; original_name: string };
/** A baris cacat as the user types it. The numbers stay text: an Indonesian number is read at the save. */
export type DefectLine = { defect_qty: string; reason: string; photos: DefectPhoto[] };
export type SampleLine = { purpose: QCDecisionSamplePurposeDTO; recipient_name: string; qty: string; purpose_detail: string };
export type DecisionFormValues = {
  result: QCDecisionResultDTO;
  /** "Tindakan untuk lot ini" of a lot on HOLD (D8). Empty until QC chooses. */
  action: "" | "SORT" | "REJECT_ALL";
  no_defects: boolean;
  defects: DefectLine[];
  sorting: DefectLine[];
  good_qty: string;
  reject_qty: string;
  /** QC typed the field, so the form no longer fills it (BR38). */
  good_touched: boolean;
  reject_touched: boolean;
  deviation_reason: string;
  notes: string;
  samples: SampleLine[];
  /** The chosen sampling version; "" is the default. It belongs to the shown lot (D6). */
  standard: string;
  standard_reason: string;
};

export const blankDefectLine = (): DefectLine => ({ defect_qty: "", reason: "", photos: [] });
export const blankSampleLine = (): SampleLine => ({ purpose: "SAMPLING", recipient_name: "", qty: "", purpose_detail: "" });

/** FIRST asks for the cacat sampel. LATER uses those of the first decision (BR44). HOLD is an open HOLD (BR53). */
export type DecisionStage = "FIRST" | "LATER" | "HOLD";
export type DecisionContext = {
  stage: DecisionStage;
  /** What the rules read. `plan` is the plan that the dialog shows. */
  lot: DecisionLot;
  /** The active decision with the cacat sampel. */
  first: LotDecisionResponse | undefined;
  hold: LotDecisionResponse | undefined;
  uom: string | null;
};

const activeDecisions = (lot: Pick<IncomingLot, "decisions">) => lot.decisions.filter((decision) => !decision.reversed);

const toLotDecision = (decision: LotDecisionResponse): LotDecision & { response: LotDecisionResponse } => ({
  response: decision,
  // A decision from before the release has none of these fields.
  result: decision.result ?? "DECIDED",
  good_qty: decision.good_qty,
  reject_qty: decision.reject_qty,
  sample_defect_qty: decision.sample_defect_qty ?? null,
  uses_earlier_sample: Boolean(decision.sample_decision_slug),
  recommendation: decision.recommendation ?? null,
  defects: decision.defects ?? [],
});

/** The signed BA files of a HOLD that were not deleted (BR52). */
export const activeBaFiles = (hold: Pick<LotDecisionResponse, "ba_files"> | undefined) => (hold?.ba_files ?? []).filter((file) => file.deleted_at === null);

/** Why a lot is held: the sample of the HOLD, or of the `first` decision when the rest of a decided lot is held (BR44). */
export function holdSample(hold: LotDecisionResponse, first: LotDecisionResponse | undefined) {
  const defects = hold.defects?.length ? hold.defects : first?.defects ?? [];
  return {
    plan: hold.sampling_plan ?? first?.sampling_plan ?? null,
    defectQty: hold.sample_defect_qty ?? first?.sample_defect_qty ?? null,
    defects: defects.filter((defect) => defect.source === "SAMPLE"),
  };
}

/** What "Unggah BA" shows and sends for the HOLD of a lot. */
export const baHoldOf = ({ item, lot }: DecisionLotRow, hold: LotDecisionResponse): BaHold => ({
  slug: hold.slug, ba_number: hold.ba_number ?? "", held_qty: hold.held_qty ?? 0, uom: item.rm.uom, item_name: item.rm.name, lot_code: lot.lot_code,
  lot_version: lot.version, file_count: activeBaFiles(hold).length,
});

/** BR53: a lot on HOLD waits for its signed BA before any decision. */
export const waitsForBa = ({ stage, hold }: Pick<DecisionContext, "stage" | "hold">): boolean => stage === "HOLD" && activeBaFiles(hold).length === 0;

export function decisionContext(lot: IncomingLot, uom: string | null, plan: QCSamplingPlanDTO | undefined): DecisionContext {
  const decisions = activeDecisions(lot).map(toLotDecision);
  const first = findSampleDecision(decisions)?.response;
  const hold = hasOpenHold(decisions) ? decisions.at(-1)?.response : undefined;
  return {
    stage: hold ? "HOLD" : first ? "LATER" : "FIRST",
    lot: {
      lot_qty: lot.accepted_qty,
      undecided_qty: lot.hold_qty,
      decisions,
      plan: plan?.state === "APPLICABLE" ? { sample_size: plan.sample_size, ac: plan.ac } : null,
    },
    first,
    hold,
    uom,
  };
}

/** The last corrected first decision: its baris cacat and photos start the new first decision (ui.md → Start values). */
export const correctedFirstDecision = (lot: IncomingLot): LotDecisionResponse | undefined =>
  activeDecisions(lot).some((decision) => (decision.sample_defect_qty ?? null) !== null) ? undefined
    : lot.decisions.filter((decision) => decision.reversed && (decision.sample_defect_qty ?? null) !== null && (decision.defects ?? []).length > 0).at(-1);

export function startDecisionValues(lot: IncomingLot): DecisionFormValues {
  const earlier = correctedFirstDecision(lot)?.defects ?? [];
  const linesOf = (source: "SAMPLE" | "SORTING"): DefectLine[] => earlier.filter((defect) => defect.source === source).map((defect) => ({
    defect_qty: formatQuantity(defect.defect_qty),
    reason: defect.reason,
    photos: defect.photos.map(({ slug, original_name }) => ({ slug, original_name })),
  }));
  return {
    result: "DECIDED", action: "", no_defects: false, defects: linesOf("SAMPLE"), sorting: linesOf("SORTING"),
    good_qty: "", reject_qty: "", good_touched: false, reject_touched: false,
    deviation_reason: "", notes: "", samples: [], standard: "", standard_reason: "",
  };
}

/** A quantity of the form: 0 for a text that is empty, unreadable, or too large for the rules. The check of the form reports those. */
export function readQuantity(text: string): number {
  const value = parseQCNumber(text, 2) ?? 0;
  return isExactQuantity(value) ? value : 0;
}

const toDefectInputs = (source: DecisionDefectInput["source"], lines: readonly DefectLine[]): DecisionDefectInput[] =>
  lines.map((line) => ({ source, defect_qty: readQuantity(line.defect_qty) }));

/** The cacat sampel that count now: only a first decision has its own, and the tick excludes them (BR36, BR44). */
export const sampleDefects = (values: DecisionFormValues, { stage }: DecisionContext): DecisionDefectInput[] =>
  stage === "FIRST" ? toDefectInputs("SAMPLE", values.defects) : [];

/** The result that the save sends. At or above Re a first decision can only be a HOLD (BR39); an open HOLD is decided. */
export function entryResult(values: DecisionFormValues, context: DecisionContext): QCDecisionResultDTO {
  if (context.stage === "HOLD") return "DECIDED";
  return isHoldRequired(context.lot, sampleDefects(values, context)) ? "HOLD" : values.result;
}

/** "Tolak seluruh lot" rejects the rest. It is the whole lot only while no part of it has left as GOOD (BR47). */
export const rejectsWholeLot = ({ lot }: DecisionContext): boolean =>
  round2(summarizeLotDecisions(lot.decisions).reject_qty + lot.undecided_qty) === lot.lot_qty;

/** BR47: the rest of a lot with GOOD needs baris cacat, so "Tolak sisa lot" opens the cacat sortir too. */
export const showsSorting = (values: DecisionFormValues, context: DecisionContext): boolean => {
  if (entryResult(values, context) === "HOLD") return false;
  if (context.stage === "HOLD") return values.action === "SORT" || (values.action === "REJECT_ALL" && (!rejectsWholeLot(context) || values.sorting.length > 0));
  return values.sorting.length > 0;
};

const sortingDefects = (values: DecisionFormValues, context: DecisionContext): DecisionDefectInput[] =>
  showsSorting(values, context) ? toDefectInputs("SORTING", values.sorting) : [];

/** GOOD and REJECT as the form fills them (BR38), or null while the entries give no start. */
function filledQuantities(values: DecisionFormValues, context: DecisionContext): { good_qty: number; reject_qty: number } | null {
  const sorting = sortingDefects(values, context);
  const defects = [...sampleDefects(values, context), ...sorting];
  if (context.stage === "HOLD") {
    if (values.action === "REJECT_ALL") return { good_qty: 0, reject_qty: context.lot.undecided_qty };
    // "Sortir lot" starts empty: GOOD is never filled in before QC recorded what the sorting found.
    if (!sorting.some((defect) => defect.defect_qty > 0)) return null;
  }
  if (context.stage === "FIRST" && !values.no_defects && !defects.some((defect) => defect.defect_qty > 0)) return null;
  return startDecisionQuantities(context.lot, defects);
}

/** The texts of GOOD and REJECT: what QC typed, else what the form fills in. GOOD follows a typed REJECT. */
export function shownQuantities(values: DecisionFormValues, context: DecisionContext): { good_qty: string; reject_qty: string } {
  const filled = filledQuantities(values, context);
  const reject = values.reject_touched ? values.reject_qty : filled ? formatQuantity(filled.reject_qty) : "";
  if (values.good_touched) return { good_qty: values.good_qty, reject_qty: reject };
  if (!filled) return { good_qty: "", reject_qty: reject };
  const follows = values.reject_touched && values.action !== "REJECT_ALL";
  const good = follows ? Math.max(round2(context.lot.undecided_qty - readQuantity(reject)), 0) : filled.good_qty;
  return { good_qty: formatQuantity(good), reject_qty: reject };
}

/** The entry that the shared rules read: the same values as the request. */
export function decisionEntry(values: DecisionFormValues, context: DecisionContext) {
  const result = entryResult(values, context);
  const shown = shownQuantities(values, context);
  return {
    result,
    ...(result === "DECIDED" && { good_qty: readQuantity(shown.good_qty), reject_qty: readQuantity(shown.reject_qty) }),
    no_defects: context.stage === "FIRST" && values.no_defects,
    defects: [...sampleDefects(values, context), ...sortingDefects(values, context)],
    deviation_reason: values.deviation_reason,
  };
}

/** "Alasan Berbeda dari Rekomendasi" and "Alasan Menahan Lot" show only when a rule asks for them (BR40, BR49). */
export const asksDeviationReason = (values: DecisionFormValues, context: DecisionContext): boolean =>
  needsDeviationReason(decisionEntry(values, context), context.lot);

/** One save of one lot. The photos have an id each, so the key layer sees another photo as another payload (FS10). */
export type DecisionCommand = {
  lot_code: string;
  expected_version: number;
  decision_items: [QCDecisionItemInputDTO];
  photos: QCFileSelection[];
};
export type DecisionVersions = { lot_slug: string; lot_code: string; expected_lot_version: number; expected_version: number };

const isNewPhoto = (photo: DefectPhoto): photo is QCFileSelection => "file" in photo;

/** The lines that a save sends, in the order of the request: the cacat sampel first. */
const sentLines = (values: DecisionFormValues, context: DecisionContext) => [
  ...(context.stage === "FIRST" ? values.defects : []).map((line, index) => ({ line, source: "SAMPLE" as const, field: `defects.${index}` as const })),
  ...(showsSorting(values, context) ? values.sorting : []).map((line, index) => ({ line, source: "SORTING" as const, field: `sorting.${index}` as const })),
];

export function toDecisionCommand(values: DecisionFormValues, context: DecisionContext, versions: DecisionVersions, plan: DecisionPlanChoice): DecisionCommand {
  const result = entryResult(values, context);
  const shown = shownQuantities(values, context);
  const photos: QCFileSelection[] = [];
  const defects = sentLines(values, context).map(({ line, source }): QCDecisionDefectInputDTO => ({
    source,
    defect_qty: readQuantity(line.defect_qty),
    reason: line.reason.trim(),
    photos: line.photos.map((photo) => isNewPhoto(photo) ? { file_position: photos.push(photo) } : { photo_slug: photo.slug }),
  }));
  const item: QCDecisionItemInputDTO = { lot_slug: versions.lot_slug, expected_lot_version: versions.expected_lot_version, result };
  if (result === "DECIDED") {
    if (shown.good_qty.trim()) item.good_qty = readQuantity(shown.good_qty);
    if (shown.reject_qty.trim()) item.reject_qty = readQuantity(shown.reject_qty);
    if (values.samples.length > 0) {
      item.samples = values.samples.map((sample) => ({
        purpose: sample.purpose, recipient_name: sample.recipient_name.trim(), qty: readQuantity(sample.qty), purpose_detail: sample.purpose_detail.trim(),
      }));
    }
  }
  if (context.stage === "FIRST") {
    if (values.no_defects) item.no_defects = true;
    // BR44: a later decision keeps the plan of the first one, so it names no plan and no version.
    item.sampling_plan_key = plan.sampling_plan_key;
    if (plan.sampling_standard_slug) {
      item.sampling_standard_slug = plan.sampling_standard_slug;
      const reason = optionalText(plan.sampling_reason);
      if (reason) item.sampling_reason = reason;
    }
  }
  if (defects.length > 0) item.defects = defects;
  const deviation = optionalText(values.deviation_reason);
  if (deviation && asksDeviationReason(values, context)) item.deviation_reason = deviation;
  const notes = optionalText(values.notes);
  if (notes) item.notes = notes;
  return { lot_code: versions.lot_code, expected_version: versions.expected_version, decision_items: [item], photos };
}

/** Maps a path of the request, or of the decision item, to the field that the user sees. */
export function decisionPathMapper(values: DecisionFormValues, context: DecisionContext) {
  const lines = sentLines(values, context);
  return (wirePath: string): FieldPath<DecisionFormValues> | null => {
    const file = /^photos\.(\d+)$/.exec(wirePath);
    if (file) {
      let position = Number(file[1]);
      for (const { line, field } of lines) {
        const own = line.photos.filter(isNewPhoto).length;
        if (position < own) return `${field}.photos`;
        position -= own;
      }
      return null;
    }
    const path = wirePath.replace(/^decision_items\.0\.?/, "");
    const defect = /^defects\.(\d+)(?:\.(\w+))?/.exec(path);
    if (defect) {
      const field = lines[Number(defect[1])]?.field;
      if (!field) return null;
      if (defect[2] === "reason" || defect[2] === "photos") return `${field}.${defect[2]}`;
      return `${field}.defect_qty`;
    }
    const sample = /^samples\.(\d+)\.(\w+)/.exec(path);
    if (sample) {
      const index = Number(sample[1]);
      const key = sample[2];
      return key === "purpose" || key === "recipient_name" || key === "purpose_detail" ? `samples.${index}.${key}` : `samples.${index}.qty`;
    }
    switch (path) {
      // The message of the whole section shows under its tick.
      case "defects": case "no_defects": return "no_defects";
      case "samples": return values.samples.length > 0 ? `samples.${values.samples.length - 1}.qty` : null;
      case "sampling_reason": case "sampling_standard_slug": return "standard_reason";
      case "result": case "good_qty": case "reject_qty": case "deviation_reason": case "notes": return path;
      default: return null;
    }
  };
}

/** The entries without the values that the form fills in itself, so an automatic GOOD never counts as a change (D5). */
export const enteredText = (values: DecisionFormValues): string =>
  JSON.stringify({ ...values, good_qty: values.good_touched ? values.good_qty : "", reject_qty: values.reject_touched ? values.reject_qty : "" });
