import type { Prisma } from "@prisma/client";

export const FORECAST_ELIGIBLE_FG_STATUSES = ["ACTIVE", "FAVOURITE"] as const;

export const FG_SELECT = {
    id: true,
    slug: true,
    code: true,
    name: true,
    category: { select: { name: true } },
    size: { select: { size: true } },
    unit: { select: { name: true } },
    forecast_param: {
        select: {
            z_value: true,
            lead_time: true,
            safety_percentage: true,
            distribution_percentage: true,
            reference_distribution_percentage: true,
            forecast_role: true,
            forecast_group: { select: { id: true, name: true } },
        },
    },
} as const;

export type SelectedFG = Prisma.FinishGoodGetPayload<{
    select: typeof FG_SELECT;
}>;

export type ForecastPeriod = { month: number; year: number };

export type ForecastPeriodKey = { fg_id: string; month: number; year: number };

export type SalesHistoryEntry = {
    month: number;
    year: number;
    actual_sales: number;
};

export type SalesHistory = SalesHistoryEntry[];

export const makeZeroSalesHistory = (months: number): SalesHistory =>
    Array.from({ length: months }, () => ({ month: 0, year: 0, actual_sales: 0 }));
