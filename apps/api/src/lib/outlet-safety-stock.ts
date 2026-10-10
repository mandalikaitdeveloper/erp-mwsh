import { SAFETY_STOCK_Z_BY_LEVEL } from "@erp/shared/outlet/safety-stock/safety-stock.schema";

// Pure week and safety-stock math. No I/O, no Prisma, no clock: callers pass "today" explicitly.

export const MIN_ACTIVE_WEEKS = 3;

export const matchesSafetyStockSearch = (row: { outlet_code: string; outlet_name: string; product_code: string; product_name: string }, search: string | undefined, summary: boolean): boolean => {
    if (!search) return true;
    const needle = search.toLocaleLowerCase("id-ID");
    const values = summary ? [row.product_code, row.product_name] : [row.outlet_code, row.outlet_name, row.product_code, row.product_name];
    return values.some(value => value.toLocaleLowerCase("id-ID").includes(needle));
};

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


/** Fixed 80% reserve, rounded per outlet × product before summing across outlets. */
export const sumOutletSafetyStock = (
    weeks: readonly OwnedWeek[],
    rows: ReadonlyArray<{ outlet_code: string; product_code: string; date: string; quantity: number }>,
    outletCodes: ReadonlySet<string>,
    productCodes: ReadonlySet<string>,
): Map<string, number> => {
    const z = SAFETY_STOCK_Z_BY_LEVEL[80];
    if (z === undefined) throw new Error("Tabel Z target layanan tidak sinkron dengan kontrak");
    const pairs = new Map<string, { productCode: string; weeks: number[] }>();
    for (const row of rows) {
        if (!outletCodes.has(row.outlet_code) || !productCodes.has(row.product_code)) continue;
        const index = weeks.findIndex(week => row.date >= week.start && row.date <= week.end);
        if (index < 0) continue;
        const key = JSON.stringify([row.outlet_code, row.product_code]);
        const pair = pairs.get(key) ?? { productCode: row.product_code, weeks: weeks.map(() => 0) };
        pair.weeks[index] = (pair.weeks[index] ?? 0) + row.quantity;
        pairs.set(key, pair);
    }
    const totals = new Map<string, number>();
    for (const pair of pairs.values()) {
        const value = (totals.get(pair.productCode) ?? 0) + calculateSafetyStock(pair.weeks, z).safety_stock;
        if (!Number.isSafeInteger(value)) throw new Error("Total Safety Stock Outlet tidak valid");
        totals.set(pair.productCode, value);
    }
    return totals;
};

/**
 * Forecast variant: one total per calendar month (oldest first) per outlet × product,
 * sample SD across those months × Z(service level, default 80%), CEIL per pair before summing.
 * Fewer than two months (or no variation) yields 0.
 */
export const sumOutletSafetyStockMonthly = (
    monthlyRows: ReadonlyArray<ReadonlyArray<{ outlet_code: string; product_code: string; quantity: number }>>,
    outletCodes: ReadonlySet<string>,
    productCodes: ReadonlySet<string>,
    serviceLevel = 80,
): Map<string, number> => {
    const z = SAFETY_STOCK_Z_BY_LEVEL[serviceLevel];
    if (z === undefined) throw new Error("Tabel Z target layanan tidak sinkron dengan kontrak");
    const pairs = new Map<string, { productCode: string; months: number[] }>();
    monthlyRows.forEach((rows, index) => {
        for (const row of rows) {
            if (!outletCodes.has(row.outlet_code) || !productCodes.has(row.product_code)) continue;
            const key = JSON.stringify([row.outlet_code, row.product_code]);
            const pair = pairs.get(key) ?? { productCode: row.product_code, months: monthlyRows.map(() => 0) };
            pair.months[index] = (pair.months[index] ?? 0) + row.quantity;
            pairs.set(key, pair);
        }
    });
    const totals = new Map<string, number>();
    for (const pair of pairs.values()) {
        const safety = pair.months.length < 2 ? 0 : calculateSafetyStock(pair.months, z).safety_stock;
        const value = (totals.get(pair.productCode) ?? 0) + safety;
        if (!Number.isSafeInteger(value)) throw new Error("Total Safety Stock Outlet tidak valid");
        totals.set(pair.productCode, value);
    }
    return totals;
};
