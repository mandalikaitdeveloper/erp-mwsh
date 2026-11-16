import { Prisma } from "@prisma/client";
import { MAX_PRODEV_MEMBERS } from "@erp/shared/prodev/prodev.fields";

/**
 * A reference FG is a live item with an active FG role that sells: status `ACTIVE` (BR2). `FAVOURITE` is
 * gone and maps to `ACTIVE` (IM3). The filter is on the FG role row (`finish_good_details`).
 */
export const REFERENCE_FG_WHERE = {
    removed_at: null,
    item: { deleted_at: null, status: "ACTIVE" },
} satisfies Prisma.FinishGoodDetailWhereInput;

/** The same reference rule on the item row, for a lookup by slug (BR2). */
export const REFERENCE_ITEM_WHERE = {
    deleted_at: null,
    status: "ACTIVE",
    fg_detail: { is: { removed_at: null } },
} satisfies Prisma.ItemWhereInput;

export const DEFAULT_SALES_HISTORY_MONTHS = 3;

/** The number of months of sales that a Projection copies and a preview shows. */
export const loadSalesHistoryMonths = async (db: Prisma.TransactionClient): Promise<number> => {
    const setting = await db.forecastSetting.findUnique({ where: { id: 1 }, select: { sales_history_months: true } });
    return setting?.sales_history_months ?? DEFAULT_SALES_HISTORY_MONTHS;
};

export type AdoptableFgState = {
    status: string;
    deleted_at: Date | null;
    is_others: boolean;
    /** The FG role row is active (`removed_at IS NULL`). */
    fg_role: boolean;
    /** An RM role row is active. A Prodev member stays FG-only (IM12). */
    rm_role: boolean;
};

/** An item that can join an adopted group: live, non-Others, NEW_LAUNCHING, FG role active, no active RM role (BR25, IM12). */
export const isAdoptableFg = (fg: AdoptableFgState): boolean =>
    fg.status === "NEW_LAUNCHING" && fg.deleted_at === null && !fg.is_others && fg.fg_role && !fg.rm_role;

/**
 * The member rule of BR25 on a loaded group: 1 to 20 members, every one adoptable.
 * The SQL of `adoptableGroupsQuery` states the same rule; both must change together.
 */
export const hasAdoptableMembers = (members: AdoptableFgState[]): boolean =>
    members.length >= 1 && members.length <= MAX_PRODEV_MEMBERS && members.every(isAdoptableFg);

/** The columns of a group member (`finish_good_forecast_params` row) that adoption and the step-2 rows read. */
export const ADOPTED_PARAM_SELECT = {
    fg: {
        select: {
            removed_at: true,
            size: { select: { size: true } },
            item: {
                select: {
                    id: true, slug: true, sku: true, name: true, status: true, deleted_at: true, is_others: true,
                    category: { select: { slug: true, name: true } },
                    rm_detail: { select: { removed_at: true } },
                },
            },
        },
    },
} satisfies Prisma.FinishGoodForecastParamSelect;

export type AdoptedParamRow = Prisma.FinishGoodForecastParamGetPayload<{ select: typeof ADOPTED_PARAM_SELECT }>;

/** An adopted-group member as the step-2 rows and the adoption check read it: `code` is the SKU (IM1). */
export type AdoptedFg = AdoptableFgState & {
    id: string;
    slug: string;
    code: string;
    name: string;
    category: { slug: string; name: string } | null;
    size: { size: number } | null;
};

export const toAdoptedFg = (row: AdoptedParamRow): AdoptedFg => {
    const { item } = row.fg;
    return {
        id: item.id,
        slug: item.slug,
        code: item.sku,
        name: item.name,
        status: item.status,
        deleted_at: item.deleted_at,
        is_others: item.is_others,
        category: item.category,
        size: row.fg.size,
        fg_role: row.fg.removed_at === null,
        rm_role: item.rm_detail !== null && item.rm_detail.removed_at === null,
    };
};

const escapeLike = (text: string): string => text.replace(/[\\%_]/g, (char) => `\\${char}`);

/**
 * Groups that BR25 lets a Projection adopt: no Projection, 1 to 20 members, every member adoptable
 * (an active FG role, no active RM role). Selects `id`, `name`, `member_count`, and `lowest_code` (the
 * lowest SKU of the group). Tagged template only (D04); the search text is a bound parameter with its
 * LIKE wildcards escaped.
 */
export const adoptableGroupsQuery = (search: string | undefined): Prisma.Sql => Prisma.sql`
    SELECT g.id, g.name, COUNT(*)::int AS member_count, (array_agg(f.sku ORDER BY f.sku ASC))[1] AS lowest_code
    FROM forecast_groups g
    JOIN finish_good_forecast_params p ON p.forecast_group_id = g.id
    JOIN items f ON f.id = p.fg_id
    JOIN finish_good_details d ON d.item_id = f.id
    LEFT JOIN raw_material_details r ON r.item_id = f.id AND r.removed_at IS NULL
    WHERE NOT EXISTS (SELECT 1 FROM prodev_projections pp WHERE pp.forecast_group_id = g.id)
    ${search ? Prisma.sql`AND g.name ILIKE ${`%${escapeLike(search)}%`} ESCAPE '\\'` : Prisma.empty}
    GROUP BY g.id, g.name
    HAVING COUNT(*) <= ${MAX_PRODEV_MEMBERS}
       AND COUNT(*) FILTER (
            WHERE f.status = 'NEW_LAUNCHING' AND f.deleted_at IS NULL AND f.is_others = FALSE
              AND d.removed_at IS NULL AND r.item_id IS NULL
       ) = COUNT(*)`;
