import type { QCCountOutcomeDTO } from "../../enums.js";

// Quantity of a lot from its boxes (docs/modules/qc/lot-inspection/data.md → Calculation rules). Pure functions: the form,
// the API, and the reads call the same ones. They calculate with scaled integers, never with floats (D07).

export type CountBoxLineInput = { box_content_qty: number; box_count: number; has_remainder_box: boolean };
export type CountBoxFindingInput = { line_position: number; box_count: number; content_qty: number };
export type CountBoxWeightInput = { line_position: number; weight_qty: number; is_remainder_box: boolean };
export type CountBoxEntry = {
  box_lines: readonly CountBoxLineInput[];
  opened_box_count: number;
  /** The result of "Hitung 100%", or its correction: QC opened every box (full-inspection BR8). */
  full_count?: boolean | undefined;
  findings?: readonly CountBoxFindingInput[] | undefined;
  weights?: readonly CountBoxWeightInput[] | undefined;
};

/** One stored baris temuan. In a `KG` lot it is one weighed box: `content_qty` is its weight and `tolerance_qty` its T. */
export type CountBoxFinding = {
  position: number;
  box_count: number;
  content_qty: number;
  tolerance_qty: number | null;
  is_remainder_box: boolean;
};
/** One stored baris isi. `remainder_qty` is the contents of its box sisa, null without one. */
export type CountBoxLine = {
  position: number;
  box_content_qty: number;
  box_count: number;
  remainder_qty: number | null;
  findings: readonly CountBoxFinding[];
};

export type CountBoxFindingSummary = CountBoxFinding & {
  /** Contents that count for each box: the reference within T, otherwise the entered contents (BR18, BR19). */
  counted_content_qty: number;
  effect_qty: number;
  /** A shortage above 2 × T (BR20). */
  is_strong_shortage: boolean;
};
export type CountBoxLineSummary = Omit<CountBoxLine, "findings"> & {
  findings: CountBoxFindingSummary[];
  /** Boxes that count as Isi per box and are no box sisa. A weighed box within T is a normal box. */
  normal_box_count: number;
  /** Average weight of the opened boxes without the box sisa, cut to 2 decimals. Null without a weight (BR21). */
  average_weight_qty: number | null;
  is_average_below: boolean;
};
export type CountSummary = {
  total_box_count: number;
  minimum_opened_box_count: number;
  counted_qty: number;
  difference_qty: number;
  /** Automatic note of a difference (BR12). Null when no box differs. */
  note: string | null;
  lines: CountBoxLineSummary[];
};

export type CountBoxIssue = { path: (string | number)[]; message: string };

// Quantities have 2 decimals. T has 4 decimals: its smallest step is 0.1 g in a quantity of KG.
const toScaled = (value: number, decimals: number): bigint => BigInt(value.toFixed(decimals).replace(".", ""));
const toHundredths = (value: number): bigint => toScaled(value, 2);
const fromHundredths = (value: bigint): number => Number(value) / 100;
const ceilDivide = (value: bigint, divisor: bigint): bigint => (value + divisor - 1n) / divisor;
const absolute = (value: bigint): bigint => (value < 0n ? -value : value);

const formatHundredths = (value: bigint): string => {
  const digits = absolute(value).toString().padStart(3, "0");
  const whole = digits.slice(0, -2).replace(/\B(?=(\d{3})+$)/g, ".");
  const decimals = digits.slice(-2).replace(/0+$/, "");
  return decimals ? `${whole},${decimals}` : whole;
};
const formatEffect = (value: bigint): string => `${value < 0n ? "\u2212" : "+"}${formatHundredths(value)}`;

/** A lot with this unit is weighed. The comparison ignores case, as the sampling plan does for `PCS` (BR16). */
export const isWeighedCountUnit = (unit: string | null | undefined): boolean => unit?.trim().toUpperCase() === "KG";

/** ⌈√N⌉ + 1, and never more than N (BR9). */
export function minimumOpenedBoxes(totalBoxCount: number): number {
  let root = Math.floor(Math.sqrt(totalBoxCount));
  while (root * root < totalBoxCount) root += 1;
  return Math.min(root + 1, totalBoxCount);
}

/**
 * "Jumlah box dibuka" of a count (final-decision BR1): the minimum, or the boxes with other contents when QC found more of them.
 * QC does not type it. A full count opens every box instead (`findCountBoxIssues`, full-inspection BR8).
 */
export function openedBoxes(totalBoxCount: number, findingBoxCount: number): number {
  return Math.min(Math.max(minimumOpenedBoxes(totalBoxCount), findingBoxCount), totalBoxCount);
}

/** Weighed boxes of one count item. A full count weighs every box, so a KG lot above it has no "Hitung 100%" (full-inspection A3). */
export const QC_COUNT_MAX_WEIGHTS = 500;

/** full-inspection BR4: "Hitung 100%" needs a box that the count did not open. Null: a count from before the count by boxes. */
export function offersFullCount(count: { total_box_count: number; opened_box_count: number | null; unit: string | null }): boolean {
  if (count.opened_box_count === null || count.opened_box_count >= count.total_box_count) return false;
  return !isWeighedCountUnit(count.unit) || count.total_box_count <= QC_COUNT_MAX_WEIGHTS;
}

/**
 * Tolerable deficiency T of OIML R 87:2016 Table 1 for contents in KG (BR17). T is rounded up to the next 0.1 g up to
 * 1 kg, and to the next gram above 1 kg.
 */
export function tolerableDeficiency(contentQty: number): number {
  const grams = toHundredths(contentQty) * 10n;
  // T in steps of 0.1 g, which is 0.0001 KG.
  const steps = ((): bigint => {
    if (grams <= 50n) return ceilDivide(grams * 9n, 10n);
    if (grams <= 100n) return 45n;
    if (grams <= 200n) return ceilDivide(grams * 45n, 100n);
    if (grams <= 300n) return 90n;
    if (grams <= 500n) return ceilDivide(grams * 3n, 10n);
    if (grams <= 1_000n) return 150n;
    if (grams <= 10_000n) return ceilDivide(grams * 15n, 1_000n) * 10n;
    if (grams <= 15_000n) return 1_500n;
    return ceilDivide(grams, 100n) * 10n;
  })();
  return Number(steps) / 10_000;
}

/** The quantity of box lines: the sum of boxes × contents (final-decision BR22). */
export const boxLinesQuantity = (lines: readonly { box_content_qty: number; box_count: number }[]): number =>
  fromHundredths(lines.reduce((sum, line) => sum + toHundredths(line.box_content_qty) * BigInt(line.box_count), 0n));

/** Contents of the box sisa: the remainder of Jumlah diterima ÷ Isi per box. 0 when it divides evenly (BR5). */
export function remainderBoxContent(receivedQty: number, boxContentQty: number): number {
  const content = toHundredths(boxContentQty);
  return content > 0n ? fromHundredths(toHundredths(receivedQty) % content) : 0;
}

/** Turns the entry of QC into the lines that the count stores: the contents of the box sisa and T of each weighed box. */
export function resolveCountBoxLines(entry: CountBoxEntry, receivedQty: number): CountBoxLine[] {
  return entry.box_lines.map((line, index) => {
    const position = index + 1;
    const remainder = line.has_remainder_box ? remainderBoxContent(receivedQty, line.box_content_qty) : null;
    const typed = (entry.findings ?? []).filter((finding) => finding.line_position === position)
      .map((finding) => ({ box_count: finding.box_count, content_qty: finding.content_qty, tolerance_qty: null, is_remainder_box: false }));
    const weighed = (entry.weights ?? []).filter((weight) => weight.line_position === position).map((weight) => ({
      box_count: 1,
      content_qty: weight.weight_qty,
      tolerance_qty: tolerableDeficiency(weight.is_remainder_box && remainder !== null ? remainder : line.box_content_qty),
      is_remainder_box: weight.is_remainder_box,
    }));
    return {
      position,
      box_content_qty: line.box_content_qty,
      box_count: line.box_count,
      remainder_qty: remainder,
      findings: [...typed, ...weighed].map((finding, findingIndex) => ({ position: findingIndex + 1, ...finding })),
    };
  });
}

type ScaledFinding = { source: CountBoxFinding; counted: bigint; effect: bigint; isStrongShortage: boolean };

function scaleFinding(finding: CountBoxFinding, line: CountBoxLine): ScaledFinding {
  const reference = toHundredths(finding.is_remainder_box && line.remainder_qty !== null ? line.remainder_qty : line.box_content_qty);
  const content = toHundredths(finding.content_qty);
  // One hundredth of the unit is 100 steps of T.
  const gap = (reference - content) * 100n;
  const tolerance = finding.tolerance_qty === null ? null : toScaled(finding.tolerance_qty, 4);
  const counted = tolerance !== null && absolute(gap) <= tolerance ? reference : content;
  return {
    source: finding,
    counted,
    effect: (counted - reference) * BigInt(finding.box_count),
    isStrongShortage: tolerance !== null && gap > tolerance * 2n,
  };
}

/** Quantity, Selisih, note, and warnings of the stored lines of one lot (BR4–BR9, BR12, BR18–BR21). */
export function summarizeCountBoxes(lines: readonly CountBoxLine[], receivedQty: number): CountSummary {
  const received = toHundredths(receivedQty);
  let counted = 0n;
  let expected = 0n;
  let totalBoxCount = 0;
  const findingNotes: string[] = [];

  const summaries = lines.map((line): CountBoxLineSummary => {
    const content = toHundredths(line.box_content_qty);
    const fullBoxes = BigInt(line.box_count) - (line.remainder_qty === null ? 0n : 1n);
    const lineExpected = fullBoxes * content + toHundredths(line.remainder_qty ?? 0);
    const findings = line.findings.map((finding) => scaleFinding(finding, line));
    const differing = findings.filter((finding) => finding.effect !== 0n);
    totalBoxCount += line.box_count;
    expected += lineExpected;
    counted += lineExpected + differing.reduce((sum, finding) => sum + finding.effect, 0n);
    for (const { source, effect } of differing) {
      findingNotes.push(`${formatHundredths(BigInt(source.box_count) * 100n)} ${source.is_remainder_box ? "box sisa" : "box"} (@ ${formatHundredths(toHundredths(source.content_qty))}, ${formatEffect(effect)})`);
    }

    const weights = line.findings.filter((finding) => finding.tolerance_qty !== null && !finding.is_remainder_box)
      .map((finding) => toHundredths(finding.content_qty));
    const weightTotal = weights.reduce((sum, weight) => sum + weight, 0n);
    const weightCount = BigInt(weights.length);
    const { findings: _findings, ...stored } = line;
    return {
      ...stored,
      findings: findings.map(({ source, counted: countedContent, effect, isStrongShortage }) => ({
        ...source,
        counted_content_qty: fromHundredths(countedContent),
        effect_qty: fromHundredths(effect),
        is_strong_shortage: isStrongShortage,
      })),
      normal_box_count: Number(fullBoxes) - differing.filter(({ source }) => !source.is_remainder_box).reduce((sum, { source }) => sum + source.box_count, 0),
      average_weight_qty: weightCount === 0n ? null : fromHundredths(weightTotal / weightCount),
      is_average_below: weightTotal < content * weightCount,
    };
  });

  const notes = [...boxNotes(lines, received, expected), ...findingNotes];
  return {
    total_box_count: totalBoxCount,
    minimum_opened_box_count: minimumOpenedBoxes(totalBoxCount),
    counted_qty: fromHundredths(counted),
    difference_qty: fromHundredths(counted - received),
    note: notes.length > 0 ? notes.join("; ") : null,
    lines: summaries,
  };
}

/** The causes of a difference that no finding explains: missing or extra boxes, and a missing box sisa (BR12). */
function boxNotes(lines: readonly CountBoxLine[], received: bigint, expected: bigint): string[] {
  const [line, ...others] = lines;
  if (!line) return [];
  if (others.length > 0) return expected === received ? [] : [`Selisih jumlah box (${formatEffect(expected - received)})`];
  const content = toHundredths(line.box_content_qty);
  const extraBoxes = BigInt(line.box_count) - (line.remainder_qty === null ? 0n : 1n) - received / content;
  const remainder = received % content;
  return [
    ...(extraBoxes === 0n ? [] : [`${formatHundredths(absolute(extraBoxes) * 100n)} box ${extraBoxes < 0n ? "kurang" : "lebih"} (${formatEffect(extraBoxes * content)})`]),
    ...(remainder > 0n && line.remainder_qty === null ? [`box sisa tidak ada (${formatEffect(-remainder)})`] : []),
  ];
}

/**
 * The box rules that need the lot or a calculation: the minimum of opened boxes (final-decision BR1), the unit (BR16), and the box sisa
 * (BR5). The request schema checks the rules that the entry alone can break. Paths start at the count item.
 */
export function findCountBoxIssues(entry: CountBoxEntry, lot: { unit: string | null; received_qty: number }): CountBoxIssue[] {
  const issues: CountBoxIssue[] = [];
  const weights = entry.weights ?? [];
  // The number follows the formula, so a correction never finds more weights than its form has (final-decision BR1).
  const total = entry.box_lines.reduce((sum, line) => sum + line.box_count, 0);
  const expected = entry.full_count ? total : openedBoxes(total, (entry.findings ?? []).reduce((sum, finding) => sum + finding.box_count, 0));
  if (entry.full_count && entry.opened_box_count !== expected) {
    issues.push({ path: ["opened_box_count"], message: `Semua ${expected} box harus dibuka` });
  } else if (entry.opened_box_count !== expected) {
    issues.push({ path: ["opened_box_count"], message: entry.opened_box_count < expected ? `Minimal ${expected} box dibuka` : `Jumlah box dibuka harus ${expected}` });
  }
  if (isWeighedCountUnit(lot.unit)) {
    if ((entry.findings ?? []).length > 0) issues.push({ path: ["findings"], message: "Lot dengan satuan KG memakai berat bersih per box, bukan temuan" });
    if (weights.length !== entry.opened_box_count) issues.push({ path: ["weights"], message: "Berat bersih wajib diisi untuk setiap box yang dibuka" });
  } else if (weights.length > 0) {
    issues.push({ path: ["weights"], message: "Berat bersih hanya untuk lot dengan satuan KG" });
  }
  entry.box_lines.forEach((line, index) => {
    if (line.has_remainder_box && remainderBoxContent(lot.received_qty, line.box_content_qty) === 0) {
      issues.push({ path: ["box_lines", index, "has_remainder_box"], message: "Tidak ada box sisa: jumlah diterima habis dibagi isi per box" });
    }
  });
  return issues;
}

/** Highest quantity within 110% of `baseQty`, cut to 2 decimals (BR25, BR26, BR29). */
export const toleranceLimit = (baseQty: number): number => fromHundredths((toHundredths(baseQty) * 11n) / 10n);

/** True when `qty` is above 110% of `baseQty`. */
export const isAboveTolerance = (qty: number, baseQty: number): boolean => toHundredths(qty) * 10n > toHundredths(baseQty) * 11n;

/** PO remainder that a surplus of one lot can use without a typed reason (BR23, BR24). */
export function surplusRemainder(item: {
  net_ordered_qty: number;
  received_qty: number;
  settled_missing_qty: number;
  waiting_incoming_qty: number;
  uncounted_received_qty: number;
  /** Selisih of the present count of the lot, already in `received_qty`. 0 for a lot without a count. */
  own_difference_qty: number;
}): number {
  const remainder = toHundredths(item.net_ordered_qty) - toHundredths(item.received_qty) - toHundredths(item.settled_missing_qty)
    - toHundredths(item.waiting_incoming_qty) - toHundredths(item.uncounted_received_qty) + toHundredths(item.own_difference_qty);
  return remainder > 0n ? fromHundredths(remainder) : 0;
}

/** A surplus above the PO remainder needs a typed reason (BR24). */
export const needsSurplusReason = (differenceQty: number, remainderQty: number): boolean =>
  differenceQty > 0 && toHundredths(differenceQty) > toHundredths(remainderQty);

/** A count with a difference needs an outcome, and one without it is a Release (final-decision BR4). */
export function findCountOutcomeIssue(outcome: QCCountOutcomeDTO | undefined, differenceQty: number): CountBoxIssue | null {
  if (differenceQty !== 0) return outcome ? null : { path: ["outcome"], message: "Pilih cek ulang, hold, atau release" };
  return outcome && outcome !== "RELEASED" ? { path: ["outcome"], message: "Jumlah sesuai, jadi lot hanya bisa di-release" } : null;
}
