import type { FieldPath } from "react-hook-form";
import { z } from "zod";
import {
  QCCountBoxFindingInputSchema, QCCountBoxLineInputSchema, QCCountBoxWeightInputSchema, QCCountItemFieldsSchema, QCCountItemInputSchema,
  QC_COUNT_MAX_WEIGHTS, type QCCountItemInputDTO,
} from "@erp/shared/qc/incoming/incoming-count.schema";
import {
  findCountBoxIssues, findCountOutcomeIssue, isWeighedCountUnit, minimumOpenedBoxes, needsSurplusReason, remainderBoxContent, resolveCountBoxLines, summarizeCountBoxes,
  type CountBoxIssue, type CountSummary,
} from "@erp/shared/qc/incoming/count-calculation";
import { QCCountOutcome } from "@erp/shared/enums";
import type { QCPackingLineDTO, ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { formatQuantity } from "@/lib/utils";
import { keepRows, optionalText } from "../qc-form";
import { QC_NUMBER_MESSAGE, parseQCNumber } from "./qc-number";

// The form of Cek Kuantitas and Koreksi Hitung. QC types every number as text ("1.200", "24,75"); readCountForm turns
// the text into the request item. The other count helpers: incoming-count-forms.ts.

const text = z.string();
const LARGEST_NUMBER = 1e12;

export const CountFormFieldsSchema = QCCountItemFieldsSchema.omit({ lot_slug: true, expected_lot_version: true, confirm_over_tolerance: true, outcome: true }).extend({
  box_lines: z.array(QCCountBoxLineInputSchema.extend({ box_content_qty: text, box_count: text })),
  opened_box_count: text,
  /** QC typed "Jumlah Box Dibuka", so the formula no longer fills it (final-decision BR1). */
  opened_touched: z.boolean(),
  opened_box_reason: text,
  findings: z.array(QCCountBoxFindingInputSchema.extend({ box_count: text, content_qty: text })),
  // One row per opened box. Rows beyond "Jumlah Box Dibuka" keep their text and stay out of the request. Position 0: no choice yet.
  weights: z.array(QCCountBoxWeightInputSchema.extend({ line_position: z.number(), weight_qty: text })),
  over_receipt_reason: text,
  /** What QC does with a difference (final-decision BR4). Empty until QC chooses. */
  outcome: z.enum(["", ...QCCountOutcome]),
  /** "Alasan Koreksi" of Koreksi Hitung. */
  reason: text,
});
export type CountFormValues = z.infer<typeof CountFormFieldsSchema>;

/** What the rules of one count need from its lot. */
export type CountFormLot = {
  slug: string;
  version: number;
  unit: string | null;
  received_qty: number;
  surplus_remainder_qty?: number | undefined;
  /** The server asked for the reason of BR24, so it stays required while its remainder here is older. */
  surplus_reason_required?: boolean;
  /** Koreksi Hitung needs "Alasan Koreksi" (BR14). */
  is_correction?: boolean;
  /** A HOLD waits for this count, so it can only be a Release (final-decision BR7). */
  after_hold?: boolean;
  /** "Cek ulang" that the lot still has (final-decision BR5). */
  rechecks_left: number;
};

const blankLine = (): CountFormValues["box_lines"][number] => ({ box_content_qty: "", box_count: "", has_remainder_box: true });

export const blankCountValues = (): CountFormValues => ({
  box_lines: [blankLine()], opened_box_count: "", opened_touched: false, opened_box_reason: "", findings: [], weights: [], over_receipt_reason: "", outcome: "", reason: "",
});

/** The start of a count: the boxes of the Packing List (final-decision BR23). A lot without them starts empty. */
export const packingStartValues = (lines: readonly QCPackingLineDTO[]): CountFormValues => lines.length === 0 ? blankCountValues() : {
  ...blankCountValues(),
  box_lines: lines.map((line) => ({ box_content_qty: formatQuantity(line.box_content_qty), box_count: formatQuantity(line.box_count), has_remainder_box: true })),
};

type Count = NonNullable<ResponseQCIncomingDTO["items"]>[number]["lots"][number]["counts"][number];

/** The start of a correction: the last count, without its reason (D4). A count without lines starts empty (BR43). */
export function countStartValues(count: Pick<Count, "box_lines" | "opened_box_count" | "opened_box_reason" | "over_receipt_reason">, unit: string | null): CountFormValues {
  const lines = count.box_lines;
  if (lines.length === 0) return blankCountValues();
  const rows = lines.flatMap((line) => line.findings.map((finding) => ({ ...finding, line_position: line.position })));
  const weighed = isWeighedCountUnit(unit);
  return {
    box_lines: lines.map((line) => ({
      box_content_qty: formatQuantity(line.box_content_qty), box_count: formatQuantity(line.box_count), has_remainder_box: line.remainder_qty !== null,
    })),
    opened_box_count: count.opened_box_count === null ? "" : formatQuantity(count.opened_box_count),
    opened_touched: count.opened_box_count !== null,
    opened_box_reason: count.opened_box_reason ?? "",
    findings: weighed ? [] : rows.map((row) => ({ line_position: row.line_position, box_count: formatQuantity(row.box_count), content_qty: formatQuantity(row.content_qty) })),
    weights: weighed ? rows.map((row) => ({ line_position: row.line_position, weight_qty: formatQuantity(row.content_qty), is_remainder_box: row.is_remainder_box })) : [],
    over_receipt_reason: count.over_receipt_reason ?? "",
    outcome: "",
    reason: "",
  };
}

/** The number of weight fields: one per opened box (BR16). */
export const weightRowCount = (openedBoxCount: string): number => Math.min(parseQCNumber(openedBoxCount) ?? 0, QC_COUNT_MAX_WEIGHTS);

/** The weight rows for a new "Jumlah Box Dibuka". A lower number keeps the rows that it hides. */
export function growWeights(weights: CountFormValues["weights"], openedBoxCount: string): CountFormValues["weights"] {
  const missing = weightRowCount(openedBoxCount) - weights.length;
  return missing <= 0 ? weights : [...weights, ...Array.from({ length: missing }, () => ({ line_position: 1, weight_qty: "", is_remainder_box: false }))];
}

/** The form without one baris isi. Its findings go with it, and a weight of it waits for a new choice. */
export function removeBoxLine(values: CountFormValues, index: number): CountFormValues {
  const position = index + 1;
  const shift = <T extends { line_position: number }>(row: T): T => (row.line_position > position ? { ...row, line_position: row.line_position - 1 } : row);
  return {
    ...values,
    box_lines: values.box_lines.filter((_line, lineIndex) => lineIndex !== index),
    findings: values.findings.filter((row) => row.line_position !== position).map(shift),
    weights: values.weights.map((row) => (row.line_position === position ? { ...row, line_position: 0, is_remainder_box: false } : shift(row))),
  };
}

type EntryLine = QCCountItemInputDTO["box_lines"][number];

/** The boxes that a weight can belong to (README A11). One kind needs no choice. */
export type WeightKind = { line_position: number; is_remainder_box: boolean; content_qty: number };
export function weightKinds(lines: readonly EntryLine[], receivedQty: number): WeightKind[] {
  return lines.flatMap((line, index) => {
    const line_position = index + 1;
    const fullBoxes = line.box_count - (line.has_remainder_box ? 1 : 0);
    return [
      ...(fullBoxes > 0 ? [{ line_position, is_remainder_box: false, content_qty: line.box_content_qty }] : []),
      ...(line.has_remainder_box ? [{ line_position, is_remainder_box: true, content_qty: remainderBoxContent(receivedQty, line.box_content_qty) }] : []),
    ];
  });
}

export type CountFormReading = {
  /** The request item. Null while the baris isi or "Jumlah Box Dibuka" cannot be read. */
  item: QCCountItemInputDTO | null;
  /** Every field error, with the path of its form field. */
  issues: CountBoxIssue[];
  /** The baris isi as numbers, or null while one of them cannot be read. */
  lines: EntryLine[] | null;
  /** The result of the rows that can be read. Null without readable baris isi. */
  summary: CountSummary | null;
  /** The summary row of each form row: `findings` by finding, `weights` by weight. Null for a row that cannot be read. */
  findingRows: (CountRowResult | null)[];
  weightRows: (CountRowResult | null)[];
  kinds: WeightKind[];
  minimum: number | null;
  /** "Jumlah Box Dibuka" as the form shows it: the minimum until QC types. */
  openedText: string;
  /** The count differs from Jumlah diterima and QC can choose: Cek ulang, Release, or Hold (final-decision BR4). */
  asksOutcome: boolean;
  needsOpenedReason: boolean;
  needsSurplusReason: boolean;
  weighed: boolean;
  /** One baris isi leaves a remainder of Jumlah diterima: the form offers the box sisa (BR5). */
  remainderQty: number;
};
type CountRowResult = CountSummary["lines"][number]["findings"][number];

/** Reads the typed text of one count with the rules of the server. The server checks everything again (FF05). */
export function readCountForm(values: CountFormValues, lot: CountFormLot, confirmed = false): CountFormReading {
  const issues: CountBoxIssue[] = [];
  const read = (path: CountBoxIssue["path"], value: string, decimals: number, required: string): number | null => {
    const number = parseQCNumber(value, decimals);
    if (number === null) issues.push({ path, message: value.trim() ? QC_NUMBER_MESSAGE : required });
    // Far above every limit of the contract; the calculation takes no exponent notation.
    else if (number > LARGEST_NUMBER) issues.push({ path, message: "Angka terlalu besar" });
    else return number;
    return null;
  };
  const weighed = isWeighedCountUnit(lot.unit);

  const parsedLines = values.box_lines.map((line, index): EntryLine | null => {
    const box_content_qty = read(["box_lines", index, "box_content_qty"], line.box_content_qty, 2, "Isi per box wajib diisi");
    const box_count = read(["box_lines", index, "box_count"], line.box_count, 0, "Jumlah box wajib diisi");
    if (box_content_qty === null || box_count === null) return null;
    const has_remainder_box = values.box_lines.length === 1 && line.has_remainder_box && box_count > 0 && remainderBoxContent(lot.received_qty, box_content_qty) > 0;
    return { box_content_qty, box_count, has_remainder_box };
  });
  const lines = parsedLines.every((line) => line !== null) ? parsedLines : null;
  const total = lines?.reduce((sum, line) => sum + line.box_count, 0) ?? 0;
  const minimum = total > 0 ? minimumOpenedBoxes(total) : null;
  const openedText = values.opened_touched ? values.opened_box_count : minimum === null ? "" : formatQuantity(minimum);
  // The automatic number waits for readable baris isi, which have their own errors.
  const opened = !lines && !values.opened_touched ? null : read(["opened_box_count"], openedText, 0, "Jumlah box dibuka wajib diisi");
  // The form has one weight field per opened box, up to the limit of the contract.
  if (weighed && opened !== null && opened > QC_COUNT_MAX_WEIGHTS) {
    issues.push({ path: ["opened_box_count"], message: `Paling banyak ${QC_COUNT_MAX_WEIGHTS} box dibuka untuk lot dengan satuan KG` });
  }
  const kinds = lines ? weightKinds(lines, lot.received_qty) : [];

  const findings = keepRows(weighed ? [] : values.findings.map((row, index) => ({
    line_position: row.line_position,
    box_count: read(["findings", index, "box_count"], row.box_count, 0, "Jumlah box wajib diisi"),
    content_qty: read(["findings", index, "content_qty"], row.content_qty, 2, "Good per box wajib diisi"),
  })), (row) => row.box_count !== null && row.content_qty !== null, (row) => ({ ...row, box_count: row.box_count!, content_qty: row.content_qty! }));
  const weights = keepRows(weighed ? values.weights.slice(0, weightRowCount(openedText)).map((row, index) => {
    const kind = kinds.length === 1 ? kinds[0] : kinds.find((entry) => entry.line_position === row.line_position && entry.is_remainder_box === row.is_remainder_box);
    if (lines && !kind) issues.push({ path: ["weights", index, "line_position"], message: "Pilih jenis box" });
    return { kind, weight_qty: read(["weights", index, "weight_qty"], row.weight_qty, 2, "Berat bersih wajib diisi") };
  }) : [], (row) => row.kind !== undefined && row.weight_qty !== null, (row) => ({
    line_position: row.kind!.line_position, weight_qty: row.weight_qty!, is_remainder_box: row.kind!.is_remainder_box,
  }));

  const remainderQty = lines?.length === 1 && lines[0]!.box_count > 0 ? remainderBoxContent(lot.received_qty, lines[0]!.box_content_qty) : 0;
  const needsOpenedReason = minimum !== null && opened !== null && opened < minimum;
  const reading: CountFormReading = {
    item: null, issues, lines, summary: null, findingRows: values.findings.map(() => null), weightRows: values.weights.map(() => null),
    kinds, minimum, openedText, asksOutcome: false, needsOpenedReason, needsSurplusReason: lot.surplus_reason_required ?? false, weighed, remainderQty,
  };

  if (lines) {
    const entry = {
      box_lines: lines,
      opened_box_count: opened ?? total,
      ...(needsOpenedReason && optionalText(values.opened_box_reason) && { opened_box_reason: values.opened_box_reason.trim() }),
      ...(weighed ? { weights: weights.items } : { findings: findings.items }),
    };
    const item: QCCountItemInputDTO = { lot_slug: lot.slug, expected_lot_version: lot.version, ...entry };
    const checked = QCCountItemInputSchema.safeParse(item);
    const badRows = issues.some((issue) => issue.path[0] === "weights" || issue.path[0] === "opened_box_count");
    const ruleIssues = [...(checked.success ? [] : checked.error.issues), ...findCountBoxIssues(entry, { unit: lot.unit, received_qty: lot.received_qty })]
      // A weight row with its own error is not a missing weight.
      .filter((issue) => !(badRows && issue.path.length === 1 && issue.path[0] === "weights"));
    issues.push(...ruleIssues.map(({ path, message }) => ({ path: formPath(path, findings.wireRows, weights.wireRows), message })));

    // A line outside the limits of the contract has no result.
    if (lines.every((line) => QCCountBoxLineInputSchema.safeParse(line).success)
      && findings.items.every((row) => QCCountBoxFindingInputSchema.safeParse(row).success && lines[row.line_position - 1])
      && weights.items.every((row) => QCCountBoxWeightInputSchema.safeParse(row).success)) {
      const summary = summarizeCountBoxes(resolveCountBoxLines(entry, lot.received_qty), lot.received_qty);
      reading.summary = summary;
      alignRows(reading.findingRows, summary, findings.items, findings.wireRows);
      alignRows(reading.weightRows, summary, weights.items, weights.wireRows);
      const differs = summary.difference_qty !== 0;
      reading.asksOutcome = differs && !lot.after_hold;
      const outcome = !differs ? undefined : lot.after_hold ? "RELEASED" : values.outcome || undefined;
      if (outcome) item.outcome = outcome;
      const outcomeIssue = outcome === "RECHECK" && lot.rechecks_left === 0 ? { path: ["outcome"], message: "Cek ulang sudah 3 kali" }
        : findCountOutcomeIssue(outcome, summary.difference_qty);
      if (outcomeIssue) issues.push(outcomeIssue);
      // Only a Release moves the PO, so only a Release explains a surplus.
      reading.needsSurplusReason = outcome === "RELEASED" && (reading.needsSurplusReason
        || (lot.surplus_remainder_qty !== undefined && needsSurplusReason(summary.difference_qty, lot.surplus_remainder_qty)));
    }
    if (reading.needsSurplusReason) {
      if (optionalText(values.over_receipt_reason)) item.over_receipt_reason = values.over_receipt_reason.trim();
      else issues.push({ path: ["over_receipt_reason"], message: "Alasan jumlah melebihi sisa PO wajib diisi" });
    }
    if (confirmed) item.confirm_over_tolerance = true;
    if (opened !== null) reading.item = item;
  }
  if (lot.is_correction && !optionalText(values.reason)) issues.push({ path: ["reason"], message: "Alasan koreksi wajib diisi" });
  return reading;
}

/** A rule checks the rows that it got; the form shows its error at the row that the user typed. */
function formPath(path: readonly PropertyKey[], findingRows: readonly number[], weightRows: readonly number[]): CountBoxIssue["path"] {
  const [section, row, ...rest] = path.map((part) => (typeof part === "number" ? part : String(part)));
  const rows = section === "findings" ? findingRows : section === "weights" ? weightRows : null;
  if (section === undefined) return [];
  if (row === undefined) return [section];
  return [section, rows && typeof row === "number" ? rows[row] ?? row : row, ...rest];
}

/** The summary groups the rows per baris isi and keeps their order. */
function alignRows(results: (CountRowResult | null)[], summary: CountSummary, rows: readonly { line_position: number }[], formRows: readonly number[]): void {
  const next = new Map<number, number>();
  rows.forEach((row, index) => {
    const place = next.get(row.line_position) ?? 0;
    next.set(row.line_position, place + 1);
    results[formRows[index]!] = summary.lines[row.line_position - 1]?.findings[place] ?? null;
  });
}

/** The resolver schema of one lot: each error of readCountForm at its field. */
export const countFormSchema = (lot: CountFormLot) => CountFormFieldsSchema.superRefine((values, ctx) => {
  const seen = new Set<string>();
  for (const { path, message } of readCountForm(values, lot).issues) {
    // The first error of a field stays; a later rule can repeat its path.
    const name = path.join(".");
    if (!seen.has(name)) ctx.addIssue({ code: "custom", path, message });
    seen.add(name);
  }
});

const FORM_SECTIONS: ReadonlySet<string> = new Set(CountFormFieldsSchema.keyof().options);
// No field shows an error of a whole list. Its section can also be hidden, for example the weights of a lot in PCS.
const LISTS: ReadonlySet<string> = new Set(["box_lines", "findings", "weights"]);

/** The form field of an error path of the server. Null: the form has no field for it, so its text is a form message. */
export function countFormPath(path: string): FieldPath<CountFormValues> | null {
  const field = path.replace(/^count_items\.0\./, "");
  if (LISTS.has(field)) return null;
  // reason: the section check above the cast keeps unknown names out; the rest of the path follows the request (FF03).
  return FORM_SECTIONS.has(field.split(".")[0]!) ? field as FieldPath<CountFormValues> : null;
}
