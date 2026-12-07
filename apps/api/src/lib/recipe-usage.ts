import { Prisma } from "@prisma/client";
import { ConflictError } from "./errors.js";

// Recipe (BOM) helpers that the item feature and the production module share (N6).
// The helpers read and write `production_recipes` and `production_recipe_lines` with raw SQL.
// This file imports no module (A08), so the item feature calls it without a service import (A02).

/** Most recipe SKUs one usage answer names. The rest count in `recipes_total` (api.md, 409 COMPONENT_USED_IN_RECIPE). */
const RECIPE_USAGE_NAME_LIMIT = 20;

type ReadDb = Pick<Prisma.TransactionClient, "$queryRaw">;

export type RecipeUsage = {
    component_item_id: string;
    /** SKUs of the FG items whose recipe uses the component, in SKU order, at most 20. */
    recipes: string[];
    /** Distinct FG items whose recipe uses the component. */
    recipes_total: number;
};

type UsageRow = { component_item_id: string; sku: string; recipes_total: number };

/**
 * Recipes that use each component. One query for all ids. A component without a use is absent.
 * `liveRecipesOnly` skips the recipe of an FG item in Trash: the BR30 check reads live recipes only.
 */
export async function findRecipeUsage(
    db: ReadDb,
    componentIds: string[],
    options: { liveRecipesOnly: boolean },
): Promise<RecipeUsage[]> {
    if (componentIds.length === 0) return [];
    const rows = await db.$queryRaw<UsageRow[]>`
        WITH uses AS (
            SELECT DISTINCT l.component_item_id, r.item_id, fg.sku
            FROM production_recipe_lines l
            JOIN production_recipes r ON r.item_id = l.recipe_item_id
            JOIN items fg ON fg.id = r.item_id AND fg.type = 'FG'
            WHERE l.component_item_id = ANY(${componentIds}::text[])
              AND (${!options.liveRecipesOnly} OR fg.deleted_at IS NULL)
        ),
        ranked AS (
            SELECT component_item_id, sku, item_id,
                   ROW_NUMBER() OVER (PARTITION BY component_item_id ORDER BY sku, item_id) AS position,
                   (COUNT(*) OVER (PARTITION BY component_item_id))::int AS recipes_total
            FROM uses
        )
        SELECT component_item_id, sku, recipes_total
        FROM ranked
        WHERE position <= ${RECIPE_USAGE_NAME_LIMIT}
        ORDER BY component_item_id, sku, item_id`;

    const usage = new Map<string, RecipeUsage>();
    for (const row of rows) {
        const entry = usage.get(row.component_item_id) ?? {
            component_item_id: row.component_item_id,
            recipes: [],
            recipes_total: row.recipes_total,
        };
        entry.recipes.push(row.sku);
        usage.set(row.component_item_id, entry);
    }
    return [...usage.values()];
}

export type LineUnitUsage = {
    unit_id: number;
    name: string;
    /** SKUs of the FG items with a line that uses this unit, in SKU order, at most 20. A recipe of an FG item in Trash counts (A-F1-2). */
    recipes: string[];
    /** Distinct FG items with a line that uses this unit. */
    recipes_total: number;
};

/** The lines to check: those of the components of one conversion (BR46), or of one component (BR47). */
export type LineUnitScope = { conversionId: number; keptUnitIds: number[] } | { componentId: string; keptUnitIds: number[] };

type LineUnitRow = { unit_id: number; name: string; sku: string; recipes_total: number };

/**
 * F1 (BR46, BR47, N6): the recipe lines whose unit is not in `keptUnitIds`, grouped by unit. A line with no unit
 * (the item unit) never counts. One query (D09). The caller holds the lock that serializes it with a recipe save:
 * the conversion row (BR46) or the component row (BR47), flow.md → F1 delta → Races.
 */
export async function findLineUnitUsage(db: ReadDb, scope: LineUnitScope): Promise<LineUnitUsage[]> {
    const ofScope =
        "conversionId" in scope
            ? Prisma.sql`c.unit_conversion_id = ${scope.conversionId}`
            : Prisma.sql`l.component_item_id = ${scope.componentId}`;
    const rows = await db.$queryRaw<LineUnitRow[]>`
        WITH uses AS (
            SELECT DISTINCT l.unit_id, r.item_id, fg.sku
            FROM production_recipe_lines l
            JOIN items c ON c.id = l.component_item_id
            JOIN production_recipes r ON r.item_id = l.recipe_item_id
            JOIN items fg ON fg.id = r.item_id AND fg.type = 'FG'
            WHERE ${ofScope}
              AND l.unit_id IS NOT NULL
              AND l.unit_id <> ALL(${scope.keptUnitIds}::int[])
        ),
        ranked AS (
            SELECT unit_id, sku, item_id,
                   ROW_NUMBER() OVER (PARTITION BY unit_id ORDER BY sku, item_id) AS position,
                   (COUNT(*) OVER (PARTITION BY unit_id))::int AS recipes_total
            FROM uses
        )
        SELECT ranked.unit_id, u.name, ranked.sku, ranked.recipes_total
        FROM ranked
        JOIN units u ON u.id = ranked.unit_id
        WHERE ranked.position <= ${RECIPE_USAGE_NAME_LIMIT}
        ORDER BY u.name, ranked.unit_id, ranked.sku, ranked.item_id`;

    const byUnit = new Map<number, LineUnitUsage>();
    for (const row of rows) {
        const entry = byUnit.get(row.unit_id) ?? { unit_id: row.unit_id, name: row.name, recipes: [], recipes_total: row.recipes_total };
        entry.recipes.push(row.sku);
        byUnit.set(row.unit_id, entry);
    }
    return [...byUnit.values()];
}

/** The 409 of a conversion edit or an item edit that would drop a unit that a recipe line uses (api.md, F1 delta). */
export function lineUnitInUseError(usage: LineUnitUsage[]): ConflictError {
    const skus = [...new Set(usage.flatMap((entry) => entry.recipes))].sort();
    const shown = skus.slice(0, RECIPE_USAGE_NAME_LIMIT);
    const more = skus.length > shown.length ? ` dan ${skus.length - shown.length} lainnya` : "";
    const names = usage.map((entry) => entry.name).join(", ");
    return new ConflictError(
        `Satuan ${names} masih dipakai di resep: ${shown.join(", ")}${more}. Ubah baris resep itu dulu.`,
        "UNIT_IN_RECIPE_LINE",
        { units: usage },
    );
}

/** Line count of the recipe of each id (0 without a recipe). One grouped query for all ids. */
export async function countRecipeLines(db: ReadDb, itemIds: string[]): Promise<Map<string, number>> {
    const counts = new Map<string, number>(itemIds.map((id) => [id, 0]));
    if (itemIds.length === 0) return counts;
    const rows = await db.$queryRaw<Array<{ item_id: string; lines: number }>>`
        SELECT recipe_item_id AS item_id, COUNT(*)::int AS lines
        FROM production_recipe_lines
        WHERE recipe_item_id = ANY(${itemIds}::text[])
        GROUP BY recipe_item_id`;
    for (const row of rows) counts.set(row.item_id, row.lines);
    return counts;
}

/**
 * Hard delete of the recipe of one FG item. The header delete cascades to the lines (BR10).
 * The caller holds the item row lock (flow.md → Lock order). Returns the number of lines removed.
 */
export async function deleteRecipeOfItem(tx: Prisma.TransactionClient, itemId: string): Promise<number> {
    const [counted] = await tx.$queryRaw<Array<{ lines: number }>>`
        SELECT COUNT(*)::int AS lines FROM production_recipe_lines WHERE recipe_item_id = ${itemId}`;
    await tx.$executeRaw`DELETE FROM production_recipes WHERE item_id = ${itemId}`;
    return counted?.lines ?? 0;
}
