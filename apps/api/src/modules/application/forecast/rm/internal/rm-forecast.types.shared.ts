import type { Prisma } from "@prisma/client";

export const RM_SELECT = {
    id: true,
    slug: true,
    barcode: true,
    name: true,
    forecast_param: { select: { z_value: true } },
} as const;

export type SelectedRM = Prisma.RawMaterialGetPayload<{
    select: typeof RM_SELECT;
}>;

export type ForecastRmPeriod = { month: number; year: number };

export type ForecastRmPeriodKey = { rm_id: string; month: number; year: number };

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

export type RecipeExplosionRow = {
    forecast_needed: number;
    source_fg_count: number;
};

export const ZERO_RECIPE_EXPLOSION: RecipeExplosionRow = {
    forecast_needed: 0,
    source_fg_count: 0,
};
