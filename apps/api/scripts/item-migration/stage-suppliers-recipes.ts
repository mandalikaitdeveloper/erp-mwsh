import type { Prisma } from "@prisma/client";
import { leadTimeKey } from "./blockers.js";
import type { ControlTotal } from "./control-totals.js";
import { asTotal, chunksOf, SCRIPT_ACTOR, type Stage } from "./stage.js";
import { pairedFgSql } from "./pair-sql.js";

/**
 * Stage 2 (data.md §2, BR7, BR8): item suppliers, then production recipes with their lines.
 * Every source row maps through the identity map, so a paired RM lands on the FG item (BR2).
 */
export const suppliersRecipesStage: Stage = {
    name: "suppliers-recipes",

    async run({ tx, identity, applied, itemIdByRef }) {
        const itemId = (ref: string): string => itemIdByRef.get(ref)!;

        // BR7: one item_suppliers row per supplier_materials row, minus the rows of a DROP_SUPPLIER mapping row.
        const materials = await tx.supplierMaterial.findMany({
            select: { raw_material_id: true, supplier_id: true, unit_price: true, currency: true, min_buy: true, lead_time: true, is_preferred: true, created_at: true, updated_at: true, supplier: { select: { code: true } } },
            orderBy: { id: "asc" },
        });
        const supplierRows: Prisma.ItemSupplierCreateManyInput[] = [];
        for (const row of materials) {
            const item = identity.itemOfRm(row.raw_material_id);
            if (applied.drop.get(item.ref)?.has(row.supplier.code)) continue;
            supplierRows.push({
                item_id: itemId(item.ref), supplier_id: row.supplier_id, unit_price: row.unit_price, currency: row.currency,
                min_buy: row.min_buy,
                // A LEAD_TIME mapping row replaces a lead time that breaks the item rule (BR3); the dry run lists every such row.
                lead_time: applied.lead_time.has(leadTimeKey(item.ref, row.supplier.code)) ? applied.lead_time.get(leadTimeKey(item.ref, row.supplier.code)) : row.lead_time,
                is_preferred: row.is_preferred || applied.preferred.get(item.ref) === row.supplier.code,
                // S12e BR25: the supplier row keeps its source timestamps.
                created_at: row.created_at, updated_at: row.updated_at,
            });
        }
        for (const chunk of chunksOf(supplierRows)) await tx.itemSupplier.createMany({ data: chunk });

        // BR8: a line whose component maps to the recipe's own item is dropped; a recipe with no line left is not created.
        // The unit stays NULL: the unit of the component item (F1 default).
        const recipes = await tx.fGRecipe.findMany({ select: { fg_id: true, description: true, created_at: true, updated_at: true } });
        const lines = await tx.fGRecipeItem.findMany({ select: { fg_id: true, rm_id: true, quantity: true, use_size_calc: true, created_at: true, updated_at: true }, orderBy: { id: "asc" } });
        const keptLines: Prisma.ProductionRecipeLineCreateManyInput[] = [];
        for (const line of lines) {
            const recipeItem = identity.itemOfFg(line.fg_id);
            const component = identity.itemOfRm(line.rm_id);
            if (component.ref === recipeItem.ref) continue;
            // S12e BR25: a line keeps the timestamps of its source line (QA class C22).
            keptLines.push({ recipe_item_id: itemId(recipeItem.ref), component_item_id: itemId(component.ref), quantity: line.quantity, use_size_calc: line.use_size_calc, created_at: line.created_at, updated_at: line.updated_at });
        }
        const recipesWithLines = new Set(keptLines.map((line) => line.recipe_item_id));
        const recipeRows: Prisma.ProductionRecipeCreateManyInput[] = recipes
            .map((recipe) => ({ item_id: itemId(identity.itemOfFg(recipe.fg_id).ref), item_type: "FG" as const, description: recipe.description, created_by: SCRIPT_ACTOR, created_at: recipe.created_at, updated_at: recipe.updated_at }))
            .filter((recipe) => recipesWithLines.has(recipe.item_id));
        for (const chunk of chunksOf(recipeRows)) await tx.productionRecipe.createMany({ data: chunk });
        for (const chunk of chunksOf(keptLines)) await tx.productionRecipeLine.createMany({ data: chunk });
    },

    async totals({ tx, applied }) {
        // The source side reads the legacy tables with its own SQL (not the rows that stage 2 wrote from).
        // A recipe line of a paired FG whose RM is the FG's own pair is the self line of BR8.
        // Q30: the anchor-conversion stage rewrites the line of an anchor member (a member with a yield and a unit, line to the
        // anchor of its own group) to quantity 1 in a piece unit. The totals run after every stage, so the source side counts that line as 1.
        const [recipeSource] = await tx.$queryRaw<Array<{ recipes: number; lines: number; quantity_sum: string }>>`
            SELECT count(DISTINCT i.fg_id)::int AS recipes, count(*)::int AS lines,
                   COALESCE(sum(CASE WHEN EXISTS (
                       SELECT 1 FROM rm_anchor_group_items anchor
                       JOIN rm_anchor_group_items member ON member.group_id = anchor.group_id AND member.role = 'MEMBER' AND member.yield_per_anchor_unit IS NOT NULL
                       JOIN raw_materials member_rm ON member_rm.id = member.rm_id AND member_rm.unit_id IS NOT NULL
                       WHERE anchor.rm_id = i.rm_id AND anchor.role = 'ANCHOR' AND ${pairedFgSql("member_rm")} = i.fg_id
                   ) THEN 1 ELSE i.quantity END), 0)::numeric(30, 6)::text AS quantity_sum
            FROM fg_recipe_items i
            JOIN raw_materials rm ON rm.id = i.rm_id
            WHERE ${pairedFgSql()} IS DISTINCT FROM i.fg_id`;
        const [recipeTarget] = await tx.$queryRaw<Array<{ recipes: number; lines: number; quantity_sum: string }>>`
            SELECT (SELECT count(*) FROM production_recipes)::int AS recipes,
                   (SELECT count(*) FROM production_recipe_lines)::int AS lines,
                   (SELECT COALESCE(sum(quantity), 0) FROM production_recipe_lines)::numeric(30, 6)::text AS quantity_sum`;
        const [legacySuppliers] = await tx.$queryRaw<Array<{ rows: number }>>`SELECT count(*)::int AS rows FROM supplier_materials`;
        const [targetSuppliers] = await tx.$queryRaw<Array<{ rows: number }>>`SELECT count(*)::int AS rows FROM item_suppliers`;
        const dropped = [...applied.drop.values()].reduce((sum, codes) => sum + codes.size, 0);

        return [
            { name: "supplier_rows", source: asTotal(legacySuppliers!.rows - dropped), target: asTotal(targetSuppliers!.rows) },
            { name: "recipes", source: asTotal(recipeSource!.recipes), target: asTotal(recipeTarget!.recipes) },
            { name: "recipe_lines", source: asTotal(recipeSource!.lines), target: asTotal(recipeTarget!.lines) },
            { name: "recipe_quantity_sum", source: recipeSource!.quantity_sum, target: recipeTarget!.quantity_sum },
        ] satisfies ControlTotal[];
    },
};
