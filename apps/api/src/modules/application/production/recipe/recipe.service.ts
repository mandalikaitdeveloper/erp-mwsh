import prisma from "../../../../config/prisma.js";
import type { RequestSaveProductionRecipeDTO, ResponseProductionRecipeDTO } from "@erp/shared/production/recipe/recipe.schema";
import { NotFoundError } from "../../../../lib/errors.js";
import { PRODUCTION_RECIPE_GRAPH, takeDomainLock } from "../../../../lib/locks.js";
import { countRecipeLines, deleteRecipeOfItem } from "../../../../lib/recipe-usage.js";
import { findRecipeLoop, recipeLoopError } from "./recipe-loop.shared.js";
import {
    bumpItemVersion,
    componentRefusals,
    invalidComponentError,
    lockItemsInOrder,
    readSavedRecipe,
    replaceRecipe,
    requireFgRecipeTarget,
    requireVersion,
} from "./recipe-write.shared.js";

// Bounds of the recipe writers (backend-database): the lock waits fit inside the timeout.
const TX_OPTIONS = { maxWait: 10_000, timeout: 30_000 };

export type SavedRecipe = {
    action: "CREATE" | "UPDATE";
    sku: string;
    lineCount: number;
    detail: ResponseProductionRecipeDTO;
};

/** PUT: replaces the description and the lines of one FG item (BR9, BR33–BR35). */
export async function saveProductionRecipe(
    itemId: string,
    input: RequestSaveProductionRecipeDTO,
    actorEmail: string,
): Promise<SavedRecipe> {
    return prisma.$transaction(async (tx) => {
        // Step 1: the graph lock comes first, before any item row lock (flow.md → Lock order).
        await takeDomainLock(tx, PRODUCTION_RECIPE_GRAPH);
        // Step 2: the FG item and every component, in one statement ordered by id (D14).
        const componentIds = [...new Set(input.items.map((line) => line.component_item_id))];
        const locked = await lockItemsInOrder(tx, [...new Set([itemId, ...componentIds])]);
        // Step 3: every check reads the rows under the locks (L354, L233).
        const fg = requireFgRecipeTarget(locked.get(itemId));
        requireVersion(fg.version, input.version);
        const refusals = componentRefusals(itemId, input.items, locked);
        if (refusals.length > 0) throw invalidComponentError(refusals);
        const loop = await findRecipeLoop(tx, itemId, componentIds);
        if (loop) throw await recipeLoopError(tx, loop);
        // Step 4: the writes. The version bump runs last (D12).
        const hadLines = ((await countRecipeLines(tx, [itemId])).get(itemId) ?? 0) > 0;
        const header = await replaceRecipe(tx, itemId, input, actorEmail);
        await bumpItemVersion(tx, itemId, fg.version, actorEmail);
        const detail = await readSavedRecipe(tx, fg, header, fg.version + 1);
        return { action: hadLines ? "UPDATE" : "CREATE", sku: fg.sku, lineCount: detail.line_count, detail };
    }, TX_OPTIONS);
}

/** DELETE: hard deletes the recipe and its lines; the FG item stays (BR10). No version check (BR33). */
export async function deleteProductionRecipe(itemId: string, actorEmail: string): Promise<{ sku: string; lineCount: number }> {
    return prisma.$transaction(async (tx) => {
        // No graph lock: removing edges cannot close a loop (flow.md → Delete).
        const locked = await lockItemsInOrder(tx, [itemId]);
        const fg = requireFgRecipeTarget(locked.get(itemId));
        const lineCount = await deleteRecipeOfItem(tx, itemId);
        if (lineCount === 0) throw new NotFoundError("Resep belum ada", "ITEM_NOT_FOUND");
        await bumpItemVersion(tx, itemId, null, actorEmail);
        return { sku: fg.sku, lineCount };
    }, TX_OPTIONS);
}
