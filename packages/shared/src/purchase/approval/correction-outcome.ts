import type { PurchaseApprovalCorrectionFieldDTO, PurchaseApprovalCorrectionOutcomeDTO } from "../../enums.js";
import { UNIT_PRICE_DECIMALS } from "../../lib/unit-price.js";

// Pure outcome rules shared by the API (frozen on resubmit) and the web editor (live state),
// so the creator sees exactly what resubmit will record.

export type CorrectionValue = number | string; // string = YYYY-MM-DD (due_date)
// A PO_ITEM target names an old RM line by `rm_slug` or an item line by `po_item_slug` (S4-1 BR21, ARC decision Q2).
export type CorrectionTarget =
  | { scope: "PO_ITEM"; rm_slug?: string; po_item_slug?: string; field: "ordered_qty" | "unit_price" }
  | { scope: "PAYMENT_TERM"; sort_order: number; field: "percent_of_total" | "due_date" }
  | { scope: "CHARGE"; sort_order: number; field: "fixed_amount" | "percent_value" };
export type CorrectionRowsSnapshot = {
  items: ReadonlyArray<{ rm_slug?: string; po_item_slug?: string; ordered_qty: number; unit_price: number }>;
  payment_terms: ReadonlyArray<{ percent_of_total: number; due_date: string }>; // index = sort_order
  charges: ReadonlyArray<{ charge_type: "PERCENT" | "FIXED"; percent_value: number | null; fixed_amount: number | null }>;
};
export type CurrentCorrectionValue = { kind: "value"; value: CorrectionValue } | { kind: "removed" } | { kind: "not_applicable" };

export const toCorrectionDay = (value: Date | string): string =>
  (typeof value === "string" ? value : value.toISOString()).slice(0, 10);

// Unit prices compare at 4 decimals, every other number at 2.
const correctionScale = (field: PurchaseApprovalCorrectionFieldDTO): number => (field === "unit_price" ? 10 ** UNIT_PRICE_DECIMALS : 100);

export function correctionValuesEqual(field: PurchaseApprovalCorrectionFieldDTO, a: CorrectionValue, b: CorrectionValue): boolean {
  if (field === "due_date") return toCorrectionDay(String(a)) === toCorrectionDay(String(b));
  const scale = correctionScale(field);
  return typeof a === "number" && typeof b === "number" && Math.round(a * scale) === Math.round(b * scale);
}

export function readCurrentCorrectionValue(target: CorrectionTarget, rows: CorrectionRowsSnapshot): CurrentCorrectionValue {
  switch (target.scope) {
    case "PO_ITEM": {
      const item = target.po_item_slug !== undefined
        ? rows.items.find((row) => row.po_item_slug === target.po_item_slug)
        : target.rm_slug !== undefined ? rows.items.find((row) => row.rm_slug === target.rm_slug) : undefined;
      if (!item) return { kind: "removed" };
      return { kind: "value", value: target.field === "ordered_qty" ? item.ordered_qty : item.unit_price };
    }
    case "PAYMENT_TERM": {
      const term = rows.payment_terms[target.sort_order];
      if (!term) return { kind: "removed" };
      return { kind: "value", value: target.field === "percent_of_total" ? term.percent_of_total : toCorrectionDay(term.due_date) };
    }
    case "CHARGE": {
      const charge = rows.charges[target.sort_order];
      if (!charge) return { kind: "removed" };
      if (target.field === "fixed_amount") {
        return charge.charge_type === "FIXED" && charge.fixed_amount !== null ? { kind: "value", value: charge.fixed_amount } : { kind: "not_applicable" };
      }
      return charge.charge_type === "PERCENT" && charge.percent_value !== null ? { kind: "value", value: charge.percent_value } : { kind: "not_applicable" };
    }
  }
}

export function resolveCorrectionOutcome(
  input: { target: CorrectionTarget; previous_value: CorrectionValue; suggested_value: CorrectionValue },
  rows: CorrectionRowsSnapshot,
): { outcome: PurchaseApprovalCorrectionOutcomeDTO; outcome_value: CorrectionValue | null } {
  const current = readCurrentCorrectionValue(input.target, rows);
  if (current.kind === "removed") return { outcome: "REMOVED", outcome_value: null };
  if (current.kind === "not_applicable") return { outcome: "CHANGED", outcome_value: null };
  const field = input.target.field;
  const scale = correctionScale(field);
  const value = typeof current.value === "number" ? Math.round(current.value * scale) / scale : current.value;
  if (correctionValuesEqual(field, value, input.suggested_value)) return { outcome: "APPLIED", outcome_value: value };
  if (correctionValuesEqual(field, value, input.previous_value)) return { outcome: "UNCHANGED", outcome_value: value };
  return { outcome: "CHANGED", outcome_value: value };
}
