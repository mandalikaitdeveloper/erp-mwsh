import type { QCCountOutcomeDTO, QCDecisionResultDTO } from "../../enums.js";
import { startDecisionQuantities, type DecisionLot } from "./decision-calculation.js";

// The three steps of a lot and the result of its final decision (docs/modules/qc/final-decision/data.md → Calculation rules).
// Pure functions: the form and the API call the same ones. They calculate with scaled integers, never with floats (D07).

/** Highest number of "Cek ulang" per lot and per check (BR5, BR12). */
export const QC_MAX_RECHECKS = 3;

export type LotStage = "COUNT" | "COUNT_HOLD" | "QUALITY" | "QUALITY_HOLD" | "FINAL" | "DONE";
export type StagedLot = {
  counted_at: Date | string | null;
  /** The undecided quantity. */
  hold_qty: number;
  /** From the oldest to the newest. */
  counts: readonly { outcome: QCCountOutcomeDTO; reversed: boolean }[];
  decisions: readonly { result: QCDecisionResultDTO; reversed: boolean }[];
};

/** The next step of a lot. A corrected row does not count. */
export function lotStage(lot: StagedLot): LotStage {
  if (lot.counted_at === null) return lot.counts.filter((count) => !count.reversed).at(-1)?.outcome === "HOLD" ? "COUNT_HOLD" : "COUNT";
  if (lot.hold_qty <= 0) return "DONE";
  const newest = lot.decisions.filter((decision) => !decision.reversed).at(-1)?.result;
  if (newest === "HOLD") return "QUALITY_HOLD";
  return newest === "RELEASED" ? "FINAL" : "QUALITY";
}

type CheckRow = { result: QCCountOutcomeDTO | QCDecisionResultDTO; reversed: boolean };
export const openRechecks = (checks: readonly CheckRow[]): number => checks.filter((check) => check.result === "RECHECK" && !check.reversed).length;
export const rechecksLeft = (checks: readonly CheckRow[]): number => Math.max(0, QC_MAX_RECHECKS - openRechecks(checks));

const toHundredths = (value: number): number => Math.round(value * 100);
const fromHundredths = (value: number): number => value / 100;

/** BR3: the shortage of the count. A surplus has none. */
export const rejectedByCount = (receivedQty: number, countedQty: number): number => Math.max(0, fromHundredths(toHundredths(receivedQty) - toHundredths(countedQty)));

export type FinalDecisionSummary = {
  /** Card 1 (BR15). */
  good_qty: number;
  reject_quantity_qty: number;
  reject_quality_qty: number;
  /** Card 2 and the totals (BR16, BR17). Total Good is below 0 when the samples are above Good; the caller refuses that (BR18). */
  sample_qty: number;
  total_good_qty: number;
  total_reject_qty: number;
};

export function summarizeFinalDecision({ received_qty, lot, samples }: { received_qty: number; lot: DecisionLot; samples: readonly number[] }): FinalDecisionSummary {
  const { good_qty, reject_qty } = startDecisionQuantities(lot);
  const reject_quantity_qty = rejectedByCount(received_qty, lot.lot_qty);
  const sample = samples.reduce((sum, qty) => sum + toHundredths(qty), 0);
  return {
    good_qty, reject_quantity_qty, reject_quality_qty: reject_qty,
    sample_qty: fromHundredths(sample),
    total_good_qty: fromHundredths(toHundredths(good_qty) - sample),
    total_reject_qty: fromHundredths(toHundredths(reject_quantity_qty) + toHundredths(reject_qty) + sample),
  };
}
