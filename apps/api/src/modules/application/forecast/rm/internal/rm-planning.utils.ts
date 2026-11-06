import { Prisma } from "@prisma/client";
import type { RmPlanningGroupDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import { bomDecimalToNumber } from "../../../../../lib/planning/recipe-bom.utils.js";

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
    totalNeed: total.toNumber(),
    twoMonths: sum(effective.slice(0, 2)).toNumber(),
    recommendation: recommendation.toNumber(),
  };
};

/**
 * BR12: the same calculation for an RM of a valid anchor group. The sums answer 400 above the BOM
 * magnitude. An RM outside a group keeps `calculatePlanning` unchanged (AC8).
 */
export const calculateGroupPlanning = (
  ...[source, overrides, horizon, safety, stock, openPo, exactSource]: [
    ...Parameters<typeof calculatePlanning>,
    /** Unrounded per-month source (anchor stock-unit need); totals sum these and round once (review F5). */
    exactSource?: number[],
  ]
): PlanningCalculation => {
  const display = calculatePlanning(source, overrides, horizon, safety, stock, openPo);
  const totals = exactSource
    ? calculatePlanning(exactSource, overrides, horizon, safety, stock, openPo)
    : display;
  const round = (value: number) => new Prisma.Decimal(value).toDecimalPlaces(2).toNumber();
  const result: PlanningCalculation = {
    effective: display.effective,
    totalNeed: exactSource ? round(totals.totalNeed) : totals.totalNeed,
    twoMonths: exactSource ? round(totals.twoMonths) : totals.twoMonths,
    recommendation: exactSource ? round(totals.recommendation) : totals.recommendation,
  };
  [...result.effective, result.totalNeed, result.twoMonths, result.recommendation]
    .forEach((value) => bomDecimalToNumber(new Prisma.Decimal(value)));
  return result;
};

export type PreferredSupplierGroupRow = {
  is_fragrance: boolean;
  source: "LOCAL" | "IMPORT";
};

/** RM category whose RM plan in FFO when they have no preferred supplier. */
export const FRAGRANCE_OIL_CATEGORY_SLUG = "fragrance-oil";

/**
 * Default group for an RM with no preferred supplier at all: Fragrance Oil
 * RM go to FFO, every other RM to FP Import.
 */
export const resolveFallbackPlanningGroup = (
  categorySlug: string | null | undefined,
): RmPlanningGroupDTO =>
  categorySlug === FRAGRANCE_OIL_CATEGORY_SLUG ? "FFO" : "FP_IMPORT";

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
