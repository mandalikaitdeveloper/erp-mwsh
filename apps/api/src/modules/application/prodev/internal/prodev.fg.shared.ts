import { Prisma } from "@prisma/client";
import { MAX_PRODEV_MEMBERS } from "@erp/shared/prodev/prodev.fields";
import { escapeLike } from "../../../../lib/sql-like.js";

/** A reference item is a live FG item that sells: ACTIVE, not in Trash (S9a BR2, ID1). DISCONTINUE and NEW_LAUNCHING are out. */
export const REFERENCE_ITEM_WHERE = {
    type: "FG",
    deleted_at: null,
    status: "ACTIVE",
} satisfies Prisma.ItemWhereInput;

// TRANSITIONAL (S9a T9): the two old-FG helpers below stay only because `projection/projection.service.ts` (T10) still
// imports them. T10 moves that file to items and deletes both. The options feature no longer uses them.

/** @deprecated Old FG reference rule; T10 removes it. The item rule is `REFERENCE_ITEM_WHERE`. */
export const REFERENCE_FG_WHERE = {
    deleted_at: null,
    status: { in: ["ACTIVE", "FAVOURITE"] },
} satisfies Prisma.FinishGoodWhereInput;

/** @deprecated Old FG row narrowing; T10 removes it. */
export const withFinishGood = <T extends { fg: object | null }>(rows: T[]): Array<T & { fg: NonNullable<T["fg"]> }> =>
    rows.flatMap((row) => (row.fg === null ? [] : [{ ...row, fg: row.fg }]));

export const DEFAULT_SALES_HISTORY_MONTHS = 3;

/** The number of months of sales that a Projection copies and a preview shows. */
export const loadSalesHistoryMonths = async (db: Prisma.TransactionClient): Promise<number> => {
    const setting = await db.forecastSetting.findUnique({ where: { id: 1 }, select: { sales_history_months: true } });
    return setting?.sales_history_months ?? DEFAULT_SALES_HISTORY_MONTHS;
};

export type AdoptableItemState = { type: string; status: string; deleted_at: Date | null; is_others: boolean };

/** An FG item that can join an adopted group: live, non-Others, NEW_LAUNCHING (S9a BR5). */
export const isAdoptableItem = (item: AdoptableItemState): boolean =>
    item.type === "FG" && item.status === "NEW_LAUNCHING" && item.deleted_at === null && !item.is_others;

/**
 * The member rule of BR5 on a loaded group: 1 to 20 members, every one adoptable.
 * The SQL of `adoptableGroupsQuery` states the same rule; both must change together.
 */
export const hasAdoptableMembers = (members: AdoptableItemState[]): boolean =>
    members.length >= 1 && members.length <= MAX_PRODEV_MEMBERS && members.every(isAdoptableItem);

/**
 * Groups that BR5 lets a Projection adopt: no Projection (any status; `prodev_projections.forecast_group_id` is unique),
 * 1 to 20 members, every member an adoptable FG item. A parameter row of an old FG has no item, so the group fails.
 * Selects `id`, `name`, `member_count`, and `lowest_sku` (the lowest SKU of the group).
 * Tagged template only (D04); the search text is a bound parameter with its LIKE wildcards escaped.
 */
export const adoptableGroupsQuery = (search: string | undefined): Prisma.Sql => Prisma.sql`
    SELECT g.id, g.name, COUNT(*)::int AS member_count, (array_agg(i.sku ORDER BY i.sku ASC))[1] AS lowest_sku
    FROM forecast_groups g
    JOIN finish_good_forecast_params p ON p.forecast_group_id = g.id
    LEFT JOIN items i ON i.id = p.item_id
    WHERE NOT EXISTS (SELECT 1 FROM prodev_projections pp WHERE pp.forecast_group_id = g.id)
    ${search ? Prisma.sql`AND g.name ILIKE ${`%${escapeLike(search)}%`} ESCAPE '\\'` : Prisma.empty}
    GROUP BY g.id, g.name
    HAVING COUNT(*) <= ${MAX_PRODEV_MEMBERS}
       AND COUNT(*) FILTER (WHERE i.type = 'FG' AND i.status = 'NEW_LAUNCHING' AND i.deleted_at IS NULL AND i.is_others = FALSE) = COUNT(*)`;
