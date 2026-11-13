import { Prisma } from "@prisma/client";
import { bomDecimalToNumber } from "../../../../../lib/planning/recipe-bom.utils.js";

const ZERO = new Prisma.Decimal(0);

export type CoverMemberNeedInput = {
    /** Member RM need per month (RM unit), after FG stock allocation and any member override. */
    monthlyNeed: Prisma.Decimal[];
    /** Member RM safety (RM unit). */
    safety: Prisma.Decimal;
    /** Member RM stock plus the total outstanding open PO (RM unit). */
    available: Prisma.Decimal;
    /** Member effective horizon in months. */
    horizon: number;
    /** Member RM units per one anchor unit. */
    yieldPerUnit: Prisma.Decimal;
};

export type CoverMemberNeedResult = {
    uncoveredMonthly: Prisma.Decimal[];
    uncoveredSafety: Prisma.Decimal;
    sheetsMonthly: Prisma.Decimal[];
    safetySheets: Prisma.Decimal;
};

/**
 * BR8: member stock and open PO cover, in order, the months of the member horizon,
 * then the member safety, then the later months. Anchor sheets = uncovered ÷ yield.
 * No rounding between steps.
 */
export const coverMemberNeed = (input: CoverMemberNeedInput): CoverMemberNeedResult => {
    let remaining = Prisma.Decimal.max(ZERO, input.available);
    const take = (need: Prisma.Decimal): Prisma.Decimal => {
        const covered = Prisma.Decimal.min(remaining, Prisma.Decimal.max(ZERO, need));
        remaining = remaining.sub(covered);
        return Prisma.Decimal.max(ZERO, need).sub(covered);
    };

    const uncoveredMonthly = input.monthlyNeed.map(() => ZERO);
    input.monthlyNeed.forEach((need, index) => {
        if (index < input.horizon) uncoveredMonthly[index] = take(need);
    });
    const uncoveredSafety = take(input.safety);
    input.monthlyNeed.forEach((need, index) => {
        if (index >= input.horizon) uncoveredMonthly[index] = take(need);
    });

    return {
        uncoveredMonthly,
        uncoveredSafety,
        sheetsMonthly: uncoveredMonthly.map((value) => value.div(input.yieldPerUnit)),
        safetySheets: uncoveredSafety.div(input.yieldPerUnit),
    };
};

export type ConvertedSheets = { sheets: number; packs: number; stockUnit: number };

/**
 * Wire values of an anchor quantity: sheets and packs rounded to 2 decimals, the stock-unit
 * need rounded to 2 decimals (the scale of `RMNeedOverride.quantity`). Every unrounded value
 * passes the BOM magnitude guard first (BR12), so an overflow answers 400.
 */
export const convertSheets = (
    sheets: Prisma.Decimal,
    group: { stockPerAnchorUnit: Prisma.Decimal; unitsPerPack: number },
): ConvertedSheets => {
    const packs = sheets.div(group.unitsPerPack);
    const stockUnit = sheets.mul(group.stockPerAnchorUnit);
    bomDecimalToNumber(sheets);
    bomDecimalToNumber(packs);
    bomDecimalToNumber(stockUnit);
    return {
        sheets: sheets.toDecimalPlaces(2).toNumber(),
        packs: packs.toDecimalPlaces(2).toNumber(),
        stockUnit: stockUnit.toDecimalPlaces(2).toNumber(),
    };
};

export type WholeAnchorUnits = { sheets: number; final: number };

/**
 * BR19: member Final = ROUNDUP(Base ÷ yield) × yield, in member RM units, rounded up to 2 decimals
 * (the Work Order scale), so a decimal yield never saves less than the whole sheets. `sheets` counts
 * the whole anchor units. Base 0 gives 0. Both values pass the BOM magnitude guard (BR12).
 */
export const roundUpToWholeAnchorUnits = (base: Prisma.Decimal, yieldPerUnit: Prisma.Decimal): WholeAnchorUnits => {
    const sheets = Prisma.Decimal.max(ZERO, base).div(yieldPerUnit).ceil();
    const final = sheets.mul(yieldPerUnit).toDecimalPlaces(2, Prisma.Decimal.ROUND_UP);
    return { sheets: bomDecimalToNumber(sheets), final: bomDecimalToNumber(final) };
};

export type FgStockEquivalentInput = { fgStock: Prisma.Decimal; lineMultiplier: Prisma.Decimal; yieldPerUnit: Prisma.Decimal };

/** AC9: Σ (member FG stock × recipe multiplier of the member RM line) ÷ yield, in sheets. */
export const fgStockEquivalentSheets = (members: FgStockEquivalentInput[]): Prisma.Decimal =>
    members.reduce((total, member) => total.add(member.fgStock.mul(member.lineMultiplier).div(member.yieldPerUnit)), ZERO);

/**
 * Anchor coverage in months: anchor stock ÷ mean monthly anchor need, both in the stock unit. The
 * caller passes the effective need (overrides and non-member need included) over the effective
 * horizon. Null when the mean is 0.
 */
export const anchorCoverageMonths = (stockSheets: Prisma.Decimal, monthlySheets: Prisma.Decimal[]): number | null => {
    if (monthlySheets.length === 0) return null;
    const mean = monthlySheets.reduce((total, value) => total.add(value), ZERO).div(monthlySheets.length);
    if (mean.lte(0)) return null;
    return stockSheets.div(mean).toDecimalPlaces(2).toNumber();
};
