import type { Prisma } from "@prisma/client";
import { ValidationError } from "../../../../lib/errors.js";

// Most steps one chain walks. The stored graph is acyclic, so the bound only guards corrupt data.
const CHAIN_DEPTH_LIMIT = 100;

/**
 * BR34: the chain from the FG item through the new components back to the FG item, or null.
 * One recursive query, run under the graph lock. The stored lines of the FG item are replaced by
 * the save, so the walk never follows them (flow.md → Loop check).
 */
export async function findRecipeLoop(
    tx: Prisma.TransactionClient,
    fgId: string,
    componentIds: string[],
): Promise<string[] | null> {
    const [row] = await tx.$queryRaw<Array<{ chain: string[] }>>`
        WITH RECURSIVE reach(item_id, chain) AS (
            SELECT component, ARRAY[${fgId}, component]::text[]
            FROM unnest(${componentIds}::text[]) AS component
            UNION ALL
            SELECT l.component_item_id, reach.chain || l.component_item_id
            FROM production_recipe_lines l
            JOIN reach ON l.recipe_item_id = reach.item_id
            WHERE l.recipe_item_id <> ${fgId} AND cardinality(reach.chain) < ${CHAIN_DEPTH_LIMIT}
        )
        SELECT chain FROM reach WHERE item_id = ${fgId} LIMIT 1`;
    return row?.chain ?? null;
}

/** The 400 of a loop, with the SKUs of the chain (api.md: `details.chain[]`). */
export async function recipeLoopError(tx: Prisma.TransactionClient, chainIds: string[]): Promise<ValidationError> {
    const items = await tx.item.findMany({ where: { id: { in: chainIds } }, select: { id: true, sku: true } });
    const skuById = new Map(items.map((item) => [item.id, item.sku]));
    const chain = chainIds.map((id) => skuById.get(id) ?? id);
    return new ValidationError(`Resep berputar: ${chain.join(" → ")}`, { chain }, 400, "RECIPE_LOOP");
}
