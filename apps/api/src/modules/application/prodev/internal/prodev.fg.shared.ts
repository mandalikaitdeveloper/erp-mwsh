import { Prisma } from "@prisma/client";
import { MAX_PRODEV_MEMBERS } from "@erp/shared/prodev/prodev.fields";
import { escapeLike } from "../../../../lib/sql-like.js";

/** A reference FG is a live FG that sells (BR2). */
export const REFERENCE_FG_WHERE = {
    deleted_at: null,
    status: { in: ["ACTIVE", "FAVOURITE"] },
} satisfies Prisma.FinishGoodWhereInput;

/**
 * S8 N3: a forecast parameter row keys either an old FG (`fg_id`) or an item (`item_id`). Prodev reads old rows only,
 * so every param list adds `item_id: null`; this helper narrows the nullable `fg` relation for the type checker.
 * An adoptable group holds old FG only: a group with an item member is not adoptable (the SQL below, BR5).
 */
export const withFinishGood = <T extends { fg: object | null }>(rows: T[]): Array<T & { fg: NonNullable<T["fg"]> }> =>
    rows.flatMap((row) => (row.fg === null ? [] : [{ ...row, fg: row.fg }]));

export const DEFAULT_SALES_HISTORY_MONTHS = 3;

/** The number of months of sales that a Projection copies and a preview shows. */
export const loadSalesHistoryMonths = async (db: Prisma.TransactionClient): Promise<number> => {
    const setting = await db.forecastSetting.findUnique({ where: { id: 1 }, select: { sales_history_months: true } });
    return setting?.sales_history_months ?? DEFAULT_SALES_HISTORY_MONTHS;
};

export type AdoptableFgState = { status: string; deleted_at: Date | null; is_others: boolean };

/** An FG that can join an adopted group: live, non-Others, NEW_LAUNCHING (BR25). */
export const isAdoptableFg = (fg: AdoptableFgState): boolean =>
    fg.status === "NEW_LAUNCHING" && fg.deleted_at === null && !fg.is_others;

/**
 * The member rule of BR25 on a loaded group: 1 to 20 members, every one adoptable.
 * The SQL of `adoptableGroupsQuery` states the same rule; both must change together.
 */
export const hasAdoptableMembers = (members: AdoptableFgState[]): boolean =>
    members.length >= 1 && members.length <= MAX_PRODEV_MEMBERS && members.every(isAdoptableFg);

/**
 * Groups that BR25 lets a Projection adopt: no Projection, 1 to 20 members, every member adoptable.
 * Selects `id`, `name`, `member_count`, and `lowest_code` (the lowest FG code of the group).
 * Tagged template only (D04); the search text is a bound parameter with its LIKE wildcards escaped.
 */
export const adoptableGroupsQuery = (search: string | undefined): Prisma.Sql => Prisma.sql`
    SELECT g.id, g.name, COUNT(*)::int AS member_count, (array_agg(f.code ORDER BY f.code ASC))[1] AS lowest_code
    FROM forecast_groups g
    JOIN finish_good_forecast_params p ON p.forecast_group_id = g.id
    JOIN finish_goods f ON f.id = p.fg_id
    WHERE NOT EXISTS (SELECT 1 FROM prodev_projections pp WHERE pp.forecast_group_id = g.id)
    AND NOT EXISTS (SELECT 1 FROM finish_good_forecast_params ip WHERE ip.forecast_group_id = g.id AND ip.item_id IS NOT NULL)
    AND p.item_id IS NULL
    ${search ? Prisma.sql`AND g.name ILIKE ${`%${escapeLike(search)}%`} ESCAPE '\\'` : Prisma.empty}
    GROUP BY g.id, g.name
    HAVING COUNT(*) <= ${MAX_PRODEV_MEMBERS}
       AND COUNT(*) FILTER (WHERE f.status = 'NEW_LAUNCHING' AND f.deleted_at IS NULL AND f.is_others = FALSE) = COUNT(*)`;
