import type { Prisma } from "@prisma/client";
import { carriedFgStock, carriedRmStock, rmItemIsLive } from "./carried-stock.js";
import { rmLabelSql } from "./item-label.js";
import type { FractionalIssuance, FractionalStock, InvalidRecipeQuantity, RefusedStock } from "./blockers.js";
import { pairedFgSql } from "./pair-sql.js";

type Db = Pick<Prisma.TransactionClient, "$queryRaw">;

/**
 * Issuance rows that land on an FG item and are not whole numbers. A paired RM row goes to the FG item (BR2), and
 * `item_issuances_fg_whole_qty_check` refuses a fraction there. An FG row is an integer already. One query (D09).
 */
export async function loadFractionalIssuances(db: Db): Promise<FractionalIssuance[]> {
    return db.$queryRaw<FractionalIssuance[]>`
        SELECT fg.code AS sku, ic.code AS channel_code, r.year::int AS year, r.month::int AS month, r.qty::text AS qty
        FROM rm_issuances r
        JOIN raw_materials rm ON rm.id = r.rm_id
        JOIN finish_goods fg ON fg.id = ${pairedFgSql()}
        JOIN issuance_channels ic ON ic.id = r.channel_id
        WHERE r.qty <> trunc(r.qty)
        ORDER BY fg.code, ic.code, r.year, r.month`;
}

/**
 * Recipe lines that stage 2 keeps (not the self line of a paired RM, BR8) with a quantity that breaks CHECK
 * `production_recipe_lines_quantity_check`: at least 0.000001, below 10^12, at most 6 decimals.
 */
export async function loadInvalidRecipeQuantities(db: Db): Promise<InvalidRecipeQuantity[]> {
    return db.$queryRaw<InvalidRecipeQuantity[]>`
        SELECT fg.code AS sku, ${rmLabelSql({ paired: true })} AS component, i.quantity::text AS quantity
        FROM fg_recipe_items i
        JOIN finish_goods fg ON fg.id = i.fg_id
        JOIN raw_materials rm ON rm.id = i.rm_id
        LEFT JOIN finish_goods pfg ON pfg.id = ${pairedFgSql()}
        WHERE ${pairedFgSql()} IS DISTINCT FROM i.fg_id
          AND (i.quantity < 0.000001 OR i.quantity >= 1000000000000 OR round(i.quantity, 6) <> i.quantity)
        ORDER BY fg.code, 2`;
}

/** FG item balances, carried (FG rows plus paired RM rows, summed per location and condition) that are not whole numbers. A key of an item in Trash is skipped, so it never blocks (Q40). */
export async function loadFractionalStock(db: Db, month: string): Promise<FractionalStock[]> {
    return db.$queryRaw<FractionalStock[]>`
        SELECT sku, location_id, stock_condition, sum(qty)::text AS qty FROM (
            SELECT fg.code AS sku, s.location_id, s.stock_condition::text AS stock_condition, s.qty::numeric AS qty
            FROM ${carriedFgStock(month)} s JOIN finish_goods fg ON fg.id = s.fg_id
            WHERE fg.deleted_at IS NULL
            UNION ALL
            SELECT pfg.code, s.location_id, s.stock_condition::text, s.qty
            FROM ${carriedRmStock(month)} s JOIN raw_materials rm ON rm.id = s.rm_id JOIN finish_goods pfg ON pfg.id = ${pairedFgSql()}
            WHERE ${rmItemIsLive}
        ) fg_balance
        GROUP BY sku, location_id, stock_condition HAVING sum(qty) <> trunc(sum(qty))
        ORDER BY sku, location_id, stock_condition`;
}

/**
 * Nonzero balances at an outlet that the ledger refuses (BR76): an unpaired RM item, or a condition other than GOOD and RETURN.
 * A paired RM row counts for its FG item. A key of an item in Trash is skipped, so it never blocks (Q40). The outlet test is the one of `loadSnapshot`: the location is an outlet id.
 */
export async function loadRefusedStock(db: Db, month: string): Promise<RefusedStock[]> {
    return db.$queryRaw<RefusedStock[]>`
        SELECT sku, location_id, stock_condition FROM (
            SELECT sku, location_id, stock_condition, bool_or(is_rm_item) AS is_rm_item, sum(qty) AS qty FROM (
                SELECT fg.code AS sku, s.location_id, s.stock_condition::text AS stock_condition, false AS is_rm_item, s.qty::numeric AS qty
                FROM ${carriedFgStock(month)} s JOIN finish_goods fg ON fg.id = s.fg_id
                WHERE fg.deleted_at IS NULL
                UNION ALL
                SELECT ${rmLabelSql({ paired: true })}, s.location_id, s.stock_condition::text, ${pairedFgSql()} IS NULL, s.qty
                FROM ${carriedRmStock(month)} s JOIN raw_materials rm ON rm.id = s.rm_id LEFT JOIN finish_goods pfg ON pfg.id = ${pairedFgSql()}
                WHERE ${rmItemIsLive}
            ) balance
            WHERE EXISTS (SELECT 1 FROM outlets o WHERE o.id = balance.location_id)
            GROUP BY sku, location_id, stock_condition
        ) outlet_balance
        WHERE qty <> 0 AND (is_rm_item OR stock_condition NOT IN ('GOOD', 'RETURN'))
        ORDER BY sku, location_id, stock_condition`;
}
