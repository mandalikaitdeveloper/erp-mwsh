export type ForecastPeriod = { month: number; year: number };

export type ForecastPeriodKey = { fg_id: string; month: number; year: number };

export type SalesHistoryEntry = {
    month: number;
    year: number;
    actual_sales: number;
};

export type SalesHistoryTuple = [
    SalesHistoryEntry,
    SalesHistoryEntry,
    SalesHistoryEntry,
];

export const ZERO_SALES_HISTORY: SalesHistoryTuple = [
    { month: 0, year: 0, actual_sales: 0 },
    { month: 0, year: 0, actual_sales: 0 },
    { month: 0, year: 0, actual_sales: 0 },
];
