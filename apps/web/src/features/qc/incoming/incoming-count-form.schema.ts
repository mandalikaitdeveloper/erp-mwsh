import type { FieldPath } from "react-hook-form";
import { z } from "zod";
import {
  QCCountBoxFindingInputSchema, QCCountBoxLineInputSchema, QCCountBoxWeightInputSchema, QCCountItemFieldsSchema, QCCountItemInputSchema,
  QC_COUNT_MAX_WEIGHTS, type QCCountItemInputDTO,
} from "@erp/shared/qc/incoming/incoming-count.schema";
import {
  findCountBoxIssues, findCountOutcomeIssue, isWeighedCountUnit, minimumOpenedBoxes, needsSurplusReason, offersFullCount, openedBoxes, remainderBoxContent, resolveCountBoxLines, summarizeCountBoxes,
  type CountBoxIssue, type CountSummary,
} from "@erp/shared/qc/incoming/count-calculation";
import { QCCountOutcome } from "@erp/shared/enums";
import type { QCPackingLineDTO, ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { formatQuantity } from "@/lib/utils";
import { keepRows, optionalText, round2 } from "../qc-form";
import { LotEntryOriginSchema, lotEntryOrigin, lotEntryStep, type LotEntryOrigin, type LotHoldState } from "./lot-entry-origin";
import { QC_NUMBER_MESSAGE, parseQCNumber } from "./qc-number";

// The form of Cek Kuantitas and Koreksi Hitung. QC types every number as text ("1.200", "24,75"); readCountForm turns
// the text into the request item. The other count helpers: incoming-count-forms.ts.

const text = z.string();
const LARGEST_NUMBER = 1e12;

export const CountFormFieldsSchema = QCCountItemFieldsSchema.omit({
  // The form computes the opened boxes (final-decision BR1), so QC has no field for them.
  lot_slug: true, expected_lot_version: true, opened_box_count: true, confirm_over_tolerance: true, outcome: true,
  // The lot decides whether this is its full count (CountFormLot.full_count), so QC has no field for it.
  full_count: true,
}).extend({
  box_lines: z.array(QCCountBoxLineInputSchema.extend({ box_content_qty: text, box_count: text })),
  // QC types the pcs that a box really holds (final-decision BR72). `is_surplus`: the row stands in Good, for a box with too many pcs.
  findings: z.array(QCCountBoxFindingInputSchema.extend({ box_count: text, content_qty: text, is_surplus: z.boolean() })),
  // One row per opened box. Rows beyond the opened boxes keep their text and stay out of the request. Position 0: no choice yet.
  weights: z.array(QCCountBoxWeightInputSchema.extend({ line_position: z.number(), weight_qty: text })),
  /** "Jumlah Box" of Good, only while that text is no valid number (final-decision BR31). Else Good follows the issues. */
  good_boxes: text.optional(),
  over_receipt_reason: text,
  /** Why a held lot is released with the quantity of its HOLD (final-decision BR35). */
  release_reason: text,
  /** QC started "Cek lagi" of a held lot, so the form is its next check and no longer the follow-up (final-decision BR34). */
  recheck: z.boolean(),
  /** What QC does with a difference (final-decision BR4). Empty until QC chooses. */
  outcome: z.enum(["", ...QCCountOutcome]),
  /** "Hitung 100%" (full-inspection BR1): it counts only with the outcome HOLD, so a plain Hold sets it to false. Absent in an older draft. */
  full_inspection: z.boolean().optional(),
  /** "Putuskan tanpa hasil": Kepala QC releases an ordered HOLD without its full count (full-inspection BR10). */
  without_result: z.boolean().optional(),
  /** The lot, the stage, and the HOLD of these entries. Absent in an older draft. */
  origin: LotEntryOriginSchema.optional(),
  /** "Alasan Koreksi" of Koreksi Hitung. */
  reason: text,
});
export type CountFormValues = z.infer<typeof CountFormFieldsSchema>;

const OldFindingSchema = CountFormFieldsSchema.shape.findings.element.omit({ content_qty: true }).extend({ reject_qty: text });
const OldDraftSchema = CountFormFieldsSchema.extend({ findings: z.array(OldFindingSchema) });

/**
 * The stored entries of a draft, or null when they fit no form (FT03). A draft from before final-decision BR72 has the pcs that a box
 * misses or has too many of. It opens with the actual contents, so an old "2" never reads as a box with 2 pcs.
 */
export function parseCountDraft(value: unknown): CountFormValues | null {
  const current = CountFormFieldsSchema.safeParse(value).data;
  if (current) return current;
  const old = OldDraftSchema.safeParse(value).data;
  return old ? { ...old, findings: old.findings.map(({ reject_qty, ...row }) => {
    const content = parseQCNumber(old.box_lines[row.line_position - 1]?.box_content_qty ?? "", 2);
    const typed = parseQCNumber(reject_qty, 2);
    const actual = content === null || typed === null ? null : round2(row.is_surplus ? content + typed : content - typed);
    // Contents that cannot be read stay empty, so QC types them again.
    return { ...row, content_qty: actual === null || actual < 0 ? "" : formatQuantity(actual) };
  }) } : null;
}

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
  /** The counted quantity of the HOLD before this count: a Release with the same quantity needs a reason (final-decision BR35). */
  held_qty?: number | undefined;
  /** "Cek ulang" that the lot still has (final-decision BR5). */
  rechecks_left: number;
  /** This count is the result of "Hitung 100%", or the correction of such a result: it opens every box (full-inspection BR8). */
  full_count?: boolean;
};

const blankLine = (): CountFormValues["box_lines"][number] => ({ box_content_qty: "", box_count: "", has_remainder_box: true });

/** An empty row of the column "Issue", or of the boxes with too many pcs. The form ignores it until QC types in it. */
export const blankFinding = (is_surplus = false): CountFormValues["findings"][number] => ({ line_position: 1, box_count: "", content_qty: "", is_surplus });
export const isBlankFinding = (row: CountFormValues["findings"][number]): boolean => !row.box_count.trim() && !row.content_qty.trim();

export const blankCountValues = (): CountFormValues => ({
  box_lines: [blankLine()], findings: [blankFinding()], weights: [], over_receipt_reason: "", release_reason: "", recheck: false, outcome: "", reason: "",
});

/** The start of a count: the boxes of the Packing List (final-decision BR23). A lot without them starts empty. */
export const packingStartValues = (lines: readonly QCPackingLineDTO[]): CountFormValues => lines.length === 0 ? blankCountValues() : {
  ...blankCountValues(),
  box_lines: lines.map((line) => ({ box_content_qty: formatQuantity(line.box_content_qty), box_count: formatQuantity(line.box_count), has_remainder_box: true })),
};

/** The form still has the boxes of the Packing List, so QC changed nothing (final-decision BR23). */
export const isPackingEntry = (entered: CountFormValues["box_lines"], lines: readonly QCPackingLineDTO[]): boolean =>
  lines.length > 0 && entered.length === lines.length && packingStartValues(lines).box_lines
    .every((line, index) => line.box_count === entered[index]?.box_count && line.box_content_qty === entered[index]?.box_content_qty);

type Count = NonNullable<ResponseQCIncomingDTO["items"]>[number]["lots"][number]["counts"][number];

/** The start of a correction: the last count, without its reason (D4). A count without lines starts empty (BR43). */
export function countStartValues(count: Pick<Count, "box_lines" | "over_receipt_reason">, unit: string | null): CountFormValues {
  const lines = count.box_lines;
  if (lines.length === 0) return blankCountValues();
  const rows = lines.flatMap((line) => line.findings.map((finding) => ({ ...finding, line_position: line.position })));
  const weighed = isWeighedCountUnit(unit);
  const contentOf = new Map(lines.map((line) => [line.position, line.box_content_qty]));
  const findings = weighed ? [] : rows.map((row) => {
    const effect = round2(row.content_qty - (contentOf.get(row.line_position) ?? 0));
    return { line_position: row.line_position, box_count: formatQuantity(row.box_count), content_qty: formatQuantity(row.content_qty), is_surplus: effect > 0 };
  });
  return {
    box_lines: lines.map((line) => ({
      box_content_qty: formatQuantity(line.box_content_qty), box_count: formatQuantity(line.box_count), has_remainder_box: line.remainder_qty !== null,
    })),
    // The column "Issue" always has a row to type in.
    findings: findings.some((row) => !row.is_surplus) ? findings : [...findings, blankFinding()],
    weights: weighed ? rows.map((row) => ({ line_position: row.line_position, weight_qty: formatQuantity(row.content_qty), is_remainder_box: row.is_remainder_box })) : [],
    over_receipt_reason: count.over_receipt_reason ?? "",
    release_reason: "", recheck: false, outcome: "",
    reason: "",
  };
}

/**
 * The start of "Cek ke-N": the boxes and the issues of the check before it, so QC changes only what differs (final-decision BR32).
 * The weights of a KG lot start empty, because each check weighs its boxes again. The first check starts with the Packing List.
 */
export function nextCheckValues({ checks, packing_lines, unit }: { checks: readonly Pick<Count, "box_lines" | "over_receipt_reason">[]; packing_lines: readonly QCPackingLineDTO[]; unit: string | null }): CountFormValues {
  const before = checks.at(-1);
  if (!before || before.box_lines.length === 0) return packingStartValues(packing_lines);
  return { ...countStartValues(before, unit), weights: [], over_receipt_reason: "" };
}

/**
 * The start of a lot in Cek Kuantitas. The follow-up of a HOLD releases the boxes of that HOLD, so it needs only a reason
 * (final-decision BR35). A HOLD that waits for its full count starts as a next check, or with `withoutResult` as that follow-up
 * (full-inspection BR10).
 */
export function countStartOf(
  lot: Parameters<typeof nextCheckValues>[0] & Pick<CountFormLot, "full_count"> & { hold: Pick<Count, "box_lines" | "over_receipt_reason"> | undefined },
  withoutResult = false,
): CountFormValues {
  if (!lot.hold || (lot.full_count && !withoutResult)) return nextCheckValues(lot);
  return { ...countStartValues(lot.hold, lot.unit), outcome: "RELEASED", ...(withoutResult && { without_result: true }) };
}

type CountEntryLot = Omit<Parameters<typeof countStartOf>[0], "hold"> & Pick<CountFormLot, "slug"> & { hold: (Pick<Count, "box_lines" | "over_receipt_reason"> & { slug: string }) | undefined };
const holdStateOf = ({ slug, hold, full_count }: CountEntryLot): LotHoldState => ({ lot: slug, hold: hold?.slug ?? null, ordered: full_count === true });

/** The origin of entries that start on this lot now. */
export const countOriginOf = (values: CountFormValues, lot: CountEntryLot): LotEntryOrigin => lotEntryOrigin(values, holdStateOf(lot));

/**
 * The entries of an open dialog or of an earlier visit on the lot as it is now, or null when none of them fits (lot-entry-origin.ts).
 * A follow-up releases the boxes of its own HOLD, so only the typed reasons stay (final-decision BR35). A full count keeps the boxes and
 * the weights of a Cek lagi, but nothing of a follow-up, because it weighs its boxes again (final-decision BR32). A draft that names no
 * origin can be the Release of a follow-up, so QC chooses "Kelanjutan lot" again.
 */
export function countEntriesFor(values: CountFormValues, lot: CountEntryLot): CountFormValues | null {
  const move = lotEntryStep(values, holdStateOf(lot));
  if (move === null) return null;
  const { from, to } = move;
  if (from.stage === "FOLLOW_UP" || to.stage === "FOLLOW_UP") {
    return from.stage !== to.stage ? null
      : { ...countStartOf(lot, lot.full_count === true), release_reason: values.release_reason, over_receipt_reason: values.over_receipt_reason, origin: to };
  }
  const entries = { ...values, origin: to, ...(to.stage === "CHECK" && { recheck: to.hold !== null }) };
  return values.origin ? entries
    : { ...entries, outcome: "", ...(values.full_inspection && { full_inspection: false }), ...(to.hold === null && { release_reason: "" }) };
}

type Finding = CountFormValues["findings"][number];
const issueBoxes = (row: Finding): number => (row.is_surplus ? 0 : parseQCNumber(row.box_count) ?? 0);

/** The good boxes of the opened boxes: those without a row in "Issue" (final-decision BR31). */
export const goodBoxCount = (findings: readonly Finding[], opened: number): number =>
  Math.max(0, opened - findings.reduce((sum, row) => sum + issueBoxes(row), 0));

/** The rows after QC typed the good boxes: the other boxes of `minimum` go to "Issue", in its last row. */
export function withGoodBoxes(findings: readonly Finding[], minimum: number, good: number): Finding[] {
  let left = Math.max(0, minimum - good);
  const typed = findings.filter((row) => !row.is_surplus && !isBlankFinding(row));
  const issues = (typed.length > 0 ? typed : [blankFinding()]).flatMap((row, index, rows) => {
    const boxes = index === rows.length - 1 ? left : Math.min(issueBoxes(row), left);
    left -= boxes;
    return boxes > 0 ? [{ ...row, box_count: formatQuantity(boxes) }] : [];
  });
  return [...findings.filter((row) => row.is_surplus), ...(issues.length > 0 ? issues : [blankFinding()])];
}

/** The number of weight fields: one per opened box (BR16). */
export const weightRowCount = (opened: number | null): number => Math.min(opened ?? 0, QC_COUNT_MAX_WEIGHTS);

/** The weight rows for a new number of opened boxes. A lower number keeps the rows that it hides. */
export function growWeights(weights: CountFormValues["weights"], opened: number | null): CountFormValues["weights"] {
  const missing = weightRowCount(opened) - weights.length;
  return missing <= 0 ? weights : [...weights, ...Array.from({ length: missing }, () => ({ line_position: 1, weight_qty: "", is_remainder_box: false }))];
}

/** The form without one baris isi. Its findings go with it, and a weight of it waits for a new choice. */
export function removeBoxLine(values: CountFormValues, index: number): CountFormValues {
  const position = index + 1;
  const findings = values.findings.filter((row) => row.line_position !== position);
  const shift = <T extends { line_position: number }>(row: T): T => (row.line_position > position ? { ...row, line_position: row.line_position - 1 } : row);
  return {
    ...values,
    good_boxes: "",
    box_lines: values.box_lines.filter((_line, lineIndex) => lineIndex !== index),
    findings: (findings.some((row) => !row.is_surplus) ? findings : [...findings, blankFinding()]).map(shift),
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
  /** The request item. Null while the baris isi cannot be read. */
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
  /** The boxes that this count opens at least: √n + 1, or every box of a full count. */
  minimum: number | null;
  /** "Jumlah box dibuka" (final-decision BR1). Null while the baris isi cannot be read. */
  opened: number | null;
  /** The count differs from Jumlah diterima and QC can choose: Cek ulang, Release, or Hold (final-decision BR4). */
  asksOutcome: boolean;
  /** The form shows the three choices: with a difference, and from the first entry in "Issue", also while that row is not complete. */
  offersOutcome: boolean;
  /** This is the full count of the lot, so the form shows no choice (full-inspection BR8). */
  fullCount: boolean;
  /** The choices can have "Hitung 100%": this count leaves a box closed (full-inspection BR4). */
  offersFullCount: boolean;
  /** A Release with the quantity of the HOLD before it (final-decision BR35). */
  needsReleaseReason: boolean;
  needsSurplusReason: boolean;
  weighed: boolean;
  /** One baris isi leaves a remainder of Jumlah diterima: the form offers the box sisa (BR5). */
  remainderQty: number;
};
type CountRowResult = CountSummary["lines"][number]["findings"][number];

/** Reads the typed text of one count with the rules of the server. The server checks everything again (FF05). */
export function readCountForm(values: CountFormValues, lot: CountFormLot): CountFormReading {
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
  const fullCount = lot.full_count === true && !values.without_result;

  const parsedLines = values.box_lines.map((line, index): EntryLine | null => {
    const box_content_qty = read(["box_lines", index, "box_content_qty"], line.box_content_qty, 2, "Isi per box wajib diisi");
    const box_count = read(["box_lines", index, "box_count"], line.box_count, 0, "Jumlah box wajib diisi");
    if (box_content_qty === null || box_count === null) return null;
    const has_remainder_box = values.box_lines.length === 1 && line.has_remainder_box && box_count > 0 && remainderBoxContent(lot.received_qty, box_content_qty) > 0;
    return { box_content_qty, box_count, has_remainder_box };
  });
  const lines = parsedLines.every((line) => line !== null) ? parsedLines : null;
  const total = lines?.reduce((sum, line) => sum + line.box_count, 0) ?? 0;
  const minimum = total === 0 ? null : fullCount ? total : minimumOpenedBoxes(total);
  const kinds = lines ? weightKinds(lines, lot.received_qty) : [];

  /** The actual contents of these boxes: below Isi per Box in Issue, above it in "Box isi lebih" (final-decision BR72). */
  const readContent = (row: CountFormValues["findings"][number], index: number): number | null => {
    const path = ["findings", index, "content_qty"];
    const actual = read(path, row.content_qty, 2, "Isi aktual per box wajib diisi");
    const content = parsedLines[row.line_position - 1]?.box_content_qty;
    if (actual === null || content === undefined) return null;
    if (row.is_surplus ? actual > content : actual < content) return actual;
    issues.push({ path, message: row.is_surplus ? `Isi harus lebih dari ${formatQuantity(content)}` : `Isi harus kurang dari ${formatQuantity(content)}. Isi lebih dicatat di Box isi lebih.` });
    return null;
  };
  const findings = keepRows(weighed ? [] : values.findings.map((row, index) => isBlankFinding(row) ? { line_position: row.line_position, box_count: null, content_qty: null } : ({
    line_position: row.line_position,
    box_count: read(["findings", index, "box_count"], row.box_count, 0, "Jumlah box wajib diisi"),
    content_qty: readContent(row, index),
  })), (row) => row.box_count !== null && row.content_qty !== null, (row) => ({ ...row, box_count: row.box_count!, content_qty: row.content_qty! }));
  const opened = lines && (fullCount ? total : openedBoxes(total, findings.items.reduce((sum, row) => sum + row.box_count, 0)));
  // The form has one weight field per opened box, up to the limit of the contract.
  if (weighed && opened !== null && opened > QC_COUNT_MAX_WEIGHTS) {
    issues.push({ path: ["box_lines", 0, "box_count"], message: `Box terlalu banyak: paling banyak ${QC_COUNT_MAX_WEIGHTS} box dibuka untuk lot dengan satuan KG` });
  }
  const weights = keepRows(weighed ? values.weights.slice(0, weightRowCount(opened)).map((row, index) => {
    const kind = kinds.length === 1 ? kinds[0] : kinds.find((entry) => entry.line_position === row.line_position && entry.is_remainder_box === row.is_remainder_box);
    if (lines && !kind) issues.push({ path: ["weights", index, "line_position"], message: "Pilih jenis box" });
    return { kind, weight_qty: read(["weights", index, "weight_qty"], row.weight_qty, 2, "Berat bersih wajib diisi") };
  }) : [], (row) => row.kind !== undefined && row.weight_qty !== null, (row) => ({
    line_position: row.kind!.line_position, weight_qty: row.weight_qty!, is_remainder_box: row.kind!.is_remainder_box,
  }));

  if (!weighed && opened !== null && values.good_boxes?.trim()) {
    const good = parseQCNumber(values.good_boxes);
    if (good === null) issues.push({ path: ["good_boxes"], message: QC_NUMBER_MESSAGE });
    else if (good > opened) issues.push({ path: ["good_boxes"], message: `Paling banyak ${formatQuantity(opened)} box dibuka` });
  }

  const remainderQty = lines?.length === 1 && lines[0]!.box_count > 0 ? remainderBoxContent(lot.received_qty, lines[0]!.box_content_qty) : 0;
  const reading: CountFormReading = {
    item: null, issues, lines, summary: null, findingRows: values.findings.map(() => null), weightRows: values.weights.map(() => null),
    kinds, minimum, opened, asksOutcome: false, offersOutcome: false, fullCount,
    offersFullCount: !fullCount && offersFullCount({ total_box_count: total, opened_box_count: opened, unit: lot.unit }), needsReleaseReason: false, needsSurplusReason: lot.surplus_reason_required ?? false, weighed, remainderQty,
  };

  if (lines && opened !== null) {
    const entry = {
      box_lines: lines,
      opened_box_count: opened,
      ...(weighed ? { weights: weights.items } : { findings: findings.items }),
      ...(fullCount && { full_count: true as const }),
    };
    const item: QCCountItemInputDTO = { lot_slug: lot.slug, expected_lot_version: lot.version, ...entry };
    const checked = QCCountItemInputSchema.safeParse(item);
    const badRows = issues.some((issue) => issue.path[0] === "weights") || opened > QC_COUNT_MAX_WEIGHTS;
    const ruleIssues = [...(checked.success ? [] : checked.error.issues), ...findCountBoxIssues(entry, { unit: lot.unit, received_qty: lot.received_qty })]
      // A weight row with its own error is not a missing weight.
      .filter((issue) => !(badRows && issue.path.length === 1 && issue.path[0] === "weights"))
      // Only more differing boxes than boxes can reach this rule, and the baris of "Box tidak sesuai" reports that too.
      .filter((issue) => issue.path[0] !== "opened_box_count");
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
      reading.asksOutcome = differs && !fullCount;
      const picksFullCount = values.outcome === "HOLD" && values.full_inspection === true;
      // A draft can hold "Hitung 100%" for boxes that no longer offer it: then QC chooses again. A full count is always a Release.
      const chosen = fullCount ? "RELEASED" : picksFullCount && !reading.offersFullCount ? "" : values.outcome;
      const outcome = differs ? chosen || undefined : undefined;
      if (outcome) item.outcome = outcome;
      if (outcome === "HOLD" && picksFullCount) item.full_inspection = true;
      const outcomeIssue = outcome === "RECHECK" && lot.rechecks_left === 0 ? { path: ["outcome"], message: "Cek ulang sudah 3 kali" }
        : findCountOutcomeIssue(outcome, summary.difference_qty);
      if (outcomeIssue) issues.push(outcomeIssue);
      // full-inspection BR9: a full count is a result, not a decision against the HOLD.
      reading.needsReleaseReason = !fullCount && outcome === "RELEASED" && summary.counted_qty === lot.held_qty;
      // Only a Release moves the PO, so only a Release explains a surplus.
      reading.needsSurplusReason = outcome === "RELEASED" && (reading.needsSurplusReason
        || (lot.surplus_remainder_qty !== undefined && needsSurplusReason(summary.difference_qty, lot.surplus_remainder_qty)));
    }
    if (reading.needsReleaseReason) {
      const reason = optionalText(values.release_reason);
      if (reason) item.release_reason = reason;
      else issues.push({ path: ["release_reason"], message: "Alasan release wajib diisi" });
    }
    if (reading.needsSurplusReason) {
      if (optionalText(values.over_receipt_reason)) item.over_receipt_reason = values.over_receipt_reason.trim();
      else issues.push({ path: ["over_receipt_reason"], message: "Alasan jumlah melebihi sisa PO wajib diisi" });
    }
    reading.item = item;
  }
  const unfinished = !weighed && values.findings.some((row, index) => !isBlankFinding(row) && reading.findingRows[index] === null);
  reading.offersOutcome = !fullCount && (reading.asksOutcome || unfinished);
  if (lot.is_correction && !optionalText(values.reason)) issues.push({ path: ["reason"], message: "Alasan koreksi wajib diisi" });
  return reading;
}

/** The checked request with the answer to the question above 110% (BR25). Nothing else of it changes, also not its versions. */
export const confirmedCount = <T extends { count_items?: QCCountItemInputDTO[] | undefined }>(body: T): T =>
  ({ ...body, count_items: body.count_items?.map((item) => ({ ...item, confirm_over_tolerance: true })) });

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
  // "Hitung 100%" is one of the choices of "Kelanjutan lot".
  if (field === "full_inspection") return "outcome";
  // reason: the section check above the cast keeps unknown names out; the rest of the path follows the request (FF03).
  return FORM_SECTIONS.has(field.split(".")[0]!) ? field as FieldPath<CountFormValues> : null;
}
