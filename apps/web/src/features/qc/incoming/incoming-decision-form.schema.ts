import { z } from "zod";
import { findDecisionIssues } from "@erp/shared/qc/incoming/decision-calculation";
import {
  QC_DECISION_MAX_DEFECTS, QC_DECISION_MAX_PHOTOS, QC_DECISION_MAX_PHOTOS_PER_DEFECT, QC_DECISION_MAX_SAMPLES,
  QCDecisionItemFieldsSchema, QCDecisionItemInputSchema, QCDecisionSamplePurposeSchema,
} from "@erp/shared/qc/incoming/incoming-decision.schema";
import { round2 } from "../qc-form";
import { qty } from "../qc-format";
import {
  asksDeviationReason, decisionEntry, decisionPathMapper, entryResult, readQuantity, shownQuantities, showsSorting, toDecisionCommand,
  type DecisionContext, type DecisionFormValues, type DefectPhoto,
} from "./incoming-decision-forms";
import { isExactQuantity, parseQCNumber, QC_NUMBER_MESSAGE, QC_NUMBER_TOO_LARGE } from "./qc-number";

// The check of "Keputusan Kualitas" before the request (ui.md → Forms). The formulas are the shared ones of the API, so the
// form and the server give the same answer. The server checks every value again (FA01).

const DefectLineSchema = z.object({
  defect_qty: z.string(),
  reason: z.string(),
  photos: z.array(z.custom<DefectPhoto>()).max(QC_DECISION_MAX_PHOTOS_PER_DEFECT, "Paling banyak 5 foto per cacat."),
});

const DecisionFormFieldsSchema = QCDecisionItemFieldsSchema.pick({ result: true }).extend({
  action: z.enum(["", "SORT", "REJECT_ALL"]),
  no_defects: z.boolean(),
  defects: z.array(DefectLineSchema),
  sorting: z.array(DefectLineSchema),
  good_qty: z.string(),
  reject_qty: z.string(),
  good_touched: z.boolean(),
  reject_touched: z.boolean(),
  deviation_reason: z.string(),
  notes: z.string(),
  samples: z.array(z.object({ purpose: QCDecisionSamplePurposeSchema, recipient_name: z.string(), qty: z.string(), purpose_detail: z.string() }))
    .max(QC_DECISION_MAX_SAMPLES, "Maksimal 10 permintaan sampel"),
  standard: z.string(),
  standard_reason: z.string(),
});

type FormIssue = { path: string; message: string };

/** The problem of a typed number, or null. An empty text is the question of its own field. */
function numberProblem(text: string): string | null {
  if (text.trim() === "") return null;
  const value = parseQCNumber(text, 2);
  if (value === null) return QC_NUMBER_MESSAGE;
  return isExactQuantity(value) ? null : QC_NUMBER_TOO_LARGE;
}

/** Texts that are no number. An empty number of a line has no value either; an empty GOOD or REJECT has its own message. */
function numberIssues(values: DecisionFormValues, context: DecisionContext): FormIssue[] {
  const shown = shownQuantities(values, context);
  const decided = entryResult(values, context) === "DECIDED";
  const lines = [
    ...(context.stage === "FIRST" ? values.defects.map((line, index) => ({ path: `defects.${index}.defect_qty`, text: line.defect_qty })) : []),
    ...(showsSorting(values, context) ? values.sorting.map((line, index) => ({ path: `sorting.${index}.defect_qty`, text: line.defect_qty })) : []),
    ...(decided ? values.samples.map((sample, index) => ({ path: `samples.${index}.qty`, text: sample.qty })) : []),
  ];
  return [
    ...lines.map(({ path, text }) => ({ path, message: text.trim() === "" ? QC_NUMBER_MESSAGE : numberProblem(text) })),
    ...(decided ? [{ path: "good_qty", message: numberProblem(shown.good_qty) }, { path: "reject_qty", message: numberProblem(shown.reject_qty) }] : []),
  ].flatMap(({ path, message }) => (message === null ? [] : [{ path, message }]));
}

/** BR55: the first sample that does not fit names what is left of GOOD for it. */
function sampleIssues(values: DecisionFormValues, context: DecisionContext): FormIssue[] {
  if (entryResult(values, context) !== "DECIDED") return [];
  let left = readQuantity(shownQuantities(values, context).good_qty);
  for (const [index, sample] of values.samples.entries()) {
    const taken = readQuantity(sample.qty);
    if (taken > left) return [{ path: `samples.${index}.qty`, message: `Paling banyak ${qty(left, context.uom)}` }];
    left = round2(left - taken);
  }
  return [];
}

function quantityIssues(values: DecisionFormValues, context: DecisionContext): FormIssue[] {
  const { good_qty: good = 0, reject_qty: reject = 0 } = decisionEntry(values, context);
  return round2(good + reject) > context.lot.undecided_qty
    ? [{ path: "good_qty", message: `GOOD dan REJECT paling banyak ${qty(context.lot.undecided_qty, context.uom)}` }] : [];
}

/** Every problem of the entries, in the order of the form. The first message of a field counts. */
export function decisionFormIssues(values: DecisionFormValues, context: DecisionContext, choosesStandard: boolean): FormIssue[] {
  if (context.stage === "HOLD" && values.action === "") return [{ path: "action", message: "Pilih tindakan untuk lot ini" }];
  const mapPath = decisionPathMapper(values, context);
  const command = toDecisionCommand(values, context, { lot_slug: "lot", lot_code: "", expected_lot_version: 1, expected_version: 1 }, {});
  const item = command.decision_items[0];
  const numbers = numberIssues(values, context);
  const issues = [...numbers];
  if (choosesStandard && !values.standard_reason.trim()) issues.push({ path: "standard_reason", message: "Alasan wajib diisi" });

  const photos = (item.defects ?? []).reduce((sum, defect) => sum + defect.photos.length, 0);
  if (photos > QC_DECISION_MAX_PHOTOS) issues.push({ path: "no_defects", message: `Maksimal ${QC_DECISION_MAX_PHOTOS} foto per keputusan` });
  if ((item.defects ?? []).length > QC_DECISION_MAX_DEFECTS) issues.push({ path: "no_defects", message: `Maksimal ${QC_DECISION_MAX_DEFECTS} baris cacat` });
  // A number that the form cannot read makes every sum wrong, so the rules that add wait for it.
  if (numbers.length === 0) issues.push(...sampleIssues(values, context), ...quantityIssues(values, context));

  const contract = QCDecisionItemInputSchema.safeParse(item);
  const rules = numbers.length === 0 ? findDecisionIssues(decisionEntry(values, context), context.lot) : [];
  for (const { path, message } of [...(contract.error?.issues ?? []), ...rules]) {
    const wire = path.map(String).join(".");
    // The sum of the samples has its own message above.
    if (wire === "samples") continue;
    issues.push({ path: mapPath(wire) ?? "no_defects", message });
  }
  if (numbers.length > 0 && asksDeviationReason(values, context) && !values.deviation_reason.trim()) {
    issues.push({ path: "deviation_reason", message: "Alasan wajib diisi" });
  }
  return issues.filter(({ path }, index) => issues.findIndex((other) => other.path === path) === index);
}

/** The schema of the shown lot. `choosesStandard`: the lot uses a version other than the default (BR13). */
export const decisionFormSchema = (context: DecisionContext, choosesStandard: boolean) =>
  DecisionFormFieldsSchema.superRefine((values, ctx) => {
    for (const { path, message } of decisionFormIssues(values, context, choosesStandard)) {
      ctx.addIssue({ code: "custom", path: path.split(".").map((part) => (/^\d+$/.test(part) ? Number(part) : part)), message });
    }
  });
