import type { QCPackingLineDTO, ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { minimumOpenedBoxes, offersFullCount } from "@erp/shared/qc/incoming/count-calculation";
import { openFullInspection, rechecksLeft, rejectedByCount } from "@erp/shared/qc/incoming/final-decision-calculation";
import { formatQuantity } from "@/lib/utils";
import { round2 } from "../qc-form";
import { qty } from "../qc-format";
import type { CountFormLot } from "./incoming-count-form.schema";

type IncomingLot = NonNullable<ResponseQCIncomingDTO["items"]>[number]["lots"][number];
type LotCount = IncomingLot["counts"][number];
/** One lot as the count dialogs show it. */
export type CountLot = CountFormLot & {
  lot_code: string;
  label: string;
  countable: boolean;
  /** "Cek ke-N" of the next count. */
  check_number: number;
  /** The checks before it, oldest first. */
  checks: readonly LotCount[];
  /** The open HOLD of the lot: it waits for its follow-up (final-decision BR34). */
  hold: LotCount | undefined;
  /** Kepala QC can move the open HOLD to "Hitung 100%": it has no order yet, and its count left a box closed (full-inspection BR4, BR13). */
  can_order_full_count: boolean;
  /** The boxes of the Packing List (final-decision BR22). */
  packing_lines: readonly QCPackingLineDTO[];
};

/** The open HOLD of the quantity check: the newest active count of a lot without a released count. */
export function openCountHold(lot: Pick<IncomingLot, "counted_at" | "counts">): LotCount | undefined {
  const newest = lot.counts.filter((count) => !count.reversed).at(-1);
  return lot.counted_at === null && newest?.outcome === "HOLD" ? newest : undefined;
}

/** The correction of this count ends a "Hitung 100%" that still waits for its result, so it also needs the release key (full-inspection BR18). */
export function correctionNeedsRelease(lot: Pick<IncomingLot, "counts">, count: Pick<LotCount, "slug">): boolean {
  const newest = lot.counts.filter((entry) => !entry.reversed).at(-1);
  return newest?.slug === count.slug && openFullInspection(lot.counts) !== null;
}

const leavesClosedBox = ({ box_lines, opened_box_count }: LotCount, unit: string | null): boolean =>
  offersFullCount({ total_box_count: box_lines.reduce((sum, line) => sum + line.box_count, 0), opened_box_count, unit });

/** The lots of the count dialogs. `corrected`: the count that a correction replaces, so it no longer counts as a check. */
export const countLots = (incoming: ResponseQCIncomingDTO, corrected?: string): CountLot[] =>
  (incoming.items ?? []).flatMap((item) => item.lots.map((lot) => {
    const checks = lot.counts.filter((count) => !count.reversed && count.slug !== corrected);
    const hold = corrected === undefined ? openCountHold(lot) : undefined;
    // Without the corrected count, the order that it answered is open again (full-inspection api.md → Cases while a HOLD is open).
    const waits = openFullInspection(lot.counts.filter((count) => count.slug !== corrected)) !== null;
    const ordered = hold !== undefined && waits;
    return {
      // The correction of a full count is a full count again (full-inspection BR12).
      full_count: corrected === undefined ? ordered : waits || lot.counts.some((count) => count.slug === corrected && count.full_count === true),
      can_order_full_count: hold !== undefined && !ordered && leavesClosedBox(hold, item.unit.name),
      slug: lot.slug, version: lot.version, unit: item.unit.name, received_qty: lot.received_qty, surplus_remainder_qty: lot.surplus_remainder_qty,
      lot_code: lot.lot_code, label: `${lot.lot_code} · ${item.item.name}`, countable: isCountableLot(lot), hold, packing_lines: lot.packing_lines ?? [],
      // A correction of the Release after a HOLD opens that HOLD again, so the same quantity needs its reason again.
      held_qty: checks.at(-1)?.outcome === "HOLD" ? checks.at(-1)?.actual_qty : undefined,
      checks, check_number: checks.length + 1, rechecks_left: rechecksLeft(checks.map((count) => ({ result: count.outcome, reversed: false }))),
    };
  }));

/** Why a held lot was released with the quantity of its HOLD (final-decision BR35). An older count has its `reason` as its note. */
export const releaseReason = (count: Pick<LotCount, "opened_box_count" | "reason">): string | null => (count.opened_box_count === null ? null : count.reason);

/** "Good 998 Pcs · Issue 2 Pcs": Reject is the shortage, and a surplus has its own word (final-decision BR3). */
export function countResultText(receivedQty: number, countedQty: number, unit: string | null): string {
  const surplus = round2(countedQty - receivedQty);
  const rest = surplus > 0 ? `Lebih ${qty(surplus, unit)}` : `Issue ${qty(rejectedByCount(receivedQty, countedQty), unit)}`;
  return `Good ${qty(countedQty, unit)} · ${rest}`;
}

/** "√40 + 1 = 8 box": where "Jumlah box dibuka" comes from (final-decision BR1). A full count has every box as its minimum (full-inspection BR8). */
export function openedBoxFormula(boxes: number, minimum: number, opened: number): string {
  const root = Math.sqrt(boxes);
  if (opened > minimum) return `Naik dari ${formatQuantity(minimum)} box karena ${formatQuantity(opened)} box tidak sesuai`;
  if (root + 1 > boxes || minimum > minimumOpenedBoxes(boxes)) return `Semua box dibuka: ${formatQuantity(minimum)} box`;
  return `√${formatQuantity(boxes)} + 1 = ${formatQuantity(minimum)} box${Number.isInteger(root) ? "" : ", dibulatkan ke atas"}`;
}

/** "21 box (10 @ 200, 11 @ 100)": the boxes of the Packing List. */
export const packingText = (lines: readonly QCPackingLineDTO[]): string =>
  `${formatQuantity(lines.reduce((sum, line) => sum + line.box_count, 0))} box (${lines.map((line) => `${formatQuantity(line.box_count)} @ ${formatQuantity(line.box_content_qty)}`).join(", ")})`;

type BreakdownLine = {
  box_content_qty: number;
  normal_box_count: number;
  remainder_qty: number | null;
  findings: readonly { box_count: number; content_qty: number; effect_qty: number; is_remainder_box: boolean }[];
};
export type CountColumnRow = { box_count: number; content_qty: number; quantity: number };
/**
 * The columns of the count: the boxes with all their pcs, and the boxes that miss pcs with the pcs that they hold (final-decision
 * BR72). `good_rows`: how Good is made.
 */
export type CountColumns = { good_boxes: number; reject_boxes: number; reject_content_qty: number; good_rows: CountColumnRow[]; box_difference_qty: number };

/**
 * The columns "Good" and "Issue" of a count (final-decision BR2). A box that misses pcs is a reject box, and the pcs that
 * it has are Good. A weight within T counts as a normal box (BR4, BR18). `box_difference_qty` is the difference that comes
 * from the number of boxes, not from the contents of a box.
 */
export function countColumns(lines: readonly BreakdownLine[], differenceQty: number): CountColumns {
  const row = (box_count: number, content_qty: number): CountColumnRow => ({ box_count, content_qty, quantity: round2(box_count * content_qty) });
  const found = lines.flatMap((line) => line.findings.filter((finding) => finding.effect_qty !== 0));
  const good_rows = lines.flatMap((line) => [
    ...(line.normal_box_count > 0 ? [row(line.normal_box_count, line.box_content_qty)] : []),
    ...line.findings.filter((finding) => finding.effect_qty !== 0).map((finding) => row(finding.box_count, finding.content_qty)),
    ...(line.remainder_qty !== null && !line.findings.some((finding) => finding.effect_qty !== 0 && finding.is_remainder_box) ? [row(1, line.remainder_qty)] : []),
  ]);
  const rejects = found.filter((finding) => finding.effect_qty < 0);
  const reject_boxes = rejects.reduce((sum, finding) => sum + finding.box_count, 0);
  return {
    good_boxes: good_rows.reduce((sum, entry) => sum + entry.box_count, 0) - reject_boxes, reject_boxes, good_rows,
    reject_content_qty: round2(rejects.reduce((sum, finding) => sum + finding.box_count * finding.content_qty, 0)),
    box_difference_qty: round2(differenceQty - found.reduce((sum, finding) => sum + finding.effect_qty, 0)),
  };
}

/** "34 box fisik (34 @ 30, box sisa 10)": the physical boxes of a count with their contents. */
export function countBoxText(lines: readonly { box_content_qty: number; box_count: number; remainder_qty: number | null }[]): string {
  const parts = lines.flatMap((line) => [
    `${formatQuantity(line.box_count)} @ ${formatQuantity(line.box_content_qty)}`,
    ...(line.remainder_qty === null ? [] : [`box sisa ${formatQuantity(line.remainder_qty)}`]),
  ]);
  return `${formatQuantity(lines.reduce((sum, line) => sum + line.box_count, 0))} box fisik (${parts.join(", ")})`;
}

type CorrectableLot = { slug: string; corrections: readonly { kind: string; source_event_slug: string }[] };

/** The receipt of the lot was corrected: nothing is left to check, and its Holds keep only their BA (form-templates BR8). */
export const isReceiptCorrected = (lot: CorrectableLot): boolean =>
  lot.corrections.some((correction) => correction.kind === "RECEIVE" && correction.source_event_slug === lot.slug);

export const isCountableLot = (lot: CorrectableLot & { counted_at: Date | null }): boolean => lot.counted_at === null && !isReceiptCorrected(lot);
