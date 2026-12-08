import type { Prisma } from "@prisma/client";

export const FORECAST_ELIGIBLE_FG_STATUSES = ["ACTIVE", "FAVOURITE"] as const;

/** The one status of a live FG item in the forecast (S8 BR1). */
export const FORECAST_ELIGIBLE_ITEM_STATUS = "ACTIVE" as const;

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

const ITEM_FORECAST_PARAM_SELECT = {
    z_value: true,
    lead_time: true,
    safety_percentage: true,
    distribution_percentage: true,
    reference_distribution_percentage: true,
    forecast_role: true,
    forecast_group: { select: { id: true, name: true } },
} as const;

/**
 * FG item select of the S8 readers and the run. The parameter row is keyed by `item_id` (unique), but Prisma models the
 * composite relation as a list, so `toSelectedItem` reads the one row as `forecast_param`.
 */
export const ITEM_SELECT = {
    id: true,
    sku: true,
    name: true,
    category: { select: { name: true } },
    size: { select: { size: true } },
    unit: { select: { name: true } },
    forecast_params: { select: ITEM_FORECAST_PARAM_SELECT, take: 1 },
} as const;

type SelectedItemRow = Prisma.ItemGetPayload<{ select: typeof ITEM_SELECT }>;

export type SelectedItem = Omit<SelectedItemRow, "forecast_params"> & {
    forecast_param: SelectedItemRow["forecast_params"][number] | null;
};

export const toSelectedItem = ({ forecast_params, ...item }: SelectedItemRow): SelectedItem => ({
    ...item,
    forecast_param: forecast_params[0] ?? null,
});

export type ForecastPeriod = { month: number; year: number };

export type ForecastPeriodKey = { item_id: string; month: number; year: number };

export type SalesHistoryEntry = {
    month: number;
    year: number;
    actual_sales: number;
};

export type SalesHistory = SalesHistoryEntry[];

export const makeZeroSalesHistory = (months: number): SalesHistory =>
    Array.from({ length: months }, () => ({ month: 0, year: 0, actual_sales: 0 }));
