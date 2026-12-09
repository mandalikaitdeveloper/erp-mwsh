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

/**
 * An item that RM Recommendation plans (S3b-1, BR1): RM items and FG items with "Rencanakan Pembelian". The forecast
 * parameter row is keyed by `item_id` (one row per item, BR25); the select reads it as a list of at most one row.
 */
export const PLAN_ITEM_SELECT = {
    id: true,
    sku: true,
    name: true,
    type: true,
    is_others: true,
    plan_purchase: true,
    unit: { select: { name: true } },
    rm_forecast_params: {
        select: { z_value: true, total_need_horizon: true, safety_percentage: true },
        take: 1,
    },
} as const;

type PlanItemRow = Prisma.ItemGetPayload<{ select: typeof PLAN_ITEM_SELECT }>;

export type SelectedPlanItem = Omit<PlanItemRow, "rm_forecast_params"> & {
    forecast_param: PlanItemRow["rm_forecast_params"][number] | null;
};

export const toSelectedPlanItem = ({ rm_forecast_params, ...item }: PlanItemRow): SelectedPlanItem => ({
    ...item,
    forecast_param: rm_forecast_params[0] ?? null,
});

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
