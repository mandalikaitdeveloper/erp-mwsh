import { Prisma, type PrismaClient } from "@prisma/client";

/**
 * RM planning eligibility (item master IM3, flow.md#status): an item that is not in Trash, has an
 * active RM role (raw_material_details row with removed_at IS NULL), and has status ACTIVE.
 * NEW_LAUNCHING gets the Prodev Recommendation; DISCONTINUE has no RM Recommendation.
 */
export const RM_PLANNING_ITEM_STATUS = "ACTIVE" as const;

/** A live RM item: not in Trash, active RM role. Detail, history, and notes accept every status. */
export const liveRmItemWhere = (): Prisma.ItemWhereInput => ({
    deleted_at: null,
    rm_detail: { is: { removed_at: null } },
});

/** An RM item that takes part in planning: a live RM item with status ACTIVE. */
export const eligibleRmItemWhere = (): Prisma.ItemWhereInput => ({
    ...liveRmItemWhere(),
    status: RM_PLANNING_ITEM_STATUS,
});

/** The same rule as `eligibleRmItemWhere`, for the raw SQL of the lists. `alias` names the `items` row (a code constant). */
export const eligibleRmItemSql = (alias: string): Prisma.Sql => {
    const row = Prisma.raw(alias);
    return Prisma.sql`${row}.deleted_at IS NULL AND ${row}.status = 'ACTIVE' AND EXISTS (SELECT 1 FROM raw_material_details rd WHERE rd.item_id = ${row}.id AND rd.removed_at IS NULL)`;
};

export const RM_ITEM_SELECT = {
    id: true,
    slug: true,
    sku: true,
    name: true,
    is_others: true,
    unit: { select: { name: true } },
    rm_detail: {
        select: {
            forecast_param: {
                select: {
                    z_value: true,
                    total_need_horizon: true,
                    safety_percentage: true,
                },
            },
        },
    },
} as const;

export type RmItemRow = Prisma.ItemGetPayload<{ select: typeof RM_ITEM_SELECT }>;

/**
 * Flat RM shape the planning code reads. `barcode` is the item SKU (IM1, wire name kept: `rm_code`).
 * The id is the item id, which is also the `rm_id` of every planning table.
 */
export type SelectedRM = {
    id: string;
    slug: string;
    barcode: string;
    name: string;
    is_others: boolean;
    unit: { name: string } | null;
    forecast_param: NonNullable<RmItemRow["rm_detail"]>["forecast_param"] | null;
};

export const toSelectedRm = (item: RmItemRow): SelectedRM => ({
    id: item.id,
    slug: item.slug,
    barcode: item.sku,
    name: item.name,
    is_others: item.is_others,
    unit: item.unit,
    forecast_param: item.rm_detail?.forecast_param ?? null,
});

/** One batch read of RM items in the flat shape (D09). The caller states the eligibility in `where`. */
export const findRmItems = async (
    db: Pick<PrismaClient, "item">,
    where: Prisma.ItemWhereInput,
): Promise<SelectedRM[]> => {
    const rows = await db.item.findMany({ where, select: RM_ITEM_SELECT });
    return rows.map(toSelectedRm);
};

export type ForecastRmPeriod = { month: number; year: number };

export type ForecastRmPeriodKey = { rm_id: string; month: number; year: number };

export type SalesHistoryEntry = {
    month: number;
    year: number;
    actual_sales: number;
};

export type SalesHistory = SalesHistoryEntry[];

export const makeZeroSalesHistory = (months: number): SalesHistory =>
    Array.from({ length: months }, () => ({ month: 0, year: 0, actual_sales: 0 }));
