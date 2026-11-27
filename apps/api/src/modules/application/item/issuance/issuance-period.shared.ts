import { latestClosedPeriod, shiftYearMonth } from "@erp/shared/lib/period-month";
import { BadRequestError } from "../../../../lib/errors.js";

// Period rules of item issuance. A copy of the current issuance helper: the item module imports
// no other feature (A02), and the current code stays unchanged (BR18).

// Save, lock, entry, and import accept only a closed period: up to the month before the current
// Asia/Jakarta month (BR4).
export const assertIssuancePeriodClosed = (year: number, month: number, now: Date = new Date()): void => {
    const latest = latestClosedPeriod(now);
    if (year * 12 + month > latest.year * 12 + latest.month) {
        throw new BadRequestError("Periode hanya boleh sampai bulan lalu", "PERIOD_NOT_CLOSED");
    }
};

export type IssuanceRange = { startYear: number; startMonth: number; endYear: number; endMonth: number };

// The default list window: seven months that end at the latest closed period.
export const resolveDefaultIssuanceRange = (now: Date = new Date()): IssuanceRange => {
    const end = latestClosedPeriod(now);
    const start = shiftYearMonth(end, -6);
    return { startYear: start.year, startMonth: start.month, endYear: end.year, endMonth: end.month };
};

type RangeQuery = { start_year?: number; start_month?: number; end_year?: number; end_month?: number };

// A year without a month covers the whole year, as the current list does.
export const resolveListPeriodRange = (query: RangeQuery, now: Date = new Date()): IssuanceRange => {
    const fallback = resolveDefaultIssuanceRange(now);
    return {
        startYear: query.start_year ?? fallback.startYear,
        startMonth: query.start_month ?? (query.start_year ? 1 : fallback.startMonth),
        endYear: query.end_year ?? fallback.endYear,
        endMonth: query.end_month ?? (query.end_year ? 12 : fallback.endMonth),
    };
};
