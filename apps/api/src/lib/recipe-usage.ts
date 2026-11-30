import type { Prisma } from "@prisma/client";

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
