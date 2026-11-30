import type { Prisma } from "@prisma/client";

export const RM_SELECT = {
    id: true,
    slug: true,
    barcode: true,
    name: true,
    is_others: true,
    unit: { select: { name: true } },
    forecast_param: {
        select: {
            z_value: true,
            total_need_horizon: true,
            safety_percentage: true,
        },
    },
} as const;

export type SelectedRM = Prisma.RawMaterialGetPayload<{
    select: typeof RM_SELECT;
}>;

export type ForecastRmPeriod = { month: number; year: number };

export type ForecastRmPeriodKey = { rm_id: string; month: number; year: number };

// actual_sales = rm_issuance + bom_usage (BR10). The API always fills both parts.
export type SalesHistoryEntry = {
    month: number;
    year: number;
    actual_sales: number;
    rm_issuance: number;
    bom_usage: number;
};

export type SalesHistory = SalesHistoryEntry[];

export const makeZeroSalesHistory = (months: number): SalesHistory =>
    Array.from({ length: months }, () => ({ month: 0, year: 0, actual_sales: 0, rm_issuance: 0, bom_usage: 0 }));
