import { z } from "zod";
import { findQualityCheckIssues, findRecheckIssues, QC_SPECIAL_SAMPLE_ABOVE_LOT_MESSAGE, samplesAboveUndecided } from "@erp/shared/qc/incoming/decision-calculation";
import {
  QC_DECISION_MAX_DEFECTS, QC_DECISION_MAX_PHOTOS_PER_DEFECT, QC_DECISION_PHOTO_LIMIT, QCDecisionItemInputSchema, qcDecisionPhotoRuleIssues,
  QCSpecialTestFieldsSchema,
} from "@erp/shared/qc/incoming/incoming-decision.schema";
import { QCQualityCheckResult, type QCQualityCheckResultDTO } from "@erp/shared/enums";
import {
  decisionEntry, decisionPathMapper, entryResult, hasDecisionIssue, readQuantity, recheckRefusal, rejectsLot, savesSortResult,
  sendsSpecialTests, sentSpecialLines, sentSpecialTests, showsDefects, sortResultBlocker, specialTestChecks, toDecisionCommand, type DecisionContext, type DecisionFormValues, type DefectPhoto,
} from "./incoming-decision-forms";
import { LotEntryOriginSchema } from "./lot-entry-origin";
import { isExactQuantity, parseQCNumber, QC_NUMBER_MESSAGE, QC_NUMBER_TOO_LARGE } from "./qc-number";

// The check of "Cek Kualitas" before the request (ui.md → Forms). The formulas are the shared ones of the API, so the form and
// the server give the same answer. The server checks every value again (FA01).

/** A new file, or a stored photo. The browser storage of the entries can hold both (final-decision BR21). */
const DefectPhotoSchema: z.ZodType<DefectPhoto, DefectPhoto> = z.union([
  z.object({ id: z.string(), file: z.instanceof(File) }),
  z.object({ slug: z.string(), original_name: z.string() }),
]);

const DefectLineSchema = z.object({
  defect_qty: z.string(),
  reason: z.string(),
  photos: z.array(DefectPhotoSchema).max(QC_DECISION_MAX_PHOTOS_PER_DEFECT, `Paling banyak ${QC_DECISION_MAX_PHOTOS_PER_DEFECT} foto per baris.`),
  copied: z.literal(true).optional(),
});

/**
 * One special test card (special-test BR2–BR4): the shared item with the text of the form (FF02). It stays strict, so no sample
 * quantity can enter (AB1). The plan key is no entry: it comes from the plan that the card shows. The card has no tick (BR25).
 */
export const SpecialTestFormSchema = QCSpecialTestFieldsSchema.omit({ sampling_plan_key: true, destructive: true }).extend({
  name: z.string(),
  sampling_standard_slug: z.string(),
  sampling_reason: z.string(),
  total_issue_qty: z.string(),
  defects: z.array(DefectLineSchema),
});

const DecisionFormFieldsSchema = z.object({
  total_reject_qty: z.string(),
  defects: z.array(DefectLineSchema),
  result: z.enum(["", ...QCQualityCheckResult]),
  full_inspection: z.boolean(),
  checked_qty: z.string(),
  recheck_reason: z.string(),
  without_result: z.boolean(),
  deviation_reason: z.string(),
  notes: z.string(),
  standard: z.string(),
  standard_reason: z.string(),
  recheck: z.boolean(),
  origin: LotEntryOriginSchema.optional(),
  base: z.object({ newest: z.string().nullable(), kept: z.string().nullable() }).optional(),
  has_special_tests: z.boolean(),
  special_tests: z.array(SpecialTestFormSchema),
});

// The entries of a visit before the special test have no card (final-decision BR21), and those before the full inspection have none of
// its fields (full-inspection ui.md → States).
const DecisionDraftSchema = DecisionFormFieldsSchema.extend({
  full_inspection: z.boolean().default(false),
  checked_qty: z.string().default(""),
  recheck_reason: z.string().default(""),
  without_result: z.boolean().default(false),
  has_special_tests: z.boolean().default(false),
  special_tests: z.array(SpecialTestFormSchema).default([]),
});

/** A card of the browser storage without the tick of the older form. Any other value stays as it is for the parse. */
const withoutTick = (card: unknown): unknown =>
  (card === null || typeof card !== "object" || Array.isArray(card) ? card : Object.fromEntries(Object.entries(card).filter(([name]) => name !== "destructive")));

/**
 * The stored entries of an earlier visit, or null when this form does not know them (FT03). A card of the older form has the tick
 * "Uji merusak sampel": the strict card would refuse the whole draft, so the tick leaves each card first (special-test BR30).
 */
export function parseDecisionDraft(value: unknown): DecisionFormValues | null {
  const entries = value !== null && typeof value === "object" && "special_tests" in value && Array.isArray(value.special_tests)
    ? { ...value, special_tests: value.special_tests.map(withoutTick) }
    : value;
  return DecisionDraftSchema.safeParse(entries).data ?? null;
}

type FormIssue = { path: string; message: string };

/** The problem of a typed number, or null. */
export function numberProblem(text: string): string | null {
  const value = parseQCNumber(text, 2);
  if (value === null) return QC_NUMBER_MESSAGE;
  return isExactQuantity(value) ? null : QC_NUMBER_TOO_LARGE;
}

/**
 * Texts that are no number. An empty number of a line has no value either; an empty visual Total Reject has its own message.
 * An empty Total Issue of a special test reads as 0 in the request, so the form refuses it here (special-test AC8).
 */
function numberIssues(values: DecisionFormValues, context: DecisionContext): FormIssue[] {
  if (rejectsLot(values, context)) return [];
  return [
    ...(values.total_reject_qty.trim() === "" ? [] : [{ path: "total_reject_qty", message: numberProblem(values.total_reject_qty) }]),
    ...(showsDefects(values, context) ? values.defects.map((line, index) => ({ path: `defects.${index}.defect_qty`, message: numberProblem(line.defect_qty) })) : []),
    ...sentSpecialTests(values, context).flatMap((test, card) => [
      { path: `special_tests.${card}.total_issue_qty`, message: test.total_issue_qty.trim() === "" ? "Total issue wajib diisi" : numberProblem(test.total_issue_qty) },
      ...sentSpecialLines(test).map((line, index) => ({ path: `special_tests.${card}.defects.${index}.defect_qty`, message: numberProblem(line.defect_qty) })),
    ]),
  ].flatMap(({ path, message }) => (message === null ? [] : [{ path, message }]));
}

/**
 * The rules of the special tests that need the plan of each card or the lot (special-test BR4, BR7, BR10, BR21). The rules of
 * the item alone (BR2, BR3, the sums) come from the shared contract below.
 */
function specialTestIssues(values: DecisionFormValues, context: DecisionContext, result: QCQualityCheckResultDTO): FormIssue[] {
  if (!sendsSpecialTests(values, context)) return sampleIssues(values, context);
  if (values.special_tests.length === 0) return [{ path: "has_special_tests", message: "Tambahkan minimal satu uji khusus" }];
  const issues: FormIssue[] = [];
  values.special_tests.forEach((test, index) => {
    const card = `special_tests.${index}`;
    const plan = context.special.plans[index]?.plan;
    if (!plan) issues.push({ path: `${card}.sampling_standard_slug`, message: "Pilih standar sampling" });
    if (plan && readQuantity(test.total_issue_qty) > plan.sample_size) {
      issues.push({ path: `${card}.total_issue_qty`, message: `Total issue melebihi ${plan.sample_size} unit yang diperiksa` });
    }
    // BR10: each test has its own 5 photos, and a Hold needs a photo on each line of every test.
    const lines = sentSpecialLines(test).map((line) => ({ photos: line.photos }));
    for (const { code, path, message } of qcDecisionPhotoRuleIssues({ result, defects: lines })) {
      issues.push(code === "QC_DEFECT_PHOTO_LIMIT"
        ? { path: `${card}.defects`, message: `Paling banyak ${QC_DECISION_PHOTO_LIMIT} foto per uji` }
        : { path: `${card}.${path.join(".")}`, message });
    }
  });
  return [...issues, ...sampleIssues(values, context)];
}

/**
 * BR21: the n unit of the visual test and of every sent special test fit the undecided quantity. The server bounds every check that
 * takes a new sample, also one without a special test; a later check that reuses the first sample takes none. The notice sits above
 * "Simpan", which stays on, so the save shows it (DS-O04).
 */
function sampleIssues(values: DecisionFormValues, context: DecisionContext): FormIssue[] {
  if (context.stage !== "FIRST" || !samplesAboveUndecided(context.lot, specialTestChecks(values, context))) return [];
  return [{ path: "special_tests", message: QC_SPECIAL_SAMPLE_ABOVE_LOT_MESSAGE }];
}

/** A sum with an unreadable number is not the sum of the lines: the totals wait for the numbers. */
const isTotalField = (field: string): boolean => field === "total_reject_qty" || field.endsWith(".total_issue_qty");

/**
 * "Jumlah diperiksa" of the sort result (full-inspection BR6): the reason why the lot takes no result now, or the problem of the text.
 * The shared rule compares the number with the rest of the lot.
 */
function checkedQuantityIssues(values: DecisionFormValues, context: DecisionContext): FormIssue[] {
  if (!savesSortResult(values, context)) return [];
  const message = sortResultBlocker(context) ?? (values.checked_qty.trim() === "" ? "Jumlah diperiksa wajib diisi" : numberProblem(values.checked_qty));
  return message === null ? [] : [{ path: "checked_qty", message }];
}

/** QC has to choose as soon as the numbers leave a choice (final-decision BR12, BR13). */
function resultIssues(values: DecisionFormValues, context: DecisionContext): FormIssue[] {
  const result = entryResult(values, context);
  if (context.stage === "HOLD") return result ? [] : [{ path: "result", message: "Pilih tindakan untuk lot ini" }];
  if (result === "RECHECK") {
    const refusal = context.rechecks_left === 0 ? "Cek ulang sudah 3 kali" : recheckRefusal(values, context);
    return refusal === null ? [] : [{ path: "result", message: refusal }];
  }
  // special-test BR24: an issue in any test opens the choice.
  return result || !hasDecisionIssue(values, context) ? [] : [{ path: "result", message: "Pilih cek ulang, release, atau hold" }];
}

/** Every problem of the entries, in the order of the form. The first message of a field counts. */
export function decisionFormIssues(values: DecisionFormValues, context: DecisionContext, choosesStandard: boolean): FormIssue[] {
  const mapPath = decisionPathMapper(values, context);
  const item = toDecisionCommand(values, context, { lot_slug: "lot", lot_code: "", expected_lot_version: 1, expected_version: 1 }, {}).decision_items[0];
  const numbers = numberIssues(values, context);
  const issues = [...numbers, ...checkedQuantityIssues(values, context)];
  if (context.replaces_hold && !values.recheck_reason.trim()) issues.push({ path: "recheck_reason", message: "Alasan wajib diisi" });
  // Only a new sample takes a sampling version, so no other stage asks for its reason (full-inspection BR9).
  if (context.stage === "FIRST" && choosesStandard && !values.standard_reason.trim()) issues.push({ path: "standard_reason", message: "Alasan wajib diisi" });

  const defects = item.defects ?? [];
  // BR50, BR53: the rules of the server. The cap of all lines shows below the lines, a missing Hold photo at its line.
  const photoRules = qcDecisionPhotoRuleIssues({ result: item.result, defects: defects.map((defect) => ({ photos: defect.photos ?? [] })) });
  for (const { code, path, message } of photoRules) {
    const field = code === "QC_DEFECT_PHOTO_LIMIT" ? "defects" : mapPath(path.join("."));
    if (field) issues.push({ path: field, message });
  }
  if (defects.length > QC_DECISION_MAX_DEFECTS) issues.push({ path: "total_reject_qty", message: `Maksimal ${QC_DECISION_MAX_DEFECTS} baris` });
  issues.push(...specialTestIssues(values, context, item.result));

  const contract = QCDecisionItemInputSchema.safeParse(item);
  // A number that the form cannot read makes every sum wrong, so the rules that add wait for it.
  const entry = decisionEntry(values, context);
  // A Cek ulang has rules of its own (full-inspection BR15). An empty choice is none (N4), so it asks for no reason.
  const rules = numbers.length > 0 ? [] : [
    ...findQualityCheckIssues(entry, context.lot), ...(entryResult(values, context) === "RECHECK" ? findRecheckIssues(entry, context.lot) : []),
  ];
  for (const { path, message } of [...(contract.error?.issues ?? []), ...rules]) {
    const wirePath = path.map(String).join(".");
    // The count of the cards (BR2) belongs to the tick "Ada uji khusus".
    const field = wirePath === "special_tests" ? "has_special_tests" : mapPath(wirePath) ?? "total_reject_qty";
    // The choice has its own messages below, and a sum with an unreadable number is not the sum of the lines.
    if (field !== "result" && (numbers.length === 0 || !isTotalField(field))) issues.push({ path: field, message });
  }
  issues.push(...resultIssues(values, context));
  return issues.filter(({ path }, index) => issues.findIndex((other) => other.path === path) === index);
}

/** The schema of the shown lot. `choosesStandard`: the lot uses a version other than the default (BR13). */
export const decisionFormSchema = (context: DecisionContext, choosesStandard: boolean) =>
  DecisionFormFieldsSchema.superRefine((values, ctx) => {
    for (const { path, message } of decisionFormIssues(values, context, choosesStandard)) {
      ctx.addIssue({ code: "custom", path: path.split(".").map((part) => (/^\d+$/.test(part) ? Number(part) : part)), message });
    }
  });
