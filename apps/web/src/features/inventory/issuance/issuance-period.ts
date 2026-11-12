import { latestClosedPeriod } from "@erp/shared/lib/period-month";

export interface IssuancePeriod {
    year: number;
    month: number;
}

const LIST_RANGE_MONTHS = 7;

const toIndex = ({ year, month }: IssuancePeriod): number => year * 12 + month - 1;

const fromIndex = (index: number): IssuancePeriod => ({ year: Math.floor(index / 12), month: (index % 12) + 1 });

/** Default list filter: the last 7 months, ending at the latest closed period. */
export function defaultListRange(): { start: IssuancePeriod; end: IssuancePeriod } {
    const end = latestClosedPeriod();
    return { start: fromIndex(toIndex(end) - (LIST_RANGE_MONTHS - 1)), end };
}

/** Default period of the Catat and Kunci dialogs: the earlier of the list end filter and the latest closed period. */
export function defaultFormPeriod(endFilter: { year?: number; month?: number }): IssuancePeriod {
    const latest = latestClosedPeriod();
    if (endFilter.year === undefined || endFilter.month === undefined) return latest;
    const end = { year: endFilter.year, month: endFilter.month };
    return toIndex(end) < toIndex(latest) ? end : latest;
}
