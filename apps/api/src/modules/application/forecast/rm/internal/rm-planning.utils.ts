import { Prisma } from "@prisma/client";
import type { RmPlanningGroupDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import { bomDecimalToNumber } from "../../recipe/recipe-bom.utils.js";

export type PlanningCalculation = {
  effective: number[];
  totalNeed: number;
  twoMonths: number;
  recommendation: number;
};

const sum = (values: number[]): Prisma.Decimal =>
  values.reduce((total, value) => total.add(value), new Prisma.Decimal(0));

/**
 * Overlay effective planning values on top of a mode-specific monthly source.
 * `overrides[index]` wins when present (0 is a valid present override); the
 * two-month comparison is always the first two selected-period months, while
 * Total Need follows the PIC effective horizon. Safety is added once.
 */
export const calculatePlanning = (
  source: number[],
  overrides: Array<number | null>,
  horizon: number,
  safety: number,
  stock: number,
  openPo: number,
): PlanningCalculation => {
  const effective = source.map((value, index) => overrides[index] ?? value);
  const total = sum(effective.slice(0, horizon));
  const recommendation = Prisma.Decimal.max(
    0,
    total.add(safety).sub(stock).sub(openPo),
  );
  return {
    effective,
    // BR12: the sums are guarded at the response boundary; the Decimal stays exact until here.
    totalNeed: bomDecimalToNumber(total),
    twoMonths: bomDecimalToNumber(sum(effective.slice(0, 2))),
    recommendation: bomDecimalToNumber(recommendation),
  };
};

export type PreferredSupplierGroupRow = {
  is_fragrance: boolean;
  source: "LOCAL" | "IMPORT";
};

/**
 * FFO / FP Import / FP Local follow supplier priority: exactly one valid
 * preferred supplier must exist, otherwise the group is unresolved.
 */
export const resolvePlanningGroup = (
  preferred: PreferredSupplierGroupRow[],
): RmPlanningGroupDTO | null => {
  if (preferred.length !== 1) return null;
  const supplier = preferred[0];
  if (!supplier) return null;
  return supplier.is_fragrance
    ? "FFO"
    : supplier.source === "IMPORT"
      ? "FP_IMPORT"
      : "FP_LOCAL";
};
