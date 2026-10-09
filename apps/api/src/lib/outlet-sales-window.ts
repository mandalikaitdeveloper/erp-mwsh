import { periodStamp, readPeriodSnapshot, type OutletSnapshot } from "./outlet-json-storage.js";
import { ownedWeeks, neighborsNeeded, type OwnedWeek } from "./outlet-safety-stock.js";
type OutletSalesRow = OutletSnapshot["rows"][number];

export type PeriodWindow = {
    weeks: OwnedWeek[];
    selected: OutletSnapshot;
    rows: OutletSalesRow[];
    revisions: Array<{ period: string; revision: string | null }>;
    missingPrevious: boolean;
    missingNext: boolean;
};

const shiftMonth = (year: number, month: number, delta: number): { year: number; month: number } => {
    const index = new Date(Date.UTC(year, month - 1 + delta, 1));
    return { year: index.getUTCFullYear(), month: index.getUTCMonth() + 1 };
};

// Loads the selected month, and a neighbor only when an owned week crosses into it. Absent files are reported, never guessed.
export const loadOutletSalesWindow = async (query: { year: number; month: number }): Promise<PeriodWindow | null> => {
    const weeks = ownedWeeks(query.year, query.month);
    const selected = await readPeriodSnapshot("SALES", query.year, query.month);
    if (!selected) return null;
    const needed = neighborsNeeded(weeks, query.year, query.month);
    const previousPeriod = shiftMonth(query.year, query.month, -1);
    const nextPeriod = shiftMonth(query.year, query.month, 1);
    const previous = needed.previous ? await readPeriodSnapshot("SALES", previousPeriod.year, previousPeriod.month) : null;
    const next = needed.next ? await readPeriodSnapshot("SALES", nextPeriod.year, nextPeriod.month) : null;
    const windowStart = weeks[0]?.start ?? "";
    const windowEnd = weeks.at(-1)?.end ?? "";
    const rows = [...selected.rows, ...(previous?.rows ?? []), ...(next?.rows ?? [])]
        .filter((row) => row.date >= windowStart && row.date <= windowEnd);
    return {
        weeks,
        selected,
        rows,
        revisions: [
            { period: periodStamp(query.year, query.month), revision: selected.revision },
            ...(needed.previous ? [{ period: periodStamp(previousPeriod.year, previousPeriod.month), revision: previous?.revision ?? null }] : []),
            ...(needed.next ? [{ period: periodStamp(nextPeriod.year, nextPeriod.month), revision: next?.revision ?? null }] : []),
        ],
        missingPrevious: needed.previous && previous === null,
        missingNext: needed.next && next === null,
    };
};

