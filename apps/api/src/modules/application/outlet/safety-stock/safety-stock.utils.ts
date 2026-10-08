// Pure week and safety-stock math. No I/O, no Prisma, no clock: callers pass "today" explicitly.

export const MIN_ACTIVE_WEEKS = 3;

export type OwnedWeek = { start: string; end: string };
export type WeekNeighbors = { previous: boolean; next: boolean };
export type WeeklySafetyStock = {
    total_sales: number;
    weekly_average: number;
    standard_deviation: number;
    safety_stock: number;
    buffer_weeks: number | null;
    insufficient_history: boolean;
};

const DAY_MS = 86_400_000;
const THURSDAY = 4;
const isoDate = (time: number): string => new Date(time).toISOString().slice(0, 10);
const monthBounds = (year: number, month: number): { start: string; end: string } => ({
    start: isoDate(Date.UTC(year, month - 1, 1)),
    end: isoDate(Date.UTC(year, month, 0)),
});

// A week (Monday–Sunday) belongs to the month that contains its Thursday. Every day lands in exactly one week.
export const ownedWeeks = (year: number, month: number): OwnedWeek[] => {
    const first = Date.UTC(year, month - 1, 1);
    const last = Date.UTC(year, month, 0);
    const weeks: OwnedWeek[] = [];
    for (let day = first; day <= last; day += DAY_MS) {
        if (new Date(day).getUTCDay() !== THURSDAY) continue;
        const monday = day - 3 * DAY_MS;
        weeks.push({ start: isoDate(monday), end: isoDate(monday + 6 * DAY_MS) });
    }
    return weeks;
};

export const neighborsNeeded = (weeks: readonly OwnedWeek[], year: number, month: number): WeekNeighbors => {
    const bounds = monthBounds(year, month);
    return {
        previous: weeks.some((week) => week.start < bounds.start),
        next: weeks.some((week) => week.end > bounds.end),
    };
};

// Sums only rows that fall inside an owned week; rows outside every week are ignored.
export const weeklyTotals = (
    weeks: readonly OwnedWeek[],
    rows: ReadonlyArray<{ date: string; quantity: number }>,
): number[] => {
    const totals = weeks.map(() => 0);
    for (const row of rows) {
        const index = weeks.findIndex((week) => row.date >= week.start && row.date <= week.end);
        if (index >= 0) totals[index] = (totals[index] ?? 0) + row.quantity;
    }
    return totals;
};

export type WeekIncompleteContext = { year: number; month: number; today: string; missingPrevious: boolean; missingNext: boolean };

export const isWeekIncomplete = (week: OwnedWeek, context: WeekIncompleteContext): boolean => {
    const bounds = monthBounds(context.year, context.month);
    return week.end > context.today
        || (context.missingPrevious && week.start < bounds.start)
        || (context.missingNext && week.end > bounds.end);
};

export const jakartaToday = (now: Date): string =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

// Sample SD (n − 1). Rounding happens only after CEIL, so no intermediate value is truncated.
export const calculateSafetyStock = (weeks: readonly number[], zValue: number): WeeklySafetyStock => {
    const count = weeks.length;
    const totalSales = weeks.reduce((sum, value) => sum + value, 0);
    const weeklyAverage = totalSales / count;
    const variance = weeks.reduce((sum, value) => sum + (value - weeklyAverage) ** 2, 0) / (count - 1);
    const standardDeviation = Math.sqrt(variance);
    const safetyStock = Math.ceil(standardDeviation * zValue);
    return {
        total_sales: totalSales,
        weekly_average: weeklyAverage,
        standard_deviation: standardDeviation,
        safety_stock: safetyStock,
        buffer_weeks: weeklyAverage > 0 ? safetyStock / weeklyAverage : null,
        insufficient_history: weeks.filter((value) => value > 0).length < MIN_ACTIVE_WEEKS,
    };
};

export const summarizeRatio = (totalSales: number, safetyStock: number): { sales_to_stock_ratio: number | null; buffer_percentage: number | null } => ({
    sales_to_stock_ratio: totalSales > 0 && safetyStock > 0 ? totalSales / safetyStock : null,
    buffer_percentage: totalSales > 0 ? (safetyStock / totalSales) * 100 : null,
});
