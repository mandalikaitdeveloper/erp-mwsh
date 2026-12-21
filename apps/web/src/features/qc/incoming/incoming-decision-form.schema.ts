import { z } from "zod";
import { findQualityCheckIssues } from "@erp/shared/qc/incoming/decision-calculation";
import {
  QC_DECISION_MAX_DEFECTS, QC_DECISION_MAX_PHOTOS_PER_DEFECT, QCDecisionItemInputSchema, qcDecisionPhotoRuleIssues,
} from "@erp/shared/qc/incoming/incoming-decision.schema";
import { QCQualityCheckResult } from "@erp/shared/enums";
import {
  decisionEntry, decisionPathMapper, entryResult, rejectsLot, showsDefects, toDecisionCommand,
  type DecisionContext, type DecisionFormValues, type DefectPhoto,
} from "./incoming-decision-forms";
import { isExactQuantity, parseQCNumber, QC_NUMBER_MESSAGE, QC_NUMBER_TOO_LARGE } from "./qc-number";

// The check of "Cek Kualitas" before the request (ui.md → Forms). The formulas are the shared ones of the API, so the form and
// the server give the same answer. The server checks every value again (FA01).

/** A new file, or a stored photo. The browser storage of the entries can hold both (final-decision BR21). */
const DefectPhotoSchema: z.ZodType<DefectPhoto, DefectPhoto> = z.union([
  z.object({ id: z.string(), file: z.instanceof(File) }),
  z.object({ slug: z.string(), original_name: z.string() }),
]);

const DecisionFormFieldsSchema = z.object({
  total_reject_qty: z.string(),
  defects: z.array(z.object({
    defect_qty: z.string(),
    reason: z.string(),
    photos: z.array(DefectPhotoSchema).max(QC_DECISION_MAX_PHOTOS_PER_DEFECT, `Paling banyak ${QC_DECISION_MAX_PHOTOS_PER_DEFECT} foto per baris.`),
  })),
  result: z.enum(["", ...QCQualityCheckResult]),
  deviation_reason: z.string(),
  notes: z.string(),
  standard: z.string(),
  standard_reason: z.string(),
  recheck: z.boolean(),
});

/** The stored entries of an earlier visit, or null when this form does not know them (FT03). */
export const parseDecisionDraft = (value: unknown): DecisionFormValues | null => DecisionFormFieldsSchema.safeParse(value).data ?? null;

type FormIssue = { path: string; message: string };

/** The problem of a typed number, or null. */
export function numberProblem(text: string): string | null {
  const value = parseQCNumber(text, 2);
  if (value === null) return QC_NUMBER_MESSAGE;
  return isExactQuantity(value) ? null : QC_NUMBER_TOO_LARGE;
}

/** Texts that are no number. An empty number of a line has no value either; an empty Total Reject has its own message. */
function numberIssues(values: DecisionFormValues, context: DecisionContext): FormIssue[] {
  if (rejectsLot(values, context)) return [];
  return [
    ...(values.total_reject_qty.trim() === "" ? [] : [{ path: "total_reject_qty", message: numberProblem(values.total_reject_qty) }]),
    ...(showsDefects(values, context) ? values.defects.map((line, index) => ({ path: `defects.${index}.defect_qty`, message: numberProblem(line.defect_qty) })) : []),
  ].flatMap(({ path, message }) => (message === null ? [] : [{ path, message }]));
}

/** QC has to choose as soon as the numbers leave a choice (final-decision BR12, BR13). */
function resultIssues(values: DecisionFormValues, context: DecisionContext): FormIssue[] {
  const result = entryResult(values, context);
  if (context.stage === "HOLD") return result ? [] : [{ path: "result", message: "Pilih tindakan untuk lot ini" }];
  if (result === "RECHECK" && context.rechecks_left === 0) return [{ path: "result", message: "Cek ulang sudah 3 kali" }];
  return result || !showsDefects(values, context) ? [] : [{ path: "result", message: "Pilih cek ulang, release, atau hold" }];
}

/** Every problem of the entries, in the order of the form. The first message of a field counts. */
export function decisionFormIssues(values: DecisionFormValues, context: DecisionContext, choosesStandard: boolean): FormIssue[] {
  const mapPath = decisionPathMapper(values, context);
  const item = toDecisionCommand(values, context, { lot_slug: "lot", lot_code: "", expected_lot_version: 1, expected_version: 1 }, {}).decision_items[0];
  const numbers = numberIssues(values, context);
  const issues = [...numbers];
  if (choosesStandard && !values.standard_reason.trim()) issues.push({ path: "standard_reason", message: "Alasan wajib diisi" });

  const defects = item.defects ?? [];
  // BR50, BR53: the rules of the server. The cap of all lines shows below the lines, a missing Hold photo at its line.
  const photoRules = qcDecisionPhotoRuleIssues({ result: item.result, defects: defects.map((defect) => ({ photos: defect.photos ?? [] })) });
  for (const { code, path, message } of photoRules) {
    const field = code === "QC_DEFECT_PHOTO_LIMIT" ? "defects" : mapPath(path.join("."));
    if (field) issues.push({ path: field, message });
  }
  if (defects.length > QC_DECISION_MAX_DEFECTS) issues.push({ path: "total_reject_qty", message: `Maksimal ${QC_DECISION_MAX_DEFECTS} baris` });

  const contract = QCDecisionItemInputSchema.safeParse(item);
  // A number that the form cannot read makes every sum wrong, so the rules that add wait for it.
  const rules = numbers.length === 0 ? findQualityCheckIssues(decisionEntry(values, context), context.lot) : [];
  for (const { path, message } of [...(contract.error?.issues ?? []), ...rules]) {
    const field = mapPath(path.map(String).join(".")) ?? "total_reject_qty";
    // The choice has its own messages below, and a sum with an unreadable number is not the sum of the lines.
    if (field !== "result" && (numbers.length === 0 || field !== "total_reject_qty")) issues.push({ path: field, message });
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
