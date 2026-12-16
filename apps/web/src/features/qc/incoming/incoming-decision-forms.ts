import type { QCIncomingDecisionItemInputDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { keepRows, optionalText, round2 } from "../qc-form";

// Form rows of Keputusan Kualitas. The other forms: incoming-forms.ts and incoming-count-forms.ts.
export type DecisionRow = {
  sampling_plan_key?: string;
  // "Ubah standar" (sampling-standard-simplify ui.md): the lot's own version; null or absent follows the dialog choice.
  standard?: string | null;
  standard_reason?: string;
  lot_slug: string;
  expected_lot_version: number;
  include: boolean;
  good_touched: boolean;
  good_qty: number | null;
  reject_qty: number | null;
  reason: string;
  notes: string;
};
// "Keputusan Kualitas": the lot rows, and the dialog version choice ("" = the default) with its reason.
export type DecisionValues = { rows: DecisionRow[]; standard: string; standard_reason: string };

// The plan of a decided lot as the dialog showed it, and the version chosen for it (sampling-standard-simplify BR12, BR13).
export type DecisionPlanChoice = Pick<QCIncomingDecisionItemInputDTO, "sampling_plan_key" | "sampling_standard_slug" | "sampling_reason">;

// Decision: GOOD and REJECT from the HOLD balance; the rest stays HOLD.
export const buildDecisionItems = (
  rows: readonly DecisionRow[],
  planOf: (row: DecisionRow) => DecisionPlanChoice = (row) => ({ sampling_plan_key: row.sampling_plan_key }),
) =>
  keepRows(rows, (row) => row.include, (row): QCIncomingDecisionItemInputDTO => {
    const choice = planOf(row);
    const item: QCIncomingDecisionItemInputDTO = {
      sampling_plan_key: choice.sampling_plan_key,
      lot_slug: row.lot_slug,
      expected_lot_version: row.expected_lot_version,
      good_qty: row.good_qty ?? 0,
      reject_qty: row.reject_qty ?? 0,
    };
    const reason = optionalText(row.reason);
    const notes = optionalText(row.notes);
    // The reject reason field shows only with a REJECT quantity.
    if (reason && item.reject_qty > 0) item.reason = reason;
    if (notes) item.notes = notes;
    if (choice.sampling_standard_slug) {
      item.sampling_standard_slug = choice.sampling_standard_slug;
      // A blank reason stays out: the shared schema then reports "Alasan wajib diisi" at the reason field (AC16).
      const samplingReason = optionalText(choice.sampling_reason);
      if (samplingReason) item.sampling_reason = samplingReason;
    }
    return item;
  });

export const decisionGoodAfterReject = (hold: number, reject: number | null): number =>
  Math.max(round2(hold - Math.max(reject ?? 0, 0)), 0);

export const updateDecisionReject = (row: DecisionRow, hold: number, reject: number | null): DecisionRow => ({
  ...row,
  reject_qty: reject,
  ...(row.good_touched ? {} : { good_qty: decisionGoodAfterReject(hold, reject) }),
});

export const holdAfterDecision = (hold: number, good: number | null, reject: number | null): number =>
  round2(hold - (good ?? 0) - (reject ?? 0));
