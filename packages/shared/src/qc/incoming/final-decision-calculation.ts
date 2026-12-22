import type { QCCountOutcomeDTO, QCDecisionResultDTO } from "../../enums.js";
import { startDecisionQuantities, type DecisionLot } from "./decision-calculation.js";

// The checks of a lot and the result of its final decision (docs/modules/qc/final-decision/data.md → Calculation rules).
// Pure functions: the form and the API call the same ones. They calculate with scaled integers, never with floats (D07).

/** Highest number of "Cek ulang" per lot and per check (BR5, BR12). */
export const QC_MAX_RECHECKS = 3;

export type CheckStep = "OPEN" | "HOLD" | "DONE";
/** The two checks run in any order. `final` is READY when both are done (BR28). */
export type LotSteps = { count: CheckStep; quality: CheckStep; final: "WAITING" | "READY" | "DONE" };
export type StagedLot = {
  counted_at: Date | string | null;
  /** The undecided quantity. */
  hold_qty: number;
  /** From the oldest to the newest. */
  counts: readonly { outcome: QCCountOutcomeDTO; reversed: boolean }[];
  decisions: readonly { result: QCDecisionResultDTO; reversed: boolean }[];
};

/** What is left to do on a lot. A corrected row does not count. A lot without an undecided quantity has no quality check left. */
export function lotSteps(lot: StagedLot): LotSteps {
  const newestCount = lot.counts.filter((count) => !count.reversed).at(-1)?.outcome;
  const count = lot.counted_at !== null ? "DONE" : newestCount === "HOLD" ? "HOLD" : "OPEN";
  if (lot.hold_qty <= 0) return { count, quality: "DONE", final: "DONE" };
  const newest = lot.decisions.filter((decision) => !decision.reversed).at(-1)?.result;
  const quality = newest === "HOLD" ? "HOLD" : newest === "RELEASED" ? "DONE" : "OPEN";
  return { count, quality, final: count === "DONE" && quality === "DONE" ? "READY" : "WAITING" };
}

/**
 * The supplier batch of a lot can change while the lot has an undecided quantity (data.md I15, BR44). A final decision, a
 * REJECT_LOT, and a receipt correction set it to 0; a corrected final decision gives it back. The trigger qc_lots_closed_batch_guard
 * and the service apply the same rule.
 */
export const isLotBatchOpen = (lot: Pick<StagedLot, "hold_qty">): boolean => lot.hold_qty > 0;

type OrderedCheck<T> = { reversed: boolean; full_inspection?: T | null | undefined } & ({ result: QCDecisionResultDTO } | { outcome: QCCountOutcomeDTO });

/**
 * The order of "Sortir 100%" or "Hitung 100%" that waits for its result (full-inspection BR5): the newest check that is not corrected is
 * a HOLD with an order. Null when nothing waits. The caller passes the checks of one kind, from the oldest to the newest.
 */
export function openFullInspection<T>(checks: readonly OrderedCheck<T>[]): T | null {
  const newest = checks.filter((check) => !check.reversed).at(-1);
  if (!newest || ("result" in newest ? newest.result : newest.outcome) !== "HOLD") return null;
  return newest.full_inspection ?? null;
}

type CheckRow = { result: QCCountOutcomeDTO | QCDecisionResultDTO; reversed: boolean };
export const openRechecks = (checks: readonly CheckRow[]): number => checks.filter((check) => check.result === "RECHECK" && !check.reversed).length;
export const rechecksLeft = (checks: readonly CheckRow[]): number => Math.max(0, QC_MAX_RECHECKS - openRechecks(checks));

const toHundredths = (value: number): number => Math.round(value * 100);
const fromHundredths = (value: number): number => value / 100;

/**
 * BR3: the shortage of the count. A surplus has none. The caller passes the accepted quantity without subtracting the special-test
 * Goods Issues: destroyed units are no count difference (special-test BR22, AC31).
 */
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
