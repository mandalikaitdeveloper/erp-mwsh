import { Prisma } from "@prisma/client";

/**
 * The carried balance of the legacy stock (BR9, Q38): per key (source id, location, condition) the row of the latest
 * `period_month` that is not after the cutover month. A newer row wins even when its qty is 0. The cutover month alone is not enough:
 * a key with a balance in an earlier month and no row in the cutover month would start at 0 on items.
 * `month` is a `YYYY-MM-01` text or a SQL expression of the cutover month. Each fragment is a set-based subquery (D09) with the columns `<id>, location_id, stock_condition, qty`. Alias it at the call site.
 */
export const carriedFgStock = (month: string | Prisma.Sql): Prisma.Sql => Prisma.sql`(
    SELECT DISTINCT ON (fg_id, location_id, stock_condition) fg_id, location_id, stock_condition, qty
    FROM fg_stocks WHERE period_month <= ${month}::date
    ORDER BY fg_id, location_id, stock_condition, period_month DESC)`;

export const carriedRmStock = (month: string | Prisma.Sql): Prisma.Sql => Prisma.sql`(
    SELECT DISTINCT ON (rm_id, location_id, stock_condition) rm_id, location_id, stock_condition, qty
    FROM rm_stocks WHERE period_month <= ${month}::date
    ORDER BY rm_id, location_id, stock_condition, period_month DESC)`;
