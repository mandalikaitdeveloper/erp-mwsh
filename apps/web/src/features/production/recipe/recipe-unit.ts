import { UnitRatioError, formatRatio, quantityInItemUnit } from "@erp/shared/lib/unit-ratio";
import { ProductionRecipeQuantitySchema, type ProductionRecipeUnitOptionDTO } from "@erp/shared/production/recipe/recipe.schema";
import { parseRecipeQuantity } from "./recipe-form";

// BR37, BR39, BR43: the unit of a recipe line. The web app never computes with floats here:
// the preview multiplies exact fractions (shared helper) and only formats the rounded text.

const QUANTITY_TEXT = /^\d+(?:[.,]\d+)?$/;

/** Writes a plain decimal text ("1234.5") the Indonesian way ("1.234,5"). It works on the text, so it never loses digits. */
export function formatDecimalId(text: string): string {
    const [whole = "0", fraction] = text.split(".");
    const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    return fraction ? `${grouped},${fraction}` : grouped;
}

/** The option of a line: the item unit (the first option) for a null or unknown `unit_id`; null when the component has no options. */
export function selectedUnitOption(
    options: readonly ProductionRecipeUnitOptionDTO[],
    unitId: number | null,
): ProductionRecipeUnitOptionDTO | null {
    const first = options[0] ?? null;
    if (unitId === null) return first;
    return options.find((option) => option.unit_id === unitId) ?? first;
}

/** The value of the unit select. The item unit option has its own id; the form keeps null for it. */
export function unitSelectValue(options: readonly ProductionRecipeUnitOptionDTO[], unitId: number | null): string {
    const option = selectedUnitOption(options, unitId);
    return option ? String(option.unit_id) : "";
}

/** The form value of a chosen select value: null for the item unit (BR37), else the unit id. */
export function unitIdFromSelectValue(options: readonly ProductionRecipeUnitOptionDTO[], value: string): number | null {
    const unitId = Number(value);
    return unitId === options[0]?.unit_id ? null : unitId;
}

/**
 * The value in the item unit under the quantity of the sheet (ui.md F1: "= 0,001437 KG"), as Indonesian text.
 * Null when the line uses the item unit, the unit is unknown, or the quantity is empty or invalid.
 */
export function previewInItemUnit(
    quantityText: string,
    unitId: number | null,
    options: readonly ProductionRecipeUnitOptionDTO[],
): string | null {
    const option = unitId === null ? null : options.find((candidate) => candidate.unit_id === unitId);
    if (!option || option.unit_id === options[0]?.unit_id) return null;

    const text = quantityText.trim();
    if (!QUANTITY_TEXT.test(text)) return null;
    if (!ProductionRecipeQuantitySchema.safeParse(parseRecipeQuantity(text)).success) return null;
    try {
        return formatDecimalId(formatRatio(quantityInItemUnit(text.replace(",", "."), option.ratio)));
    } catch (error) {
        if (error instanceof UnitRatioError) return null;
        throw error;
    }
}

type LineUnitFields = {
    component_unit: string;
    unit_id?: number | null;
    quantity_in_item_unit?: string;
};

/** The second value of a read line: "0,001437 KG". Null for the item unit or a response without the unit fields (BR43). */
export function itemUnitValueText(line: LineUnitFields): string | null {
    if (line.unit_id === null || line.unit_id === undefined || line.quantity_in_item_unit === undefined) return null;
    return `${formatDecimalId(line.quantity_in_item_unit)} ${line.component_unit}`;
}
