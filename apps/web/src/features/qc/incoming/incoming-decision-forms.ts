import type { FieldPath } from "react-hook-form";
import {
  activeDecisions, canRejectLot, decisionsBeforeRecheck, destructiveTestAtRe, entryRecommendation, findRecheckIssues, findSampleDecision, hasOpenHold,
  needsDeviationReason, offersFullSort, quantityToCheck, recheckIssues, specialTestsAtRe, startDecisionQuantities,
  type DecisionLot, type LotDecision, type QualityCheckEntry, type SpecialTestCheck,
} from "@erp/shared/qc/incoming/decision-calculation";
import { lotSteps, openFullInspection, rechecksLeft, type LotSteps } from "@erp/shared/qc/incoming/final-decision-calculation";
import { openedBoxes } from "@erp/shared/qc/incoming/count-calculation";
import {
  defectSumMessage, QC_DECISION_MAX_PAYLOAD_BYTES, qcDecisionHasIssue, type QCDecisionDefectInputDTO, type QCDecisionItemInputDTO, type QCSpecialTestFieldsDTO,
  type RequestQCIncomingDecisionDTO, type RequestQCIncomingFinalDecisionDTO,
} from "@erp/shared/qc/incoming/incoming-decision.schema";
import type { QCSamplingPlanDTO, QCSpecialTestBlockerDTO, ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import type { QCDecisionRecommendationDTO, QCQualityCheckResultDTO } from "@erp/shared/enums";
import { formatQuantity } from "@/lib/utils";
import { optionalText, round2 } from "../qc-form";
import type { QCFileSelection } from "../qc-file-selection";
import type { SpecialTestPlan } from "./incoming-decision-plans";
import { lotEntryOrigin, lotEntryStep, type LotEntryOrigin, type LotHoldState } from "./lot-entry-origin";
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
export type DefectLine = {
  defect_qty: string;
  reason: string;
  photos: DefectPhoto[];
  /** The form started with this line of another check, so QC checks it again (full-inspection BR20). It stays in the form. */
  copied?: true | undefined;
};
/**
 * A special test card as the user types it (special-test BR2–BR4). The names are those of the shared item (FF03); the numbers
 * stay text. The plan key is no entry: it comes from the plan that the card shows.
 */
export type SpecialTestLine = {
  name: string;
  /** "Uji merusak sampel" (BR11). */
  destructive: boolean;
  /** The chosen version; "" is the Default Uji Khusus (BR7). */
  sampling_standard_slug: string;
  sampling_reason: string;
  total_issue_qty: string;
  defects: DefectLine[];
};
export type DecisionFormValues = {
  total_reject_qty: string;
  defects: DefectLine[];
  /** What QC does with the lot (final-decision BR12, BR13). Empty until QC chooses. */
  result: "" | QCQualityCheckResultDTO;
  /** "Sortir 100%" (full-inspection BR1): it counts only with the result HOLD, so a plain Hold sets it to false. */
  full_inspection: boolean;
  /** "Jumlah diperiksa" of the sort result (full-inspection BR6). QC types it, so it starts empty. */
  checked_qty: string;
  /** "Alasan cek lagi": why a new sample replaces the open HOLD (full-inspection BR16). */
  recheck_reason: string;
  /** "Putuskan tanpa hasil": Kepala QC decides an ordered HOLD without its sort result (full-inspection BR10). */
  without_result: boolean;
  deviation_reason: string;
  notes: string;
  /** The chosen sampling version; "" is the default. It belongs to the shown lot (D6). */
  standard: string;
  standard_reason: string;
  /** QC started "Cek lagi" of a held lot, so the form is a new first check (final-decision BR34). */
  recheck: boolean;
  /** The lot, the stage, and the HOLD of these entries. Absent in an older draft. */
  origin?: LotEntryOrigin | undefined;
  /** The checks that the lot had when these entries started. Absent in an older draft. */
  base?: DecisionBase | undefined;
  /** "Ada uji khusus" (special-test BR1). */
  has_special_tests: boolean;
  special_tests: SpecialTestLine[];
};

/**
 * The entries of a quality form belong to one check (full-inspection BR20, ui.md → States): the slug of the newest check of the lot, a corrected
 * one included, and of the newest one that is not corrected. The origin next to it names the action.
 */
export type DecisionBase = { newest: string | null; kept: string | null };

export const blankDefectLine = (): DefectLine => ({ defect_qty: "", reason: "", photos: [] });
export const blankSpecialTest = (): SpecialTestLine => ({
  name: "", destructive: false, sampling_standard_slug: "", sampling_reason: "", total_issue_qty: "", defects: [],
});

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
  /**
   * special-test: `offered` is a first check of a lot with a plan (BR8, BR16). `plans` is the plan that each card shows, by card.
   * `blockers` say why the lot refuses "Uji merusak sampel" now (BR12). `required`: the item of the lot is "Wajib uji khusus"; it
   * locks the tick only where `offered` (special-test-required BR5, BR7).
   */
  special: { offered: boolean; plans: readonly SpecialTestPlan[]; blockers: readonly QCSpecialTestBlockerDTO[]; required: boolean };
  /** The new sample of this check replaces an open HOLD ("Cek lagi"), so it needs its reason (full-inspection BR16). */
  replaces_hold: boolean;
  /**
   * "Sortir 100%". `offered`: a first check can choose it, or an open HOLD can move to it (full-inspection BR4). `order`: the order
   * of the open HOLD that waits for its result (BR5).
   */
  full_sort: { offered: boolean; order: LotDecisionResponse["full_inspection"] | null };
};

/** What the shared rules read of a check. */
const toLotDecision = (decision: LotDecisionResponse): LotDecision & { response: LotDecisionResponse } => ({
  response: decision,
  result: decision.result,
  good_qty: decision.good_qty,
  reject_qty: decision.reject_qty,
  sample_defect_qty: decision.sample_defect_qty,
  uses_earlier_sample: Boolean(decision.sample_decision_slug),
  recommendation: decision.recommendation,
  defects: decision.defects,
  // special-test BR13: the destructive tests of the sample decision do not count to REJECT.
  special_tests: decision.special_tests?.map(({ position, destructive }) => ({ position, destructive })),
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
/**
 * The decisions that "Cek lagi" starts from, without the open HOLD. Null when the lot refuses it: no HOLD, a HOLD of the rest of an
 * older lot, which has no sample of its own, or a HOLD that waits for its sort result (full-inspection BR10).
 */
const beforeRecheck = (lot: IncomingLot): LotDecisionResponse[] | null =>
  openFullInspection(lot.decisions) === null ? decisionsBeforeRecheck(activeDecisions(lot.decisions)) : null;
export const canRecheck = ({ lot }: DecisionLotRow): boolean => beforeRecheck(lot) !== null;

/** The number of units of a plan, or null for a lot without a plan. */
const sampleSizeOf = (plan: LotDecisionResponse["sampling_plan"] | QCSamplingPlanDTO | undefined): number | null =>
  (plan && "sample_size" in plan ? plan.sample_size : null);

/** The issues of the "Cek ulang" that still count (full-inspection BR19). The rule reads the whole history, corrected checks included. */
const recheckIssuesOf = ({ decisions }: IncomingLot) =>
  recheckIssues(decisions.map((decision) => ({ ...toLotDecision(decision), reversed: decision.reversed, deviation_reason: decision.deviation_reason })));

/**
 * `recheck`: the new check of a held lot, which starts without its HOLD (final-decision BR34). `specialPlans`: the plan of each
 * special test card, by card (special-test BR5).
 */
export function decisionContext(
  lot: IncomingLot, uom: string | null, live: QCSamplingPlanDTO | undefined, recheck = false, specialPlans: readonly SpecialTestPlan[] = [],
): DecisionContext {
  const before = recheck ? beforeRecheck(lot) : null;
  const decisions = (before ?? activeDecisions(lot.decisions)).map(toLotDecision);
  const first = findSampleDecision(decisions)?.response;
  const hold = hasOpenHold(decisions) ? decisions.at(-1)?.response : undefined;
  // The follow-up of a HOLD keeps the plan of its sample; the live plan belongs to "Cek lagi".
  const plan = hold ? hold.sampling_plan ?? first?.sampling_plan ?? undefined : live;
  const packed = (lot.packing_lines ?? []).reduce((sum, line) => sum + line.box_count, 0);
  const count = lot.counts.filter((entry) => !entry.reversed && entry.outcome === "RELEASED").at(-1);
  const stage: DecisionStage = hold ? "HOLD" : first ? "LATER" : "FIRST";
  // full-inspection BR19: "Cek lagi" checks replaced goods, so no earlier issue counts.
  const issues = before ? { carried_issue_qty: 0, waiting_issue_qty: 0 } : recheckIssuesOf(lot);
  const samplePlan = plan && "sample_size" in plan ? { sample_size: plan.sample_size, ac: plan.ac } : null;
  const order = hold ? openFullInspection(lot.decisions) : null;
  // full-inspection BR4: a HOLD moves only with its own sample. A later check reuses the first sample, so it offers no sort.
  const ownSample = stage === "FIRST" ? samplePlan?.sample_size ?? null : hold && hold.sample_defect_qty !== null ? sampleSizeOf(hold.sampling_plan) : null;
  return {
    stage,
    lot: {
      lot_qty: lot.accepted_qty,
      undecided_qty: lot.hold_qty,
      // special-test BR22: the reject and status rules leave the destroyed units out.
      special_sample_qty: lot.special_sample_qty,
      ...issues,
      decisions,
      plan: samplePlan,
    },
    first,
    hold,
    uom,
    check_number: lot.decisions.filter((decision) => !decision.reversed).length + 1,
    rechecks_left: rechecksLeft(lot.decisions),
    counted: lot.counted_at !== null,
    opened_boxes: lot.counted_at === null && packed > 0 ? openedBoxes(packed, 0) : count?.opened_box_count ?? null,
    special: {
      offered: stage === "FIRST" && samplePlan !== null, plans: specialPlans, blockers: lot.special_test_blockers ?? [],
      required: lot.special_test_required === true,
    },
    replaces_hold: before !== null,
    full_sort: { offered: order === null && offersFullSort(ownSample, quantityToCheck({ undecided_qty: lot.hold_qty, ...issues })), order },
  };
}

/**
 * The check whose baris issue start the new first check: for `recheck` the HOLD (final-decision BR32), or the corrected check (lot-inspection
 * ui.md → Start values). A Cek ulang, corrected or not, gives none (full-inspection BR19), and neither does a check before it. A lot with an active sample has none: its next rejects come on top of that sample.
 */
export function startingCheck(lot: IncomingLot, recheck = false): LotDecisionResponse | undefined {
  const active = activeDecisions(lot.decisions);
  const replaced = recheck && beforeRecheck(lot) ? active.at(-1) : undefined;
  if (active.some((decision) => decision !== replaced && decision.sample_defect_qty !== null)) return undefined;
  const lastRecheck = lot.decisions.map((decision) => decision.result).lastIndexOf("RECHECK");
  return lot.decisions.filter((decision, index) => (decision === replaced || (decision.reversed && index > lastRecheck))
    && decision.sample_defect_qty !== null && decision.defects.length > 0).at(-1);
}

/** `withoutResult`: "Putuskan tanpa hasil" of a HOLD that waits for its sort result (full-inspection BR10). */
export function startDecisionValues(lot: IncomingLot, recheck = false, withoutResult = false): DecisionFormValues {
  const before = startingCheck(lot, recheck);
  // The sort result starts without a number, so QC types what the sort found.
  const held = !recheck && openDecisionHold(lot) !== undefined && (withoutResult || openFullInspection(lot.decisions) === null);
  // special-test BR16: a new sample has its own special tests, so only the visual lines are copied.
  const defects = (before?.defects ?? []).filter((defect) => defect.source === "SAMPLE" && (defect.special_test_position ?? null) === null);
  // special-test-required BR5: a check that offers the special test for a flagged item starts with the tick on and its first card.
  const { special } = decisionContext(lot, null, lot.sampling_plan, recheck);
  const locked = special.offered && special.required;
  return {
    total_reject_qty: defects.length > 0 ? formatQuantity(round2(defects.reduce((sum, defect) => sum + defect.defect_qty, 0))) : held ? "0" : "",
    defects: defects.map((defect) => ({
      defect_qty: formatQuantity(defect.defect_qty),
      reason: defect.reason,
      // Only the photos of a corrected check can be used again (AB11). Those of a HOLD stay with that check.
      photos: before?.reversed ? defect.photos.map(({ slug, original_name }) => ({ slug, original_name })) : [],
      copied: true,
    })),
    result: "", full_inspection: false, checked_qty: "", recheck_reason: "", without_result: withoutResult, deviation_reason: "", notes: "", standard: "", standard_reason: "", recheck,
    has_special_tests: locked, special_tests: locked ? [blankSpecialTest()] : [],
  };
}

/** The start of a form whose entries belonged to another check: it has no line, quantity, or photo of a corrected check (full-inspection BR20). */
export const withoutCopiedLines = (start: DecisionFormValues): DecisionFormValues =>
  (start.defects.length > 0 ? { ...start, total_reject_qty: "", defects: [] } : start);

/** A quantity of the form: 0 for a text that is empty, unreadable, or too large for the rules. The check of the form reports those. */
export function readQuantity(text: string): number {
  const value = parseQCNumber(text, 2) ?? 0;
  return isExactQuantity(value) ? value : 0;
}
const isReadable = (text: string): boolean => {
  const value = parseQCNumber(text, 2);
  return text.trim() === "" || (value !== null && isExactQuantity(value));
};

/** The entries are the result of "Sortir 100%" (full-inspection BR6): the open HOLD has an order, and Kepala QC did not choose to decide without a result. */
export const savesSortResult = (values: DecisionFormValues, { full_sort }: DecisionContext): boolean => full_sort.order !== null && !values.without_result;

/** The open HOLD of the lot, also while "Cek lagi" replaces it. */
export const openDecisionHold = (lot: IncomingLot): LotDecisionResponse | undefined => {
  const active = activeDecisions(lot.decisions);
  return hasOpenHold(active.map(toLotDecision)) ? active.at(-1) : undefined;
};
const holdStateOf = (lot: IncomingLot): LotHoldState => ({ lot: lot.slug, hold: openDecisionHold(lot)?.slug ?? null, ordered: openFullInspection(lot.decisions) !== null });

/** The origin of entries that start on this lot now. */
export const decisionOriginOf = (values: DecisionFormValues, lot: IncomingLot): LotEntryOrigin => lotEntryOrigin(values, holdStateOf(lot));

/** The base of entries that start on this lot now. */
export const decisionBaseOf = ({ decisions }: IncomingLot): DecisionBase =>
  ({ newest: decisions.at(-1)?.slug ?? null, kept: decisions.filter((decision) => !decision.reversed).at(-1)?.slug ?? null });
/** An older draft names no base, so it only fits a lot without any check. */
const isBasedOn = ({ base }: DecisionFormValues, { newest, kept }: DecisionBase): boolean =>
  (base ? base.newest === newest && base.kept === kept : newest === null);

/** A sort result or a rejection of a held lot is no first check, also in a draft that names no origin. */
const fitsFirstCheck = (values: DecisionFormValues): boolean => values.checked_qty.trim() === "" && values.result !== "REJECT_LOT";

/**
 * The entries of an open dialog or of an earlier visit on the lot as it is now, or null when none of them fits: the lot has another check
 * (full-inspection BR20), or another stage (lot-entry-origin.ts).
 * A sort checks other goods than the sample (full-inspection BR6, BR7), so nothing fits another stage. A draft that names no origin can be
 * the Release of a follow-up, whose Total Issue of 0 nobody counted: QC enters the result, and that 0, again.
 */
export function decisionEntriesFor(values: DecisionFormValues, lot: IncomingLot): DecisionFormValues | null {
  const base = decisionBaseOf(lot);
  if (!isBasedOn(values, base)) return null;
  const move = lotEntryStep(values, holdStateOf(lot));
  if (move === null || move.from.stage !== move.to.stage || (!values.origin && !fitsFirstCheck(values))) return null;
  const { to } = move;
  const entries = { ...values, recheck: to.stage === "CHECK" && to.hold !== null, origin: to, base };
  if (values.origin) return entries;
  const uncounted = values.defects.length === 0 && parseQCNumber(values.total_reject_qty, 2) === 0;
  return { ...entries, result: "", full_inspection: false, ...(uncounted && { total_reject_qty: "" }) };
}

const SORT_WAITS_FOR_COUNT = "Selesaikan Cek Kuantitas dulu, lalu isi hasil sortir.";
const SORT_NOTHING_LEFT = "Tidak ada sisa untuk disortir. Kepala QC memutuskan tanpa hasil.";
/** Why an ordered lot takes no sort result now, or null (full-inspection ui.md → Hasil Sortir 100% dialog). The rest to sort is `checkedQuantity`. */
export function sortResultBlocker(context: DecisionContext): string | null {
  if (!context.counted) return SORT_WAITS_FOR_COUNT;
  return checkedQuantity(context) > 0 ? null : SORT_NOTHING_LEFT;
}

/**
 * "Tolak seluruh lot" has no Total Reject and no lines (final-decision BR13). It moves the stock, so it waits for the count
 * (BR28). A draft can hold it for a lot that no longer offers it, for example after a count correction cleared the count.
 */
export const rejectsLot = (values: DecisionFormValues, context: DecisionContext): boolean =>
  context.stage === "HOLD" && !savesSortResult(values, context) && values.result === "REJECT_LOT" && context.counted && canRejectLot(context.lot);

/** QC chose "Sortir 100%". A draft can hold it for a lot that no longer offers it: then QC chooses again (full-inspection BR4). */
const picksFullSort = (values: DecisionFormValues): boolean => values.result === "HOLD" && values.full_inspection;

/** The result that the save sends, or undefined while QC still has to choose. Without a reject it is a Release (BR12). */
export function entryResult(values: DecisionFormValues, context: DecisionContext): QCQualityCheckResultDTO | undefined {
  if (savesSortResult(values, context)) return "RELEASED";
  if (context.stage === "HOLD") return values.result === "RELEASED" || rejectsLot(values, context) ? values.result || undefined : undefined;
  if (values.total_reject_qty.trim() === "" || !isReadable(values.total_reject_qty)) return undefined;
  if (!hasDecisionIssue(values, context)) return "RELEASED";
  if (picksFullSort(values) && !context.full_sort.offered) return undefined;
  return values.result === "" || values.result === "REJECT_LOT" ? undefined : values.result;
}
/** The save sends "Sortir 100%". */
const sendsFullSort = (values: DecisionFormValues, context: DecisionContext): boolean => entryResult(values, context) === "HOLD" && picksFullSort(values);

/** The lines show and count only with a Total Reject above 0 (final-decision BR10). */
export const showsDefects = (values: DecisionFormValues, context: DecisionContext): boolean =>
  !rejectsLot(values, context) && readQuantity(values.total_reject_qty) > 0;
const sentLines = (values: DecisionFormValues, context: DecisionContext): readonly DefectLine[] => (showsDefects(values, context) ? values.defects : []);

/** special-test-required BR5: the tick of a flagged item is on and locked, whatever a stored draft holds. */
export const specialTestsLocked = (context: DecisionContext): boolean => context.special.offered && context.special.required;

/** special-test BR1, BR8, BR16: the cards count only with the tick, on a first check of a lot with a plan. */
export const sendsSpecialTests = (values: DecisionFormValues, context: DecisionContext): boolean =>
  context.special.offered && (values.has_special_tests || context.special.required);
export const sentSpecialTests = (values: DecisionFormValues, context: DecisionContext): readonly SpecialTestLine[] =>
  (sendsSpecialTests(values, context) ? values.special_tests : []);
/** The lines of a card show and count only with a Total Issue above 0, as the visual lines (BR4). */
export const sentSpecialLines = (test: SpecialTestLine): readonly DefectLine[] => (readQuantity(test.total_issue_qty) > 0 ? test.defects : []);

/** special-test BR24: the visual test or any special test has an issue, so the outcome choice opens. */
export const hasDecisionIssue = (values: DecisionFormValues, context: DecisionContext): boolean => !rejectsLot(values, context) && qcDecisionHasIssue({
  total_reject_qty: readQuantity(values.total_reject_qty),
  special_tests: sentSpecialTests(values, context).map((test) => ({ total_issue_qty: readQuantity(test.total_issue_qty) })),
});

type SpecialCard = { position: number; test: SpecialTestLine; check: SpecialTestCheck };
/** The cards with a plan as the shared rules read them (BR9, BR21). `position` is the card number 1–3. */
function specialCards(values: DecisionFormValues, context: DecisionContext): SpecialCard[] {
  return sentSpecialTests(values, context).flatMap((test, index) => {
    const plan = context.special.plans[index]?.plan;
    return plan ? [{ position: index + 1, test, check: {
      total_issue_qty: readQuantity(test.total_issue_qty), plan: { sample_size: plan.sample_size, ac: plan.ac }, destructive: test.destructive,
    } }] : [];
  });
}
export const specialTestChecks = (values: DecisionFormValues, context: DecisionContext): SpecialTestCheck[] =>
  specialCards(values, context).map(({ check }) => check);

export type SpecialTestOnHold = { position: number; name: string; defect_qty: number; ac: number };
/**
 * AC19: the cards at or above their Re, which the recommendation HOLD names ("<nama uji>: <Jumlah cacat> cacat, batas <Ac>"). A later
 * check reuses the first sample and its recommendation (BR16), so it names the stored tests of that sample with their stored plans.
 */
export function specialTestsOnHold(values: DecisionFormValues, context: DecisionContext): SpecialTestOnHold[] {
  if (context.stage === "LATER") return storedSpecialTestsOnHold(context.first);
  const cards = specialCards(values, context);
  const atRe = new Set(specialTestsAtRe(cards.map(({ check }) => check)));
  return cards.filter((_, index) => atRe.has(index + 1))
    .map(({ position, test, check }) => ({ position, name: test.name.trim(), defect_qty: check.total_issue_qty, ac: check.plan.ac }));
}

/** The stored special tests of a check as the shared rules read them, on their stored plans (BR20). */
const storedChecks = (tests: LotDecisionResponse["special_tests"] = []): SpecialTestCheck[] => tests.map((test) => ({
  total_issue_qty: test.defect_qty, plan: { sample_size: test.sampling_plan.sample_size, ac: test.sampling_plan.ac }, destructive: test.destructive,
}));

/** The stored special tests of the first sample at or above their Re, by the shared rule (BR9). */
function storedSpecialTestsOnHold(first: LotDecisionResponse | undefined): SpecialTestOnHold[] {
  const tests = first?.special_tests ?? [];
  const atRe = new Set(specialTestsAtRe(storedChecks(tests)));
  return tests.filter((_, index) => atRe.has(index + 1))
    .map((test) => ({ position: test.position, name: test.name, defect_qty: test.defect_qty, ac: test.sampling_plan.ac }));
}

/** The recommendation reads special tests: the sent cards, or on a later check the stored tests of the first sample (BR9, BR16). */
export const recommendsSpecialTests = (values: DecisionFormValues, context: DecisionContext): boolean =>
  (context.stage === "LATER" ? context.first?.special_tests ?? [] : sentSpecialTests(values, context)).length > 0;

const DESTRUCTIVE_REFUSALS: Record<QCSpecialTestBlockerDTO, string> = {
  NOT_COUNTED: "Selesaikan Cek Kuantitas dulu",
  DESTINATION: "Uji merusak tidak bisa dipakai: stok lot sudah di gudang tujuan",
};
const FULL_INSPECTION_REFUSAL = "Uji merusak tidak bisa dipakai pada pemeriksaan penuh";

/**
 * BR12: why the card `index` cannot tick "Uji merusak sampel", or null. The lot gives its blockers in the order of the server; the
 * plan of the card gives the full inspection. The server checks them again under the lot lock.
 */
export function destructiveRefusal(context: DecisionContext, index: number): string | null {
  const blocker = context.special.blockers[0];
  if (blocker) return DESTRUCTIVE_REFUSALS[blocker];
  return context.special.plans[index]?.plan?.full_inspection ? FULL_INSPECTION_REFUSAL : null;
}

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

/** The entry that the shared rules read for `result`: the same values as the request. */
const entryFor = (values: DecisionFormValues, context: DecisionContext, result: QCQualityCheckResultDTO): QualityCheckEntry => ({
  result,
  total_reject_qty: rejectsLot(values, context) ? 0 : readQuantity(values.total_reject_qty),
  defects: sentLines(values, context).map((line) => ({ defect_qty: readQuantity(line.defect_qty) })),
  deviation_reason: values.deviation_reason,
  special_tests: specialTestChecks(values, context),
  ...(sendsFullSort(values, context) && { full_inspection: true }),
  ...(savesSortResult(values, context) && { checked_qty: readQuantity(values.checked_qty) }),
});

/**
 * The result that the number rules and the contract read before QC chooses. `findQualityCheckIssues` has no rule of its own for a
 * Cek ulang, so it only checks the numbers. The rules of a real Cek ulang (`findRecheckIssues`) never read it, and no save sends it.
 */
const UNCHOSEN_RESULT = "RECHECK";
export const decisionEntry = (values: DecisionFormValues, context: DecisionContext): QualityCheckEntry =>
  entryFor(values, context, entryResult(values, context) ?? UNCHOSEN_RESULT);

/** full-inspection BR15: why "Cek ulang" is off for these numbers, also before QC chooses it. Null below Re of every test. */
export const recheckRefusal = (values: DecisionFormValues, context: DecisionContext): string | null =>
  findRecheckIssues(entryFor(values, context, "RECHECK"), context.lot).find(({ path }) => path[0] === "result")?.message ?? null;

/** full-inspection BR14: "Sortir 100%" is chosen while a destructive test is at its Re, so the form shows the warning. */
export const sortMissesDestructiveTest = (values: DecisionFormValues, context: DecisionContext): boolean =>
  sendsFullSort(values, context) && destructiveTestAtRe(specialTestChecks(values, context));
/** full-inspection BR14: the move of this HOLD to a sort shows the same warning and needs a reason. */
export const sortMoveNeedsReason = (hold: LotDecisionResponse): boolean => destructiveTestAtRe(storedChecks(hold.special_tests));

/** What the numbers of the sample recommend. Null before QC typed a Total Reject, and without a plan. */
export const shownRecommendation = (values: DecisionFormValues, context: DecisionContext): QCDecisionRecommendationDTO | null =>
  context.stage === "FIRST" && checkedGood(values, context) === null
    ? null
    : entryRecommendation(context.lot, readQuantity(values.total_reject_qty), specialTestChecks(values, context));

/**
 * The reason of the choice shows only when a rule asks for it: a choice against the sampling plan (final-decision BR12), and every
 * Cek ulang (full-inspection BR15). Before QC chooses, nothing asks for it.
 */
export function asksDeviationReason(values: DecisionFormValues, context: DecisionContext): boolean {
  const result = entryResult(values, context);
  return result !== undefined && (result === "RECHECK" || needsDeviationReason(entryFor(values, context, result), context.lot));
}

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

/** The idempotency key is a UUID: 36 ASCII characters, so any one gives the size of the sent text. */
const KEY_OF_SIZE = "00000000-0000-4000-8000-000000000000";
export const DECISION_PAYLOAD_TOO_LARGE =
  `Isian terlalu panjang untuk satu simpan (maksimal ${QC_DECISION_MAX_PAYLOAD_BYTES / 1024} KiB). Pendekkan keterangan atau alasan, lalu simpan lagi.`;
/**
 * The API refuses a part `payload` above QC_DECISION_MAX_PAYLOAD_BYTES in UTF-8 with 422 (special-test BR4, API4). The text is the
 * request of incoming-decision.service.ts: the check, its version, and the key. The form checks it before the send and keeps the entries.
 */
export function decisionPayloadTooLarge({ expected_version, decision_items }: Pick<CheckCommand, "expected_version" | "decision_items">): boolean {
  const body: RequestQCIncomingDecisionDTO = { expected_version, decision_items, idempotency_key: KEY_OF_SIZE };
  return new TextEncoder().encode(JSON.stringify(body)).length > QC_DECISION_MAX_PAYLOAD_BYTES;
}
export type DecisionVersions = { lot_slug: string; lot_code: string; expected_lot_version: number; expected_version: number };

const isNewPhoto = (photo: DefectPhoto): photo is QCFileSelection => "file" in photo;

type PhotoInput = QCDecisionDefectInputDTO["photos"] extends (infer Photo)[] | undefined ? Photo : never;

/** One card of the request. It never names a quantity of the destroyed units: the server posts n unit of the plan (AB1). */
function toSpecialTest(test: SpecialTestLine, shown: SpecialTestPlan | undefined, photoOf: (photo: DefectPhoto) => PhotoInput): QCSpecialTestFieldsDTO {
  const body: QCSpecialTestFieldsDTO = {
    name: test.name.trim(), destructive: test.destructive, sampling_plan_key: shown?.plan?.plan_key ?? "", total_issue_qty: readQuantity(test.total_issue_qty),
  };
  if (test.sampling_standard_slug) {
    body.sampling_standard_slug = test.sampling_standard_slug;
    const reason = optionalText(test.sampling_reason);
    if (reason) body.sampling_reason = reason;
  }
  const lines = sentSpecialLines(test);
  if (lines.length > 0) {
    body.defects = lines.map((line) => ({ defect_qty: readQuantity(line.defect_qty), reason: line.reason.trim(), photos: line.photos.map(photoOf) }));
  }
  return body;
}

export function toDecisionCommand(values: DecisionFormValues, context: DecisionContext, versions: DecisionVersions, plan: DecisionPlanChoice): CheckCommand {
  const photos: QCFileSelection[] = [];
  // The files of the request in their order: the visual lines, then the lines of each card (special-test BR10).
  const photoOf = (photo: DefectPhoto): PhotoInput => (isNewPhoto(photo) ? { file_position: photos.push(photo) } : { photo_slug: photo.slug });
  const defects = sentLines(values, context).map((line): QCDecisionDefectInputDTO => ({
    defect_qty: readQuantity(line.defect_qty),
    reason: line.reason.trim(),
    photos: line.photos.map(photoOf),
  }));
  const item: QCDecisionItemInputDTO = {
    lot_slug: versions.lot_slug, expected_lot_version: versions.expected_lot_version, result: decisionEntry(values, context).result,
  };
  if (!rejectsLot(values, context) && values.total_reject_qty.trim()) item.total_reject_qty = readQuantity(values.total_reject_qty);
  if (defects.length > 0) item.defects = defects;
  if (sendsFullSort(values, context)) item.full_inspection = true;
  if (savesSortResult(values, context)) {
    // The contract takes a quantity above 0. The form refuses an empty number and a 0 at the field.
    const checked = readQuantity(values.checked_qty);
    if (checked > 0) item.checked_qty = checked;
  }
  const recheckReason = optionalText(values.recheck_reason);
  if (recheckReason && context.replaces_hold) item.recheck_reason = recheckReason;
  if (sendsSpecialTests(values, context)) {
    item.special_tests = values.special_tests.map((test, index) => toSpecialTest(test, context.special.plans[index], photoOf));
  }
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
/** A path under `special_tests` of the request: the field of its card (ui.md → Forms). */
function specialTestField(path: string, tests: readonly SpecialTestLine[], code: string | undefined): FieldPath<DecisionFormValues> | null {
  const [, card, field, line, lineField] = /^special_tests(?:\.(\d+)(?:\.(\w+)(?:\.(\d+)(?:\.(\w+))?)?)?)?/.exec(path) ?? [];
  // BR21 and BR8 refuse the whole set of cards: the notice above "Simpan".
  if (card === undefined) return "special_tests";
  const index = Number(card);
  const test = tests[index];
  if (!test) return null;
  switch (field) {
    // QC_SPECIAL_DEFAULT_MISSING names the card, and a plan key is the plan of the chosen version (BR5, BR7).
    case undefined: case "sampling_standard_slug": case "sampling_plan_key": return `special_tests.${index}.sampling_standard_slug`;
    case "name": case "destructive": case "sampling_reason": case "total_issue_qty": return `special_tests.${index}.${field}`;
    case "defects": {
      // The photo limit of the test shows in its photo part (ui.md → Forms). The message of all lines together shows at the number
      // that they must add up to, as for the visual test.
      if (line === undefined) return code === "QC_DEFECT_PHOTO_LIMIT" ? `special_tests.${index}.defects` : `special_tests.${index}.total_issue_qty`;
      const position = Number(line);
      if (position >= sentSpecialLines(test).length) return null;
      return lineField === "reason" || lineField === "photos"
        ? `special_tests.${index}.defects.${position}.${lineField}`
        : `special_tests.${index}.defects.${position}.defect_qty`;
    }
    default: return null;
  }
}

/** `code`: the domain code of the refusal, which tells a photo error from a sum error at the same path. */
export function decisionPathMapper(values: DecisionFormValues, context: DecisionContext, code?: string) {
  const tests = sentSpecialTests(values, context);
  const fileLines: (readonly [FieldPath<DecisionFormValues>, DefectLine])[] = [
    ...sentLines(values, context).map((line, index) => [`defects.${index}.photos`, line] as const),
    ...tests.flatMap((test, card) => sentSpecialLines(test).map((line, index) => [`special_tests.${card}.defects.${index}.photos`, line] as const)),
  ];
  const lines = sentLines(values, context);
  const sorted = savesSortResult(values, context);
  return (wirePath: string): FieldPath<DecisionFormValues> | null => {
    const file = /^photos\.(\d+)$/.exec(wirePath);
    if (file) {
      let position = Number(file[1]);
      for (const [field, line] of fileLines) {
        const own = line.photos.filter(isNewPhoto).length;
        if (position < own) return field;
        position -= own;
      }
      return null;
    }
    const path = wirePath.replace(/^decision_items\.0\.?/, "");
    if (path.startsWith("special_tests")) return specialTestField(path, tests, code);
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
      // The sort result has no "Kelanjutan lot" and no reason, so their errors are form messages.
      case "result": case "full_inspection": return sorted ? null : "result";
      case "deviation_reason": return sorted ? null : path;
      case "checked_qty": return sorted ? path : null;
      case "recheck_reason": return context.replaces_hold ? path : null;
      case "notes": return path;
      default: return null;
    }
  };
}
