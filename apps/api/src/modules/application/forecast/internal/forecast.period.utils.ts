import { Prisma } from "@prisma/client";
import { isForecastPeriodRangeValid, FORECAST_PERIOD_RANGE_ERROR } from "@erp/shared/forecast/forecast-period";
import { BadRequestError } from "../../../../lib/errors.js";
import type { ForecastPeriod, ForecastPeriodKey } from "./forecast.types.shared.js";

export const assertForecastPeriodRange = (year: number, month: number, horizon: number): void => {
    if (!isForecastPeriodRangeValid(year, month, horizon)) {
        throw new BadRequestError(FORECAST_PERIOD_RANGE_ERROR);
    }
};

export const monthDate = (year: number, month: number) =>
    new Date(Date.UTC(year, month - 1, 1));

export const shiftMonth = (
    year: number,
    month: number,
    delta: number,
): ForecastPeriod => {
    const d = new Date(Date.UTC(year, month - 1 + delta, 1));
    return { month: d.getUTCMonth() + 1, year: d.getUTCFullYear() };
};

export const periodForward = (
    month: number,
    year: number,
): Prisma.ForecastWhereInput => ({
    OR: [{ year: { gt: year } }, { year, month: { gte: month } }],
});

export const resettablePeriod = (
    month: number,
    year: number,
): Prisma.ForecastWhereInput => ({
    status: { not: "FINALIZED" },
    ...periodForward(month, year),
});

export const buildForecastKeyWhere = (
    keys: ForecastPeriodKey[],
): Prisma.ForecastWhereInput => ({
    OR: keys.map(({ item_id, month, year }) => ({ item_id, month, year })),
});

export const buildSafetyStockResetWhere = (
    keys: ForecastPeriodKey[],
): Prisma.FGSafetyStockWhereInput => {
    const itemIdsByPeriod = new Map<
        string,
        { month: number; year: number; item_ids: string[] }
    >();
    for (const key of keys) {
        const periodKey = `${key.year}-${key.month}`;
        const period = itemIdsByPeriod.get(periodKey) ?? {
            month: key.month,
            year: key.year,
            item_ids: [],
        };
        period.item_ids.push(key.item_id);
        itemIdsByPeriod.set(periodKey, period);
    }
    return {
        OR: [...itemIdsByPeriod.values()].map(({ month, year, item_ids }) => ({
            month,
            year,
            item_id: { in: item_ids },
        })),
    };
};
