import { Prisma } from "@prisma/client";
import type { ControlTotal } from "./control-totals.js";
import { FROZEN_LEGACY_TABLES, KEY_TABLE_SPECS, type KeyColumn, type KeyKind, type KeyTableSpec } from "./item-key-specs.js";
import { asTotal, type ItemMapEntry, type Stage, type StageContext } from "./stage.js";

/** The old ids of one key kind with their item ids and types, as three parallel arrays for `unnest`. */
type KeyMap = { old: string[]; item: string[]; type: string[] };

const quote = (name: string): Prisma.Sql => Prisma.raw(`"${name}"`);

/**
 * Stage 3 (data.md §2, BR11, Q22): on each table of ADR 0029 set `item_id` and `item_type` from the old key by the map
 * of BR1 and BR2, and clear the old key in the same row (CHECK `*_owner_check`: one owner per row). One set-based
 * UPDATE per table (D09). Tables whose foreign keys name each other move in one statement (a cluster), because the
 * foreign keys are not deferrable. The LEGACY lines of transfer and opname documents stay frozen (Q21).
 */
export const itemKeysStage: Stage = {
    name: "item-keys",

    async run(context) {
        const { tx, keyRowsBefore } = context;
        const maps = buildKeyMaps(context);

        for (const spec of KEY_TABLE_SPECS) {
            keyRowsBefore.set(spec.table, await countRows(tx, spec, "old"));
        }
        keyRowsBefore.set("legacy_lines", await countLegacyLines(tx));

        for (const spec of KEY_TABLE_SPECS) {
            if (!spec.cluster) await tx.$executeRaw(updateOf(spec, maps));
        }
        for (const cluster of ["PO", "PRODEV"] as const) {
            const members = KEY_TABLE_SPECS.filter((spec) => spec.cluster === cluster);
            const withs = members.map((spec, index) => Prisma.sql`u${Prisma.raw(String(index))} AS (${updateOf(spec, maps)} RETURNING 1)`);
            // A data-modifying CTE runs even when nothing reads it.
            await tx.$queryRaw(Prisma.sql`WITH ${Prisma.join(withs, ", ")} SELECT 1`);
        }
    },

    async totals({ tx, keyRowsBefore }) {
        const totals: ControlTotal[] = [];
        let oldKeysLeft = 0;
        for (const spec of KEY_TABLE_SPECS) {
            totals.push({ name: `item_key_rows:${spec.table}`, source: asTotal(keyRowsBefore.get(spec.table) ?? 0), target: asTotal(await countRows(tx, spec, "item")) });
            oldKeysLeft += await countRows(tx, spec, "old");
        }
        totals.push({ name: "item_key_old_keys_left", source: "0", target: asTotal(oldKeysLeft) });
        totals.push({ name: "legacy_document_lines_frozen", source: asTotal(keyRowsBefore.get("legacy_lines") ?? 0), target: asTotal(await countLegacyLines(tx)) });
        return totals;
    },
};

/** The map of the report and the arrays of the UPDATE statements, from the identity map and the item ids of stage 1. */
function buildKeyMaps({ snapshot, identity, itemIdByRef, itemMap }: StageContext): Record<KeyKind, KeyMap> {
    const maps: Record<KeyKind, KeyMap> = { FG: { old: [], item: [], type: [] }, RM: { old: [], item: [], type: [] } };
    const add = (source: KeyKind, oldId: string, item: { ref: string; type: string; sku: string | null }): void => {
        const itemId = itemIdByRef.get(item.ref)!;
        maps[source].old.push(oldId);
        maps[source].item.push(itemId);
        maps[source].type.push(item.type);
        itemMap.push({ source, old_id: oldId, item_id: itemId, sku: item.sku ?? "" } satisfies ItemMapEntry);
    };
    for (const fg of snapshot.fgs) add("FG", fg.id, identity.itemOfFg(fg.id));
    for (const rm of snapshot.rms) add("RM", rm.id, identity.itemOfRm(rm.id));
    return maps;
}

/**
 * `UPDATE <table> SET item_id, item_type, <old key> = NULL FROM <map>`. The first key joins inner. A further key
 * (the reference FG of a prodev member, the anchor RM of a discontinue anchor) joins against the map plus one NULL row,
 * so a row with no value in that column keeps NULL in both its columns.
 */
function updateOf(spec: KeyTableSpec, maps: Record<KeyKind, KeyMap>): Prisma.Sql {
    const sets: Prisma.Sql[] = [];
    const sources: Prisma.Sql[] = [];
    const conditions: Prisma.Sql[] = [];
    spec.keys.forEach((key, index) => {
        const alias = Prisma.raw(`k${index}`);
        sets.push(...assignments(key, alias));
        sources.push(Prisma.sql`${mapSource(maps[key.kind], index > 0)} AS ${alias}(old_id, item_id, item_type)`);
        conditions.push(index === 0
            ? Prisma.sql`t.${quote(key.old)} = ${alias}.old_id`
            : Prisma.sql`t.${quote(key.old)} IS NOT DISTINCT FROM ${alias}.old_id`);
    });
    if (spec.lineUnit) {
        // One PO line unit is the unit of its item, so the factor is 1/1 (the legacy quantities are in the RM unit, which equals the item unit).
        sets.push(Prisma.sql`"unit_id" = line_item.unit_id`, Prisma.sql`"item_unit_ratio_n" = 1`, Prisma.sql`"item_unit_ratio_d" = 1`);
        sources.push(Prisma.sql`items AS line_item`);
        conditions.push(Prisma.sql`line_item.id = k0.item_id`);
    }
    return Prisma.sql`UPDATE ${quote(spec.table)} AS t SET ${Prisma.join(sets, ", ")} FROM ${Prisma.join(sources, ", ")} WHERE ${Prisma.join(conditions, " AND ")}`;
}

function assignments(key: KeyColumn, alias: Prisma.Sql): Prisma.Sql[] {
    return [
        Prisma.sql`${quote(key.item)} = ${alias}.item_id`,
        ...(key.type ? [Prisma.sql`${quote(key.type)} = ${alias}.item_type::"ItemType"`] : []),
        Prisma.sql`${quote(key.old)} = NULL`,
    ];
}

function mapSource(map: KeyMap, withNullRow: boolean): Prisma.Sql {
    const [old, item, type] = withNullRow
        ? [[...map.old, null], [...map.item, null], [...map.type, null]]
        : [map.old, map.item, map.type];
    return Prisma.sql`unnest(${old}::text[], ${item}::text[], ${type}::text[])`;
}

/** Rows of the table that still hold their first old key, or already hold `item_id`. */
async function countRows(tx: StageContext["tx"], spec: KeyTableSpec, side: "old" | "item"): Promise<number> {
    const column = quote(side === "old" ? spec.keys[0]!.old : spec.keys[0]!.item);
    const [row] = await tx.$queryRaw<Array<{ rows: number }>>(Prisma.sql`SELECT count(*)::int AS rows FROM ${quote(spec.table)} WHERE ${column} IS NOT NULL`);
    return row!.rows;
}

/** Lines of LEGACY transfer and opname documents (Q21): the script leaves them as they are. */
async function countLegacyLines(tx: StageContext["tx"]): Promise<number> {
    let lines = 0;
    // One statement at a time on the shared connection (D03).
    for (const { table, legacy } of FROZEN_LEGACY_TABLES) {
        const [row] = await tx.$queryRaw<Array<{ rows: number }>>(Prisma.sql`SELECT count(*)::int AS rows FROM ${quote(table)} WHERE ${Prisma.raw(legacy)} AND "item_id" IS NULL`);
        lines += row!.rows;
    }
    return lines;
}
