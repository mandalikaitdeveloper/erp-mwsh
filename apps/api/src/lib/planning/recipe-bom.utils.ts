import { Prisma } from "@prisma/client";
import type { ResponseRecipeMaterialDTO } from "@erp/shared/forecast/recipe/materials/materials.schema";
import { BadRequestError } from "../errors.js";
import { allocateStock } from "./forecast.stock-allocation.utils.js";
import type { ResponseFGRecipeBOMDTO } from "@erp/shared/forecast/recipe/recipe.schema";
import { quantityInItemUnit, type RatioText } from "@erp/shared/lib/unit-ratio";
import { multiplyRatio, parseRatio } from "../unit-ratio.js";

export type BomAmount = ResponseFGRecipeBOMDTO["safety_stock"];

const MAX_BOM_MAGNITUDE = Number.MAX_SAFE_INTEGER;

/**
 * D07: a product at or below the bound needs up to 22 significant digits (16 whole digits and the 6 recipe
 * decimals). The global Prisma.Decimal keeps 20 and rounds 7,999,992,000,000,000.999999 up to …001 before the
 * floor. This clone keeps every digit until the floor of each line; the global setting stays.
 */
const PreciseDecimal = Prisma.Decimal.clone({ precision: 40 });

const multiplier = (useSize: boolean, size: number | null): number =>
  useSize ? (size ?? 0) : 1;

export const decimalProduct = (
  value: number,
  quantity: string,
  useSize: boolean,
  size: number | null,
): Prisma.Decimal =>
  new PreciseDecimal(value).mul(quantity).mul(multiplier(useSize, size));

// Compare the Decimal itself: toNumber() rounds 9,007,199,254,740,991.01 down to the bound.
const toWireNumber = (value: Prisma.Decimal): number => {
  if (!value.isFinite() || value.abs().gt(MAX_BOM_MAGNITUDE)) {
    throw new BadRequestError("Hasil perhitungan BOM melebihi batas angka yang didukung");
  }
  return value.toNumber();
};

export const convertBomAmount = (
  amount: BomAmount,
  quantity: string,
  useSize: boolean,
  size: number | null,
): BomAmount => {
  if (!amount.available) return amount;
  return { available: true, value: toWireNumber(decimalProduct(Math.round(amount.value), quantity, useSize, size).floor()) };
};

/**
 * Item BOM (S3b-1 BR4, BR7): `value` × the recipe line quantity converted to the component item unit (the shared
 * `quantityInItemUnit`, one path for the recipe report and this read) × the FG size when the line uses it. The product
 * stays an exact fraction until the one division at the end, so 232 ÷ 232 reads 1 and no step rounds or floors. The
 * caller passes the result through `bomDecimalToNumber`, which holds the magnitude guard.
 */
export const itemBomProduct = (value: number, quantity: string, ratio: RatioText, useSize: boolean, size: number | null): Prisma.Decimal => {
  const line = quantityInItemUnit(quantity, ratio);
  const exact = multiplyRatio(multiplyRatio(parseRatio(new PreciseDecimal(Math.round(value)).toFixed()), line), parseRatio(multiplier(useSize, size)));
  return new PreciseDecimal(exact.n.toString()).div(exact.d.toString());
};

export const bomDecimalToNumber = (value: Prisma.Decimal): number => toWireNumber(value);

export type BomLine = { quantity: string; use_size_calc: boolean };
export type BomProjectionMonth = { month: number; year: number; amount: BomAmount };
export type BomFgProjection = {
  history: BomProjectionMonth[];
  forecast: BomProjectionMonth[];
  safety_stock: BomAmount;
};
export type BomConvertedPeriod = { month: number; year: number; known: Prisma.Decimal; complete: boolean };
export type BomConvertedValue = { known: Prisma.Decimal; complete: boolean };
export type BomConvertedAllocation = {
  history: BomConvertedPeriod[];
  monthly: BomConvertedPeriod[];
  safety_stock: BomConvertedValue;
};

const sumLines = (lines: BomLine[], amount: BomAmount, size: number | null, roundInput = true): BomConvertedValue => {
  if (!amount.available) return { known: new Prisma.Decimal(0), complete: false };
  const known = lines.reduce(
    (acc, line) => acc.add(decimalProduct(roundInput ? Math.round(amount.value) : amount.value, line.quantity, line.use_size_calc, size).floor()),
    new Prisma.Decimal(0),
  );
  return { known, complete: true };
};

export const bomPeriodToAmount = (period: BomConvertedPeriod): BomAmount =>
  period.complete
    ? { available: true, value: toWireNumber(period.known) }
    : { available: false, value: null };

export const bomValueToAmount = (value: BomConvertedValue): BomAmount =>
  value.complete
    ? { available: true, value: toWireNumber(value.known) }
    : { available: false, value: null };

export const convertFgAllocation = (
  lines: BomLine[],
  projection: BomFgProjection,
  size: number | null,
): BomConvertedAllocation => {
  return {
    history: projection.history.map((period) => ({
      month: period.month, year: period.year, ...sumLines(lines, period.amount, size, false),
    })),
    monthly: projection.forecast.map((period) => ({
      month: period.month, year: period.year, ...sumLines(lines, period.amount, size),
    })),
    safety_stock: sumLines(lines, projection.safety_stock, size),
  };
};

export type BomTotals = {
  history: BomConvertedPeriod[];
  monthly: BomConvertedPeriod[];
  safety_stock: BomConvertedValue;
  fgIds: Set<string>;
};

export const createBomTotals = (
  historyPeriods: Array<{ month: number; year: number }>,
  monthlyPeriods: Array<{ month: number; year: number }>,
): BomTotals => ({
  history: historyPeriods.map((period) => ({ ...period, known: new Prisma.Decimal(0), complete: true })),
  monthly: monthlyPeriods.map((period) => ({ ...period, known: new Prisma.Decimal(0), complete: true })),
  safety_stock: { known: new Prisma.Decimal(0), complete: true },
  fgIds: new Set<string>(),
});

const addValue = (target: BomConvertedValue, source: BomConvertedValue): void => {
  target.known = target.known.add(source.known);
  target.complete = target.complete && source.complete;
};

export const accumulateBomAllocation = (
  totals: BomTotals,
  fgId: string,
  allocation: BomConvertedAllocation,
): void => {
  totals.fgIds.add(fgId);
  allocation.history.forEach((period, index) => {
    const target = totals.history[index];
    if (target) addValue(target, period);
  });
  allocation.monthly.forEach((period, index) => {
    const target = totals.monthly[index];
    if (target) addValue(target, period);
  });
  addValue(totals.safety_stock, allocation.safety_stock);
};

export const bomTotalsToWire = (totals: BomTotals): ResponseRecipeMaterialDTO["totals"] => ({
  history: totals.history.map((period) => ({
    month: period.month, year: period.year, value: toWireNumber(period.known), complete: period.complete,
  })),
  monthly: totals.monthly.map((period) => ({
    month: period.month, year: period.year, value: toWireNumber(period.known), complete: period.complete,
  })),
  safety_stock: { value: toWireNumber(totals.safety_stock.known), complete: totals.safety_stock.complete },
});

/** Legacy BOM consumes stock once, in chronological order. */
export const allocateBomForecast = (gross: number[], stock: number): number[] =>
  allocateStock(gross, stock, []).final.map(value => Math.round(value));

/** FG Forecast inactive: mean issuance of the last `months` (Window Safety Stock) × FG safety percentage. */
export const calculateBomSafety = (actual: number[], percentage: number, isOthers: boolean, months: number): number => {
  const fraction = percentage > 0 ? percentage / 100 : isOthers ? 0.25 : 0;
  const window = Math.max(1, Math.floor(months));
  const latest = actual.slice(-window);
  return Math.round(latest.reduce((sum, value) => sum + value, 0) / window * fraction);
};


