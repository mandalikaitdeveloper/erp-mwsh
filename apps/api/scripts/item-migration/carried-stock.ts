import { Prisma } from "@prisma/client";
import { rmLabelSql } from "./item-label.js";
import { pairedFgSql } from "./pair-sql.js";

type Db = Pick<Prisma.TransactionClient, "$queryRaw">;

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

/**
 * The carried keys whose latest row is before the cutover month: the key has no row in the cutover month itself. `main` plans with the stock of the
 * cutover month only, so these balances are the part that items add (BR9, Q38). Same columns as `carriedFgStock` and `carriedRmStock`.
 */
export const carriedOnlyFgStock = (month: string | Prisma.Sql): Prisma.Sql => Prisma.sql`(
    SELECT c.* FROM ${carriedFgStock(month)} c
    WHERE NOT EXISTS (SELECT 1 FROM fg_stocks x WHERE x.fg_id = c.fg_id AND x.location_id = c.location_id AND x.stock_condition = c.stock_condition AND x.period_month = ${month}::date))`;

export const carriedOnlyRmStock = (month: string | Prisma.Sql): Prisma.Sql => Prisma.sql`(
    SELECT c.* FROM ${carriedRmStock(month)} c
    WHERE NOT EXISTS (SELECT 1 FROM rm_stocks x WHERE x.rm_id = c.rm_id AND x.location_id = c.location_id AND x.stock_condition = c.stock_condition AND x.period_month = ${month}::date))`;

/**
 * True when the item that a carried RM row lands on is live (Q40). A paired RM follows its FG (BR2), so its own `deleted_at` does not
 * count; an unpaired RM uses its own. Needs the aliases `rm` and `pfg` (LEFT JOIN of the paired FG). An FG row tests `fg.deleted_at IS NULL`.
 */
export const rmItemIsLive: Prisma.Sql = Prisma.sql`(CASE WHEN ${pairedFgSql()} IS NULL THEN rm.deleted_at ELSE pfg.deleted_at END IS NULL)`;

/** A carried balance that the script does not post because its item is in Trash (Q40). `sku` is the legacy label, before the mapping file. */
export type SkippedStock = { sku: string; location_id: string; stock_condition: string; qty: string };

/**
 * The nonzero carried balances of items in Trash, summed per item, location, and condition. The ledger refuses stock on a deleted item,
 * so the script posts none of them; the dry run and the report list them instead. One set-based query (D09).
 */
export async function loadSkippedTrashStock(db: Db, month: string): Promise<SkippedStock[]> {
    return db.$queryRaw<SkippedStock[]>`
        SELECT sku, location_id, stock_condition, sum(qty)::numeric(30, 2)::text AS qty FROM (
            SELECT fg.code AS sku, s.location_id, s.stock_condition::text AS stock_condition, s.qty::numeric AS qty
            FROM ${carriedFgStock(month)} s JOIN finish_goods fg ON fg.id = s.fg_id
            WHERE fg.deleted_at IS NOT NULL
            UNION ALL
            SELECT ${rmLabelSql({ paired: true })}, s.location_id, s.stock_condition::text, s.qty
            FROM ${carriedRmStock(month)} s JOIN raw_materials rm ON rm.id = s.rm_id LEFT JOIN finish_goods pfg ON pfg.id = ${pairedFgSql()}
            WHERE NOT ${rmItemIsLive}
        ) trash_balance
        GROUP BY sku, location_id, stock_condition HAVING sum(qty) <> 0
        ORDER BY sku, location_id, stock_condition`;
}

/** One line per skipped key for the printed report; empty when nothing is skipped. */
export function formatSkippedTrashStock(rows: readonly SkippedStock[]): string[] {
    if (rows.length === 0) return [];
    return [
        `Saldo tidak dimigrasi karena item ada di Trash: ${rows.length} kunci (SKU lokasi kondisi jumlah)`,
        ...rows.map((row) => `  - ${row.sku} ${row.location_id} ${row.stock_condition} ${row.qty}`),
    ];
}
