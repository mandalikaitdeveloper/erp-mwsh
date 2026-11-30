import type { Prisma } from "@prisma/client";
import { ConflictError } from "../../../../lib/errors.js";
import { findRecipeUsage, type RecipeUsage } from "../../../../lib/recipe-usage.js";

// BR30: the setting "Rencanakan Pembelian" turns off on an FG item only when no live recipe uses it.
// Each caller reads the usage after it takes the item row lock (flow.md → Item write paths).

export const COMPONENT_USED_IN_RECIPE_MESSAGE = "Rencanakan Pembelian tidak bisa dimatikan selama item dipakai di resep";

type ReadDb = Pick<Prisma.TransactionClient, "$queryRaw">;

export type ComponentRef = { id: string; sku: string };

// api.md → 409 COMPONENT_USED_IN_RECIPE: one entry per blocking item, in SKU order.
const usedInDetails = (usage: RecipeUsage[], components: ComponentRef[]) => {
    const skuOf = new Map(components.map((row) => [row.id, row.sku]));
    return usage
        .map((entry) => ({ sku: skuOf.get(entry.component_item_id)!, recipes: entry.recipes, recipes_total: entry.recipes_total }))
        .sort((a, b) => a.sku.localeCompare(b.sku));
};

// Refuses the setting off with 409 while a live recipe uses one of the components. One query for all of them.
export const assertNotUsedInRecipe = async (db: ReadDb, components: ComponentRef[]): Promise<void> => {
    const usage = await findRecipeUsage(db, components.map((row) => row.id), { liveRecipesOnly: true });
    if (usage.length === 0) return;
    throw new ConflictError(COMPONENT_USED_IN_RECIPE_MESSAGE, "COMPONENT_USED_IN_RECIPE", {
        used_in: usedInDetails(usage, components),
    });
};

// The ids of the components that a live recipe uses. An import row reads this set and becomes a row error (N9).
export const usedComponentIds = async (db: ReadDb, ids: string[]): Promise<Set<string>> => {
    const usage = await findRecipeUsage(db, ids, { liveRecipesOnly: true });
    return new Set(usage.map((entry) => entry.component_item_id));
};
