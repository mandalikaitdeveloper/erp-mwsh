import type { Prisma } from "@prisma/client";
import { formatRatio, quantityInItemUnit, type UnitOption } from "@erp/shared/lib/unit-ratio";
import { componentRefusals, optionsOfComponent, type LockedItem } from "../../../../lib/recipe-write.js";

// The stored recipe lines of an FG item as Prodev shows them (S9a BR7): the reference recipe of the options feature and the
// member BOM of the projection feature read the same rows into the same response line. One place keeps both in step.

export const RECIPE_LINE_INCLUDE = { component: { include: { unit: true } } } satisfies Prisma.ProductionRecipeLineInclude;

export type RecipeLineRow = Prisma.ProductionRecipeLineGetPayload<{ include: typeof RECIPE_LINE_INCLUDE }>;

// The line unit of a recipe row (BR37, BR39): the unit name and the value in the item unit. The rule of
// `production/recipe/recipe-write.shared.ts` `lineUnitFields`; a feature does not import another feature (A02).
const lineUnitFields = (row: RecipeLineRow, options: UnitOption[]) => {
    const option = row.unit_id === null ? options[0] : options.find((entry) => entry.unit_id === row.unit_id);
    if (!option) throw new Error(`Recipe line unit ${row.unit_id} is not a unit of its component`);
    return {
        unit_id: row.unit_id,
        unit: row.unit_id === null ? row.component.unit.name : option.name,
        quantity_in_item_unit: formatRatio(quantityInItemUnit(row.quantity.toFixed(6), option.ratio)),
    };
};

const lockedShapeOf = (component: RecipeLineRow["component"]): LockedItem => ({
    id: component.id, sku: component.sku, name: component.name, type: component.type, status: component.status,
    deleted_at: component.deleted_at, version: component.version, is_others: component.is_others,
    plan_purchase: component.plan_purchase, unit: component.unit.name, unit_id: component.unit_id,
    unit_conversion_id: component.unit_conversion_id,
});

/**
 * The response lines of one recipe owner. A line whose component left the recipe rules stays visible and invalid (BR11 of the
 * recipe): `valid` is false with its reason, and the save refuses it. `ownerId` is the FG item that owns the lines.
 */
export const recipeLineResponses = (ownerId: string, lines: RecipeLineRow[], optionsByItem: Map<string, UnitOption[]>) => {
    const components = new Map(lines.map((line) => [line.component_item_id, lockedShapeOf(line.component)]));
    const refusals = componentRefusals(
        ownerId,
        lines.map((line) => ({ component_item_id: line.component_item_id, quantity: Number(line.quantity), use_size_calc: line.use_size_calc })),
        components,
    );
    const reasonAt = new Map(refusals.map((refusal) => [refusal.index, refusal.reason]));
    return lines.map((line, index) => {
        const reason = reasonAt.get(index);
        const unitOptions = optionsOfComponent(optionsByItem, line.component_item_id);
        return {
            id: line.id,
            component_item_id: line.component_item_id,
            component_sku: line.component.sku,
            component_name: line.component.name,
            component_unit: line.component.unit.name,
            component_type: line.component.type,
            quantity: Number(line.quantity),
            ...lineUnitFields(line, unitOptions),
            unit_options: unitOptions,
            use_size_calc: line.use_size_calc,
            valid: reason === undefined,
            invalid_reason: reason === "TRASHED" || reason === "OTHERS" || reason === "NOT_BOUGHT" ? reason : null,
        };
    });
};
