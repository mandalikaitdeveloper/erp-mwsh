import { Prisma } from "@prisma/client";
import type { PrismaClient } from "@prisma/client";

const LIVE_WAREHOUSE_ROLES = Prisma.sql`('STANDARD', 'QC_INCOMING', 'IN_TRANSIT')`;

/**
 * Live GOOD balance per item over the live Warehouses (STANDARD, QC_INCOMING, IN_TRANSIT), in one statement.
 * `typeFilter` narrows the item type; an empty fragment reads every type. Item ids are unique across types.
 */
const readLiveGoodBalance = async (
    db: Pick<PrismaClient, "$queryRaw">,
    itemIds: string[],
    typeFilter: Prisma.Sql,
): Promise<Map<string, number>> => {
    if (itemIds.length === 0) return new Map();
    const rows = await db.$queryRaw<Array<{ item_id: string; qty: number }>>`
        SELECT b.item_id, SUM(b.qty)::float8 AS qty
        FROM "item_stock_balances" AS b
        JOIN "warehouses" AS w ON w.id = b.warehouse_id
        WHERE b.item_id IN (${Prisma.join(itemIds)})
          ${typeFilter}
          AND b.stock_condition = 'GOOD'
          AND w.deleted_at IS NULL
          AND w.stock_role IN ${LIVE_WAREHOUSE_ROLES}
        GROUP BY b.item_id
    `;
    return new Map(rows.map((row) => [row.item_id, Math.max(0, Number(row.qty))]));
};

/**
 * Stock of FG items for a run (S8 BR3, ADR 0023): the live GOOD balance summed over the live Warehouses (STANDARD,
 * QC_INCOMING, IN_TRANSIT). Outlets, RETURN, REJECT, and HOLD do not count. The value is the same for every start month.
 * An item without a balance row has no entry; the caller reads it as 0. One statement for any number of items.
 */
export const loadLiveItemStock = (
    db: Pick<PrismaClient, "$queryRaw">,
    itemIds: string[],
): Promise<Map<string, number>> => readLiveGoodBalance(db, itemIds, Prisma.sql`AND b.item_type = 'FG'`);

/**
 * Stock of RM and FG items for RM Recommendation (S3b-1 BR8): the same live GOOD balance as `loadLiveItemStock`,
 * for items of any type in one call. An item without a balance row has no entry; the caller reads it as 0.
 */
export const loadLiveStockOfItems = (
    db: Pick<PrismaClient, "$queryRaw">,
    itemIds: string[],
): Promise<Map<string, number>> => readLiveGoodBalance(db, itemIds, Prisma.empty);
