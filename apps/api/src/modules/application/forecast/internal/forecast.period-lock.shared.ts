import { Prisma } from "@prisma/client";
import type { ForecastPeriod } from "./forecast.types.shared.js";

/**
 * Transaction-scoped per-month lock for the Forecast FG finalized-period freeze.
 *
 * Finalize/unfinalize take the EXCLUSIVE lock on their month and block every
 * writer until commit. Writers (run chunk, Percentage run, Others manual edit)
 * take SHARED locks on every month they may touch, so they run concurrently
 * with each other but serialize against finalize/unfinalize. Locks are always
 * acquired in ascending month order to avoid deadlocks. No table is added.
 */
const LOCK_NAMESPACE = "forecast_fg_period";

export const forecastMonthLockKey = (period: ForecastPeriod): number => period.year * 12 + period.month - 1;

const sortedUniqueKeys = (periods: ForecastPeriod[]): number[] =>
    [...new Set(periods.map(forecastMonthLockKey))].sort((a, b) => a - b);

/** Finalize/unfinalize: blocks every writer of this month until commit. */
export const lockForecastMonthsExclusive = async (
    tx: Prisma.TransactionClient,
    period: ForecastPeriod,
): Promise<void> => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${LOCK_NAMESPACE}), ${forecastMonthLockKey(period)}::int)::text AS locked`;
};

/** Writers: concurrent with each other, serialized against finalize/unfinalize. */
export const lockForecastMonthsShared = async (
    tx: Prisma.TransactionClient,
    periods: ForecastPeriod[],
): Promise<void> => {
    for (const key of sortedUniqueKeys(periods)) {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock_shared(hashtext(${LOCK_NAMESPACE}), ${key}::int)::text AS locked`;
    }
};

/** Months (as `year|month`) with at least one FINALIZED row captured for the given tab scope. */
export const findFrozenMonths = async (
    tx: Pick<Prisma.TransactionClient, "$queryRaw">,
    periods: ForecastPeriod[],
    isOthers: boolean,
): Promise<Set<string>> => {
    if (periods.length === 0) return new Set();
    const rows = await tx.$queryRaw<Array<{ year: number; month: number }>>`
        SELECT DISTINCT year, month FROM "forecasts"
        WHERE status = 'FINALIZED' AND is_others_snapshot = ${isOthers}
          AND (${Prisma.join(
              periods.map((period) => Prisma.sql`(year = ${period.year} AND month = ${period.month})`),
              " OR ",
          )})
    `;
    return new Set(rows.map((row) => `${row.year}|${row.month}`));
};

/**
 * Months (as `year|month`) with at least one FINALIZED item row for the tab scope (S8 BR5). A FINALIZED row with
 * only `fg_id` never freezes a month of an item run.
 */
export const findFrozenItemMonths = async (
    tx: Pick<Prisma.TransactionClient, "$queryRaw">,
    periods: ForecastPeriod[],
    isOthers: boolean,
): Promise<Set<string>> => {
    if (periods.length === 0) return new Set();
    const rows = await tx.$queryRaw<Array<{ year: number; month: number }>>`
        SELECT DISTINCT year, month FROM "forecasts"
        WHERE status = 'FINALIZED' AND is_others_snapshot = ${isOthers} AND item_id IS NOT NULL
          AND (${Prisma.join(
              periods.map((period) => Prisma.sql`(year = ${period.year} AND month = ${period.month})`),
              " OR ",
          )})
    `;
    return new Set(rows.map((row) => `${row.year}|${row.month}`));
};
