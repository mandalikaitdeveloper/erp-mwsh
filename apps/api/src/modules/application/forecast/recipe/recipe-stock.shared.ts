import { Prisma, type PrismaClient } from "@prisma/client";
import { monthDate } from "../internal/forecast.period.utils.js";

/*
 * Stock reads of the recipe BOM on `item_stocks` (item master IM8): one balance per item, location, condition,
 * and period, so a dual-role item counts once. Ids are item ids (an item keeps the id of its FG or RM).
 * The recipe module reads its own stock so that it does not depend on the order in which the forecast
 * internals move (plan N1); the rules are those of forecast.stock.shared.ts (ST-08, rm-stock BR10).
 */

type StockDb = Pick<PrismaClient, "$queryRaw">;

/** Opening FG stock: GOOD rows of the exact anchor month, summed over locations; REJECT and HOLD never count. */
export const loadOpeningItemStock = async (
    db: StockDb,
    itemIds: readonly string[],
    month: number,
    year: number,
): Promise<Map<string, number>> => {
    if (itemIds.length === 0) return new Map();
    const rows = await db.$queryRaw<Array<{ item_id: string; qty: number }>>`
        SELECT s.item_id, SUM(s.qty)::float8 AS qty
        FROM "item_stocks" AS s
        WHERE s.item_id IN (${Prisma.join([...itemIds])})
          AND s.stock_condition = 'GOOD'
          AND s.period_month = ${monthDate(year, month)}
        GROUP BY s.item_id
    `;
    return new Map(rows.map((row) => [row.item_id, Math.max(0, Number(row.qty))]));
};

/** Operational RM stock: GOOD rows of the exact month outside QC incoming warehouses (ST-08). */
export const loadOperationalItemStock = async (
    db: StockDb,
    itemIds: readonly string[],
    month: number,
    year: number,
): Promise<Map<string, number>> => {
    if (itemIds.length === 0) return new Map();
    const rows = await db.$queryRaw<Array<{ item_id: string; qty: number }>>`
        SELECT s.item_id, SUM(s.qty)::float8 AS qty
        FROM "item_stocks" AS s
        WHERE s.item_id IN (${Prisma.join([...itemIds])})
          AND s.period_month = ${monthDate(year, month)}
          AND s.stock_condition = 'GOOD'
          AND NOT EXISTS (
              SELECT 1 FROM "warehouses" AS w
              WHERE w.id = s.location_id AND w.stock_role = 'QC_INCOMING'
          )
        GROUP BY s.item_id
    `;
    return new Map(rows.map((row) => [row.item_id, Number(row.qty)]));
};
