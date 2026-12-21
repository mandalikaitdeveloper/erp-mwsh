import type { FieldPath } from "react-hook-form";
import {
  activeDecisions, canRejectLot, decisionsBeforeRecheck, entryRecommendation, findSampleDecision, hasOpenHold, needsDeviationReason, startDecisionQuantities,
  type DecisionLot, type LotDecision,
} from "@erp/shared/qc/incoming/decision-calculation";
import { lotSteps, rechecksLeft, type LotSteps } from "@erp/shared/qc/incoming/final-decision-calculation";
import { openedBoxes } from "@erp/shared/qc/incoming/count-calculation";
import {
  defectSumMessage, type QCDecisionDefectInputDTO, type QCDecisionItemInputDTO, type RequestQCIncomingFinalDecisionDTO,
} from "@erp/shared/qc/incoming/incoming-decision.schema";
import type { QCSamplingPlanDTO, ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import type { QCDecisionRecommendationDTO, QCQualityCheckResultDTO } from "@erp/shared/enums";
import { formatQuantity } from "@/lib/utils";
import { optionalText, round2 } from "../qc-form";
import type { QCFileSelection } from "../qc-file-selection";
import { isExactQuantity, parseQCNumber } from "./qc-number";

// Form model of "Cek Kualitas": one lot per save (docs/modules/qc/final-decision/ui.md). The check of its entries is in
// incoming-decision-form.schema.ts. The other forms: incoming-forms.ts, incoming-count-forms.ts, and incoming-final-form.schema.ts.

// The plan of a checked lot as the dialog showed it, and the version chosen for it (sampling-standard-simplify BR12, BR13).
export type DecisionPlanChoice = Pick<QCDecisionItemInputDTO, "sampling_plan_key" | "sampling_standard_slug" | "sampling_reason">;

type IncomingItem = NonNullable<ResponseQCIncomingDTO["items"]>[number];
export type IncomingLot = IncomingItem["lots"][number];
export type DecisionLotRow = { item: IncomingItem; lot: IncomingLot };

const lotsAt = (incoming: ResponseQCIncomingDTO, waits: (steps: LotSteps) => boolean): DecisionLotRow[] =>
  (incoming.items ?? []).flatMap((item) => item.lots.filter((lot) => waits(lotSteps(lot))).map((lot) => ({ item, lot })));

/** The lots that wait for a quality check, or that a quality HOLD keeps. The count can still be open (final-decision BR28). */
export const decidableLots = (incoming: ResponseQCIncomingDTO): DecisionLotRow[] => lotsAt(incoming, (steps) => steps.quality !== "DONE");
/** The lots that both checks released: they wait for "Keputusan Akhir" (final-decision BR14). */
export const finalLots = (incoming: ResponseQCIncomingDTO): DecisionLotRow[] => lotsAt(incoming, (steps) => steps.final === "READY");

type LotDecisionResponse = IncomingLot["decisions"][number];

/** The HOLD that a signed BA belongs to. The check dialogs, the menu of the lot, and Penyerahan give it. */
export type BaHold = {
  /** COUNT: a HOLD of the quantity check (final-decision BR7). DECISION: one of the quality check. */
  owner: "COUNT" | "DECISION";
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
/** A baris reject as the user types it. The numbers stay text: an Indonesian number is read at the save. */
export type DefectLine = { defect_qty: string; reason: string; photos: DefectPhoto[] };
export type DecisionFormValues = {
  total_reject_qty: string;
  defects: DefectLine[];
  /** What QC does with the lot (final-decision BR12, BR13). Empty until QC chooses. */
  result: "" | QCQualityCheckResultDTO;
  deviation_reason: string;
  notes: string;
  /** The chosen sampling version; "" is the default. It belongs to the shown lot (D6). */
  standard: string;
  standard_reason: string;
  /** QC started "Cek lagi" of a held lot, so the form is a new first check (final-decision BR34). */
  recheck: boolean;
};

export const blankDefectLine = (): DefectLine => ({ defect_qty: "", reason: "", photos: [] });

/** FIRST checks the sample. LATER sorts the rest of a lot that has a first decision (BR44). HOLD is the follow-up of an open HOLD (BR53). */
export type DecisionStage = "FIRST" | "LATER" | "HOLD";
export type DecisionContext = {
  stage: DecisionStage;
  /** What the rules read. `plan` is the plan that the dialog shows. */
  lot: DecisionLot;
  /** The active decision with the cacat sampel. */
  first: LotDecisionResponse | undefined;
  hold: LotDecisionResponse | undefined;
  uom: string | null;
  /** "Cek ke-N" of the next check, and the "Cek ulang" that the lot still has (final-decision BR12). */
  check_number: number;
  rechecks_left: number;
  /** Before the count the quantity is the received one, and the whole lot cannot be rejected yet (final-decision BR28). */
  counted: boolean;
  /** The sample comes from the opened boxes (final-decision BR8): those of the count, or of the Packing List before it. */
  opened_boxes: number | null;
};

const toLotDecision = (decision: LotDecisionResponse): LotDecision & { response: LotDecisionResponse } => ({
  response: decision,
  result: decision.result,
  good_qty: decision.good_qty,
  reject_qty: decision.reject_qty,
  sample_defect_qty: decision.sample_defect_qty,
  uses_earlier_sample: Boolean(decision.sample_decision_slug),
  recommendation: decision.recommendation,
  defects: decision.defects,
});

/** The signed BA files of a HOLD that were not deleted (BR52). */
export const activeBaFiles = (hold: Pick<LotDecisionResponse, "ba_files"> | undefined) => hold?.ba_files.filter((file) => file.deleted_at === null) ?? [];

/** Why a lot is held: the sample of the HOLD, or of the `first` decision when the rest of a decided lot is held (BR44). */
export function holdSample(hold: LotDecisionResponse, first: LotDecisionResponse | undefined) {
  const sampleOf = (decision: LotDecisionResponse | undefined) => decision?.defects.filter((defect) => defect.source === "SAMPLE") ?? [];
  const own = sampleOf(hold);
  return {
    plan: hold.sampling_plan ?? first?.sampling_plan ?? null,
    defectQty: hold.sample_defect_qty ?? first?.sample_defect_qty ?? null,
    defects: own.length > 0 ? own : sampleOf(first),
  };
}

/** What "Unggah BA" shows and sends for a HOLD of the quality check. */
export const baHoldOf = ({ item, lot }: DecisionLotRow, hold: LotDecisionResponse): BaHold => ({
  owner: "DECISION", slug: hold.slug, ba_number: hold.ba_number ?? "", held_qty: hold.held_qty ?? 0, uom: item.unit.name, item_name: item.item.name, lot_code: lot.lot_code,
  lot_version: lot.version, file_count: activeBaFiles(hold).length,
});

/** What "Unggah BA" shows and sends for a HOLD of the quantity check: the whole received quantity waits. */
export const baCountHoldOf = ({ item, lot }: DecisionLotRow, hold: IncomingLot["counts"][number]): BaHold => ({
  owner: "COUNT", slug: hold.slug, ba_number: hold.ba_number ?? "", held_qty: lot.received_qty, uom: item.unit.name, item_name: item.item.name, lot_code: lot.lot_code,
  lot_version: lot.version, file_count: activeBaFiles(hold).length,
});

/** A quality HOLD that waits for its follow-up keeps the lot out of the lots to check (final-decision BR34). */
export const isHeldLot = ({ lot }: DecisionLotRow): boolean => lotSteps(lot).quality === "HOLD";
/** "Cek lagi" replaces the open HOLD. A HOLD of the rest of an older lot has no sample of its own, so it only ends with a Release. */
export const canRecheck = ({ lot }: DecisionLotRow): boolean => decisionsBeforeRecheck(activeDecisions(lot.decisions)) !== null;

/** `recheck`: the new check of a held lot, which starts without its HOLD (final-decision BR34). */
export function decisionContext(lot: IncomingLot, uom: string | null, live: QCSamplingPlanDTO | undefined, recheck = false): DecisionContext {
  const active = activeDecisions(lot.decisions);
  const decisions = (recheck ? decisionsBeforeRecheck(active) ?? active : active).map(toLotDecision);
  const first = findSampleDecision(decisions)?.response;
  const hold = hasOpenHold(decisions) ? decisions.at(-1)?.response : undefined;
  // The follow-up of a HOLD keeps the plan of its sample; the live plan belongs to "Cek lagi".
  const plan = hold ? hold.sampling_plan ?? first?.sampling_plan ?? undefined : live;
  const packed = (lot.packing_lines ?? []).reduce((sum, line) => sum + line.box_count, 0);
  const count = lot.counts.filter((entry) => !entry.reversed && entry.outcome === "RELEASED").at(-1);
  return {
    stage: hold ? "HOLD" : first ? "LATER" : "FIRST",
    lot: {
      lot_qty: lot.accepted_qty,
      undecided_qty: lot.hold_qty,
      decisions,
      plan: plan && "sample_size" in plan ? { sample_size: plan.sample_size, ac: plan.ac } : null,
    },
    first,
    hold,
    uom,
    check_number: lot.decisions.filter((decision) => !decision.reversed).length + 1,
    rechecks_left: rechecksLeft(lot.decisions),
    counted: lot.counted_at !== null,
    opened_boxes: lot.counted_at === null && packed > 0 ? openedBoxes(packed, 0) : count?.opened_box_count ?? null,
  };
}

/**
 * The check whose baris issue start the new first check: the last Cek ulang or, for `recheck`, the HOLD (final-decision BR32), or the
 * corrected check (lot-inspection ui.md → Start values). A lot with an active sample has none: its next rejects come on top of that sample.
 */
export function startingCheck(lot: IncomingLot, recheck = false): LotDecisionResponse | undefined {
  const active = activeDecisions(lot.decisions);
  const replaced = recheck && decisionsBeforeRecheck(active) ? active.at(-1) : undefined;
  if (active.some((decision) => decision !== replaced && decision.sample_defect_qty !== null)) return undefined;
  return lot.decisions.filter((decision) => (decision === replaced || (decision.result === "RECHECK") !== decision.reversed)
    && decision.sample_defect_qty !== null && decision.defects.length > 0).at(-1);
}

export function startDecisionValues(lot: IncomingLot, recheck = false): DecisionFormValues {
  const before = startingCheck(lot, recheck);
  const held = !recheck && hasOpenHold(activeDecisions(lot.decisions).map(toLotDecision));
  const defects = (before?.defects ?? []).filter((defect) => defect.source === "SAMPLE");
  return {
    total_reject_qty: defects.length > 0 ? formatQuantity(round2(defects.reduce((sum, defect) => sum + defect.defect_qty, 0))) : held ? "0" : "",
    defects: defects.map((defect) => ({
      defect_qty: formatQuantity(defect.defect_qty),
      reason: defect.reason,
      // Only the photos of a corrected check can be used again (AB11). Those of a Cek ulang stay with that check.
      photos: before?.reversed ? defect.photos.map(({ slug, original_name }) => ({ slug, original_name })) : [],
    })),
    result: "", deviation_reason: "", notes: "", standard: "", standard_reason: "", recheck,
  };
}

/** A quantity of the form: 0 for a text that is empty, unreadable, or too large for the rules. The check of the form reports those. */
export function readQuantity(text: string): number {
  const value = parseQCNumber(text, 2) ?? 0;
  return isExactQuantity(value) ? value : 0;
}
const isReadable = (text: string): boolean => {
  const value = parseQCNumber(text, 2);
  return text.trim() === "" || (value !== null && isExactQuantity(value));
};

/**
 * "Tolak seluruh lot" has no Total Reject and no lines (final-decision BR13). It moves the stock, so it waits for the count
 * (BR28). A draft can hold it for a lot that no longer offers it, for example after a count correction cleared the count.
 */
export const rejectsLot = (values: DecisionFormValues, { stage, lot, counted }: DecisionContext): boolean =>
  stage === "HOLD" && values.result === "REJECT_LOT" && counted && canRejectLot(lot);

/** The result that the save sends, or undefined while QC still has to choose. Without a reject it is a Release (BR12). */
export function entryResult(values: DecisionFormValues, context: DecisionContext): QCQualityCheckResultDTO | undefined {
  if (context.stage === "HOLD") return values.result === "RELEASED" || rejectsLot(values, context) ? values.result || undefined : undefined;
  if (values.total_reject_qty.trim() === "" || !isReadable(values.total_reject_qty)) return undefined;
  if (readQuantity(values.total_reject_qty) === 0) return "RELEASED";
  return values.result === "" || values.result === "REJECT_LOT" ? undefined : values.result;
}

/** The lines show and count only with a Total Reject above 0 (final-decision BR10). */
export const showsDefects = (values: DecisionFormValues, context: DecisionContext): boolean =>
  !rejectsLot(values, context) && readQuantity(values.total_reject_qty) > 0;
const sentLines = (values: DecisionFormValues, context: DecisionContext): readonly DefectLine[] => (showsDefects(values, context) ? values.defects : []);

/** BR11: both numbers, and whether they match. Null while the lines do not count, or while a number is unreadable. */
export function defectSum(values: DecisionFormValues, context: DecisionContext): { matches: boolean; text: string } | null {
  if (!showsDefects(values, context) || !values.defects.every((line) => isReadable(line.defect_qty))) return null;
  const total = readQuantity(values.total_reject_qty);
  const message = defectSumMessage(total, values.defects.map((line) => readQuantity(line.defect_qty)));
  return { matches: message === null, text: message ?? `Jumlah baris ${formatQuantity(total)} dari ${formatQuantity(total)}` };
}

/** What this check looks at: the units to check for a first check with a plan, else the rest of the lot (final-decision BR9). */
export const checkedQuantity = ({ lot, stage }: DecisionContext): number =>
  stage === "FIRST" && lot.plan ? lot.plan.sample_size : startDecisionQuantities(lot).good_qty;

/** Good of this check. Null without a Total Reject. */
export function checkedGood(values: DecisionFormValues, context: DecisionContext): number | null {
  if (rejectsLot(values, context)) return 0;
  if (values.total_reject_qty.trim() === "" || !isReadable(values.total_reject_qty)) return null;
  return Math.max(0, round2(checkedQuantity(context) - readQuantity(values.total_reject_qty)));
}

/** The entry that the shared rules read: the same values as the request. A check without a choice reads as "Cek ulang", which asks for nothing more. */
export const decisionEntry = (values: DecisionFormValues, context: DecisionContext) => ({
  result: entryResult(values, context) ?? "RECHECK",
  total_reject_qty: rejectsLot(values, context) ? 0 : readQuantity(values.total_reject_qty),
  defects: sentLines(values, context).map((line) => ({ defect_qty: readQuantity(line.defect_qty) })),
  deviation_reason: values.deviation_reason,
});

/** What the numbers of the sample recommend. Null before QC typed a Total Reject, and without a plan. */
export const shownRecommendation = (values: DecisionFormValues, context: DecisionContext): QCDecisionRecommendationDTO | null =>
  context.stage === "FIRST" && checkedGood(values, context) === null ? null : entryRecommendation(context.lot, readQuantity(values.total_reject_qty));

/** The reason of a choice against the sampling plan shows only when a rule asks for it (final-decision BR12). */
export const asksDeviationReason = (values: DecisionFormValues, context: DecisionContext): boolean =>
  needsDeviationReason(decisionEntry(values, context), context.lot);

/** One quality check of one lot. The photos have an id each, so the key layer sees another photo as another payload (FS10). */
export type CheckCommand = {
  kind: "CHECK";
  lot_code: string;
  expected_version: number;
  decision_items: [QCDecisionItemInputDTO];
  photos: QCFileSelection[];
};
/** One "Keputusan Akhir". */
export type FinalCommand = { kind: "FINAL"; lot_code: string; body: Omit<RequestQCIncomingFinalDecisionDTO, "idempotency_key"> };
/** The page has one attempt for both, so it never sends two decisions at once. */
export type DecisionCommand = CheckCommand | FinalCommand;
export type DecisionVersions = { lot_slug: string; lot_code: string; expected_lot_version: number; expected_version: number };

const isNewPhoto = (photo: DefectPhoto): photo is QCFileSelection => "file" in photo;

export function toDecisionCommand(values: DecisionFormValues, context: DecisionContext, versions: DecisionVersions, plan: DecisionPlanChoice): CheckCommand {
  const photos: QCFileSelection[] = [];
  const defects = sentLines(values, context).map((line): QCDecisionDefectInputDTO => ({
    defect_qty: readQuantity(line.defect_qty),
    reason: line.reason.trim(),
    photos: line.photos.map((photo) => isNewPhoto(photo) ? { file_position: photos.push(photo) } : { photo_slug: photo.slug }),
  }));
  const item: QCDecisionItemInputDTO = {
    lot_slug: versions.lot_slug, expected_lot_version: versions.expected_lot_version, result: decisionEntry(values, context).result,
  };
  if (!rejectsLot(values, context) && values.total_reject_qty.trim()) item.total_reject_qty = readQuantity(values.total_reject_qty);
  if (defects.length > 0) item.defects = defects;
  if (context.stage === "FIRST") {
    // BR44: a later check keeps the plan of the first one, so it names no plan and no version.
    item.sampling_plan_key = plan.sampling_plan_key;
    if (plan.sampling_standard_slug) {
      item.sampling_standard_slug = plan.sampling_standard_slug;
      const reason = optionalText(plan.sampling_reason);
      if (reason) item.sampling_reason = reason;
    }
  }
  const deviation = optionalText(values.deviation_reason);
  if (deviation && asksDeviationReason(values, context)) item.deviation_reason = deviation;
  const notes = optionalText(values.notes);
  if (notes) item.notes = notes;
  return { kind: "CHECK", lot_code: versions.lot_code, expected_version: versions.expected_version, decision_items: [item], photos };
}

/** Maps a path of the request, or of the decision item, to the field that the user sees. */
export function decisionPathMapper(values: DecisionFormValues, context: DecisionContext) {
  const lines = sentLines(values, context);
  return (wirePath: string): FieldPath<DecisionFormValues> | null => {
    const file = /^photos\.(\d+)$/.exec(wirePath);
    if (file) {
      let position = Number(file[1]);
      for (const [index, line] of lines.entries()) {
        const own = line.photos.filter(isNewPhoto).length;
        if (position < own) return `defects.${index}.photos`;
        position -= own;
      }
      return null;
    }
    const path = wirePath.replace(/^decision_items\.0\.?/, "");
    const defect = /^defects\.(\d+)(?:\.(\w+))?/.exec(path);
    if (defect) {
      const index = Number(defect[1]);
      if (index >= lines.length) return null;
      return defect[2] === "reason" || defect[2] === "photos" ? `defects.${index}.${defect[2]}` : `defects.${index}.defect_qty`;
    }
    switch (path) {
      // The message of all lines together shows at the number that they must add up to.
      case "defects": case "total_reject_qty": return "total_reject_qty";
      case "sampling_reason": case "sampling_standard_slug": return "standard_reason";
      case "result": case "deviation_reason": case "notes": return path;
      default: return null;
    }
  };
}
