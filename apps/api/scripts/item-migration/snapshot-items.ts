import { Prisma } from "@prisma/client";
import { ITEM_CATEGORY_NAME_MAX, type IncompleteItem, type KeyCollision, type LongCategoryName } from "./blockers.js";
import { KEY_TABLE_SPECS, type KeyKind } from "./item-key-specs.js";
import { rmLabelSql } from "./item-label.js";
import { pairedFgSql } from "./pair-sql.js";

type Db = Pick<Prisma.TransactionClient, "$queryRaw">;

// Old id → the item it becomes (BR1, BR2): an FG is its own item; a paired RM is the item of its FG; any other RM is its own item.
// `ref` names the item, `label` is its SKU as stored. SKU overrides of the mapping file do not change which rows share an item.
const OLD_KEY_MAP: Record<KeyKind, Prisma.Sql> = {
    FG: Prisma.sql`SELECT fg.id AS old_id, 'FG:' || fg.id AS ref, fg.code AS label FROM finish_goods fg`,
    RM: Prisma.sql`
        SELECT rm.id AS old_id,
               CASE WHEN ${pairedFgSql()} IS NULL THEN 'RM:' || rm.id ELSE 'FG:' || ${pairedFgSql()} END AS ref,
               ${rmLabelSql({ paired: true })} AS label
        FROM raw_materials rm LEFT JOIN finish_goods pfg ON pfg.id = ${pairedFgSql()}`,
};

/**
 * Rows of one ADR 0029 table that map to one item and share the rest of a mirror unique key (BR3). The old unique
 * keys and the pair rule keep the map injective, so legacy rows do not collide today; this is the guard that stops
 * `--apply` before an UPDATE would fail on `item_id`. One set-based query for all tables (D09). Table and column names
 * come from the constant spec list, never from input: `Prisma.raw` is safe here.
 */
export async function loadKeyCollisions(db: Db): Promise<KeyCollision[]> {
    const queries: Prisma.Sql[] = [];
    for (const spec of KEY_TABLE_SPECS) {
        const owner = spec.keys[0]!;
        for (const mirror of spec.mirrors) {
            const columns = mirror.columns.map((column) => Prisma.raw(`t."${column}"`));
            const keyText = columns.length === 0 ? Prisma.sql`''` : Prisma.sql`concat_ws('-', ${Prisma.join(columns.map((column) => Prisma.sql`${column}::text`), ", ")})`;
            const groupBy = [Prisma.raw("m.ref"), Prisma.raw("m.label"), ...columns];
            queries.push(Prisma.sql`
                SELECT ${spec.table}::text AS table_name, m.label AS sku, ${keyText} AS key
                FROM ${Prisma.raw(`"${spec.table}"`)} t
                JOIN (${OLD_KEY_MAP[owner.kind]}) m ON m.old_id = t.${Prisma.raw(`"${owner.old}"`)}
                ${mirror.where ? Prisma.sql`WHERE ${Prisma.raw(mirror.where)}` : Prisma.empty}
                GROUP BY ${Prisma.join(groupBy, ", ")}
                HAVING count(*) > 1`);
        }
    }
    const rows = await db.$queryRaw<Array<{ table_name: string; sku: string; key: string }>>(
        Prisma.sql`SELECT * FROM (${Prisma.join(queries, " UNION ALL ")}) collision ORDER BY 1, 2, 3`);
    return rows.map((row) => ({ table: row.table_name, sku: row.sku, key: row.key }));
}

// The whitespace set of JavaScript `String.prototype.trim()`, as a Postgres regex class. SQL `btrim` removes spaces only,
// and the write in stage-items.ts uses `trim()`; the length check must measure the same string.
const JS_WHITESPACE = String.raw`[\t\n\v\f\r    -     　﻿]`;
const trimLikeJs = (column: string): Prisma.Sql =>
    Prisma.sql`regexp_replace(${Prisma.raw(column)}, ${`^${JS_WHITESPACE}+|${JS_WHITESPACE}+$`}, '', 'g')`;

/**
 * A category copied to `item_categories` keeps its trimmed name, and the column holds 100 characters. Only RM category
 * names (VarChar 255) can be longer; the FG column is VarChar 100 already, and the query covers both (BR3).
 */
export async function loadLongCategoryNames(db: Db): Promise<LongCategoryName[]> {
    const rows = await db.$queryRaw<Array<{ source: "FG" | "RM"; name: string; length: number }>>`
        SELECT source, name, char_length(name)::int AS length FROM (
            SELECT 'FG' AS source, ${trimLikeJs("name")} AS name FROM finish_good_categories
            UNION ALL
            SELECT 'RM', ${trimLikeJs("name")} FROM raw_mat_categories
        ) category WHERE char_length(name) > ${ITEM_CATEGORY_NAME_MAX} ORDER BY source, name`;
    return rows.map((row) => ({ source: row.source, name: row.name, length: row.length }));
}

/**
 * An FG without category, unit, or size, and an unpaired RM without category or unit (BR3 via Q18): the NOT NULL columns
 * of `items` and CHECK `items_type_fields_check` refuse such a row. A paired RM is not an item source, so it is not listed.
 */
export async function loadIncompleteItems(db: Db): Promise<IncompleteItem[]> {
    const rows = await db.$queryRaw<Array<{ type: "FG" | "RM"; label: string; missing: string[] }>>`
        SELECT type, label, missing FROM (
            SELECT 'FG' AS type, fg.code AS label,
                   array_remove(ARRAY[
                       CASE WHEN fg.category_id IS NULL THEN 'kategori' END,
                       CASE WHEN fg.unit_id IS NULL THEN 'unit' END,
                       CASE WHEN fg.size_id IS NULL THEN 'size' END], NULL) AS missing
            FROM finish_goods fg
            UNION ALL
            SELECT 'RM', ${rmLabelSql({ paired: false })},
                   array_remove(ARRAY[
                       CASE WHEN rm.raw_mat_categories_id IS NULL THEN 'kategori' END,
                       CASE WHEN rm.unit_id IS NULL THEN 'unit' END], NULL)
            FROM raw_materials rm WHERE ${pairedFgSql()} IS NULL
        ) item WHERE cardinality(missing) > 0 ORDER BY type, label`;
    return rows.map((row) => ({ type: row.type, label: row.label, missing: row.missing }));
}
