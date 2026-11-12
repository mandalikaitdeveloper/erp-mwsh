import { latestClosedPeriod } from "@erp/shared/lib/period-month";
import { BadRequestError } from "../../../../../lib/errors.js";

// Shared issuance period rules for the FG and RM services and their CSV imports.

// FG and RM issuance accept only closed periods: up to the month before the current
// Asia/Jakarta month (user decision 2026-11-12).
export const assertIssuancePeriodClosed = (year: number, month: number, now: Date = new Date()): void => {
    const latest = latestClosedPeriod(now);
    if (year * 12 + month > latest.year * 12 + latest.month) {
        throw new BadRequestError("Periode hanya boleh sampai bulan lalu", "PERIOD_NOT_CLOSED");
    }
};

// The default list window: seven months that end at the latest closed period.
export const resolveDefaultIssuanceRange = (now: Date = new Date()) => {
    const end = latestClosedPeriod(now);
    const startIndex = end.year * 12 + end.month - 1 - 6;
    return {
        startYear: Math.floor(startIndex / 12),
        startMonth: (startIndex % 12) + 1,
        endYear: end.year,
        endMonth: end.month,
    };
};
