import type { Prisma, PrismaClient } from "@prisma/client";

/**
 * FG forecast eligibility (item master IM3, flow.md#status): an item that is not in Trash, has an
 * active FG role (finish_good_details row with removed_at IS NULL), and has status ACTIVE.
 * NEW_LAUNCHING is forecast by Prodev; DISCONTINUE has no forecast.
 */
export const FORECAST_ELIGIBLE_ITEM_STATUS = "ACTIVE" as const;

export const isEligibleForecastItem = (item: {
    status: string;
    deleted_at: Date | null;
    fg_role: boolean;
}): boolean => item.deleted_at === null && item.fg_role && item.status === FORECAST_ELIGIBLE_ITEM_STATUS;

/** Prisma filter of an eligible FG item. Callers add `is_others`, `slug`, or ids on top. */
export const eligibleFgItemWhere = (): Prisma.ItemWhereInput => ({
    deleted_at: null,
    status: FORECAST_ELIGIBLE_ITEM_STATUS,
    fg_detail: { is: { removed_at: null } },
});

export const FG_ITEM_SELECT = {
    id: true,
    slug: true,
    sku: true,
    name: true,
    category: { select: { name: true } },
    unit: { select: { name: true } },
    fg_detail: {
        select: {
            size: { select: { size: true } },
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
        },
    },
} as const;

/**
 * Plan N1: kept for modules that have not moved yet (recipe T12, rm T13, discontinue T14). Each of
 * them removes its import when it moves; T20 deletes both names. Do not use them in new code.
 */
export const FORECAST_ELIGIBLE_FG_STATUSES = [FORECAST_ELIGIBLE_ITEM_STATUS] as const;
export const FG_SELECT = FG_ITEM_SELECT;

type FgItemRow =Prisma.ItemGetPayload<{ select: typeof FG_ITEM_SELECT }>;

/** Flat FG shape the forecast engines read. `code` is the item SKU (wire name kept, IM1). */
export type SelectedFG = {
    id: string;
    slug: string;
    code: string;
    name: string;
    category: { name: string } | null;
    size: { size: number } | null;
    unit: { name: string } | null;
    forecast_param: NonNullable<FgItemRow["fg_detail"]>["forecast_param"] | null;
};

export const toSelectedFg = (item: FgItemRow): SelectedFG => ({
    id: item.id,
    slug: item.slug,
    code: item.sku,
    name: item.name,
    category: item.category,
    size: item.fg_detail?.size ?? null,
    unit: item.unit,
    forecast_param: item.fg_detail?.forecast_param ?? null,
});

/** One batch read of FG items in the flat shape (D09). */
export const findFgItems = async (
    db: Pick<PrismaClient, "item">,
    where: Prisma.ItemWhereInput,
): Promise<SelectedFG[]> => {
    const rows = await db.item.findMany({ where, select: FG_ITEM_SELECT });
    return rows.map(toSelectedFg);
};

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
