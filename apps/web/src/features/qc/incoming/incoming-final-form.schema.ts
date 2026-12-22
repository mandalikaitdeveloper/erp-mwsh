import { z } from "zod";
import type { FieldPath } from "react-hook-form";
import { summarizeFinalDecision, type FinalDecisionSummary } from "@erp/shared/qc/incoming/final-decision-calculation";
import {
  QC_DECISION_MAX_SAMPLES, QCDecisionSampleInputSchema, QCDecisionSamplePurposeSchema, type QCDecisionSampleInputDTO,
} from "@erp/shared/qc/incoming/incoming-decision.schema";
import { keepRows, optionalText, round2 } from "../qc-form";
import { qty } from "../qc-format";
import { numberProblem } from "./incoming-decision-form.schema";
import { decisionContext, readQuantity, type DecisionLotRow } from "./incoming-decision-forms";

// The form of "Keputusan Akhir" (docs/modules/qc/final-decision/ui.md). QC types the samples and chooses the warehouse. The totals use the shared
// calculation of the API, and the server computes them again (final-decision BR18).

const text = z.string();
const FinalFormFieldsSchema = z.object({
  samples: z.array(z.object({ purpose: QCDecisionSamplePurposeSchema, recipient_name: text, qty: text, purpose_detail: text }))
    .max(QC_DECISION_MAX_SAMPLES, `Maksimal ${QC_DECISION_MAX_SAMPLES} pengambilan`),
  /** The slug of the warehouse that the good quantity goes to (final-decision BR26). */
  destination: text,
  notes: text,
});
export type FinalFormValues = z.infer<typeof FinalFormFieldsSchema>;
export type SampleLine = FinalFormValues["samples"][number];

/** The line of QC stands ready (final-decision BR16). QC can add more lines after it. */
export const FIXED_SAMPLES = 1;
export const blankSampleLine = (): SampleLine => ({ purpose: "OTHER", recipient_name: "", qty: "", purpose_detail: "" });
/** `destination`: the stored warehouse of the lot, which QC can change. */
export const blankFinalValues = (destination = ""): FinalFormValues => ({
  destination,
  samples: [{ purpose: "SAMPLING", recipient_name: "QC", qty: "", purpose_detail: "" }],
  notes: "",
});

/** Older entries can hold a line for Prodev, which this form no longer offers. An untouched one goes away; a typed one becomes "Lainnya". */
const withoutProdev = (samples: SampleLine[]): SampleLine[] => samples
  .filter((line) => line.purpose !== "PRODEV" || line.qty.trim() !== "" || line.purpose_detail.trim() !== "")
  .map((line) => line.purpose === "PRODEV" ? { ...line, purpose: "OTHER" } : line);

/** The stored entries of an earlier visit, or null when this form does not know them (FT03). */
export const parseFinalDraft = (value: unknown): FinalFormValues | null => {
  const values = FinalFormFieldsSchema.safeParse(value).data;
  return values && values.samples.length >= FIXED_SAMPLES ? { ...values, samples: withoutProdev(values.samples) } : null;
};

/** An empty quantity is no sample, but another text in the line asks for it. The recipient of a fixed line is not typed by QC. */
const isUsed = (line: SampleLine, index: number): boolean =>
  [line.qty, line.purpose_detail, index < FIXED_SAMPLES ? "" : line.recipient_name].some((entry) => entry.trim() !== "");

const usedSamples = (values: FinalFormValues, canSample: boolean) =>
  keepRows(canSample ? values.samples.map((line, index) => ({ line, index })) : [], ({ line, index }) => isUsed(line, index), ({ line }): QCDecisionSampleInputDTO => ({
    purpose: line.purpose, recipient_name: line.recipient_name.trim(), qty: readQuantity(line.qty), purpose_detail: line.purpose_detail.trim(),
  }));

/** Card 1 and the totals of one lot (final-decision BR15, BR17). */
export function finalSummary(values: FinalFormValues, { item, lot }: DecisionLotRow, canSample: boolean): FinalDecisionSummary {
  const samples = usedSamples(values, canSample).items.map((sample) => sample.qty);
  return summarizeFinalDecision({ received_qty: lot.received_qty, lot: decisionContext(lot, item.unit.name, lot.sampling_plan).lot, samples });
}

/** Goods are left after the samples, and they are still in Gudang QC, so the save moves them to a warehouse. */
export const movesGoods = (values: FinalFormValues, row: DecisionLotRow, canSample: boolean): boolean =>
  row.lot.stock_place === "QC_WAREHOUSE" && finalSummary(values, row, canSample).total_good_qty > 0;

/** What the save sends next to the versions. `moves`: the save names the chosen warehouse. */
export function toFinalContent(values: FinalFormValues, canSample: boolean, moves = false): { samples?: QCDecisionSampleInputDTO[]; destination_warehouse_slug?: string; notes?: string } {
  const { items } = usedSamples(values, canSample);
  const notes = optionalText(values.notes);
  return { ...(items.length > 0 && { samples: items }), ...(moves && values.destination && { destination_warehouse_slug: values.destination }), ...(notes && { notes }) };
}

/** The form of one lot. `canSample`: the user may post a Goods Issue, so Card 2 shows. */
export const finalFormSchema = (row: DecisionLotRow, canSample: boolean) => FinalFormFieldsSchema.superRefine((values, ctx) => {
  const { items, wireRows } = usedSamples(values, canSample);
  const add = (line: number, field: string, message: string) => ctx.addIssue({ code: "custom", path: ["samples", line, field], message });
  let left = finalSummary(values, row, false).good_qty;
  items.forEach((item, index) => {
    const line = wireRows[index]!;
    const typed = values.samples[line]!.qty;
    const problem = typed.trim() === "" ? "Jumlah wajib diisi" : numberProblem(typed);
    if (problem) add(line, "qty", problem);
    // BR18: the first sample that does not fit names what is left of Good for it.
    else if (item.qty > left) add(line, "qty", `Paling banyak ${qty(left, row.item.unit.name)}`);
    else left = round2(left - item.qty);
    for (const issue of QCDecisionSampleInputSchema.safeParse(item).error?.issues ?? []) {
      if (issue.path[0] !== "qty" || (!problem && item.qty <= 0)) add(line, String(issue.path[0]), issue.message);
    }
  });
  if (!values.destination && movesGoods(values, row, canSample)) ctx.addIssue({ code: "custom", path: ["destination"], message: "Gudang tujuan wajib dipilih" });
});

/** Maps a path of the request to the field that the user sees. */
export const finalPathMapper = (values: FinalFormValues, canSample: boolean) => (path: string): FieldPath<FinalFormValues> | null => {
  const { wireRows } = usedSamples(values, canSample);
  if (path === "notes") return "notes";
  if (path === "destination_warehouse_slug") return "destination";
  if (path === "samples") return wireRows.length > 0 ? `samples.${wireRows.at(-1)!}.qty` : null;
  const sample = /^samples\.(\d+)\.(\w+)/.exec(path);
  const line = sample && wireRows[Number(sample[1])];
  if (line === null || line === undefined) return null;
  const field = sample![2];
  return field === "purpose" || field === "recipient_name" || field === "purpose_detail" ? `samples.${line}.${field}` : `samples.${line}.qty`;
};
