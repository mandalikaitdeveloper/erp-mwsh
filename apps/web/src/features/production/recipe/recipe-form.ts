import { z } from "zod";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import {
    PRODUCTION_RECIPE_DESCRIPTION_MAX_LENGTH,
    PRODUCTION_RECIPE_MAX_LINES,
    ProductionRecipeQuantitySchema,
    RequestSaveProductionRecipeSchema,
    type RequestSaveProductionRecipeDTO,
} from "@erp/shared/production/recipe/recipe.schema";

// The Indonesian UI writes a decimal comma; the wire takes a number with a dot (BR3).
const QUANTITY_TEXT = /^\d+(?:[.,]\d+)?$/;

export function parseRecipeQuantity(text: string): number {
    return Number(text.trim().replace(",", "."));
}

/** The form text of a stored quantity: the Indonesian decimal comma, like a typed value and every read view (FF04). */
export function recipeQuantityText(quantity: number): string {
    return String(quantity).replace(".", ",");
}

/** The quantity text of a line. The FG Builder step "Resep" uses the same rule and messages (F2, BR52). */
export const RecipeQuantityTextSchema = z.string().trim().superRefine((text, ctx) => {
    if (!QUANTITY_TEXT.test(text)) {
        ctx.addIssue({ code: "custom", message: "Kuantitas wajib berupa angka" });
        return;
    }
    // The shared rule owns the limits (BR3); the form shows its message.
    const parsed = ProductionRecipeQuantitySchema.safeParse(parseRecipeQuantity(text));
    if (!parsed.success) ctx.addIssue({ code: "custom", message: parsed.error.issues[0]?.message ?? "Kuantitas tidak valid" });
});

const RecipeFormLineSchema = z.object({
    component_item_id: z.guid("Bahan tidak valid"),
    quantity: RecipeQuantityTextSchema,
    // BR37: null is the item unit; a number is a unit of the component's conversion (the server checks BR38).
    unit_id: z.number().int().positive().nullable(),
    use_size_calc: z.boolean(),
});

// The version is not a field: the sheet passes the version it loaded to the converter (BR33).
export const RecipeFormSchema = RequestSaveProductionRecipeSchema.omit({ version: true, items: true }).extend({
    description: z.string().trim().max(PRODUCTION_RECIPE_DESCRIPTION_MAX_LENGTH, "Keterangan maksimal 500 karakter"),
    items: z.array(RecipeFormLineSchema)
        .min(1, "Resep minimal punya 1 bahan baku")
        .max(PRODUCTION_RECIPE_MAX_LINES, `Resep maksimal ${PRODUCTION_RECIPE_MAX_LINES} bahan`),
});
export type RecipeFormValues = z.input<typeof RecipeFormSchema>;

// Form text → wire body (numbers, null for a blank description). Call it after the form schema accepted the input.
export function toRecipeSaveRequest(values: RecipeFormValues, version: number): RequestSaveProductionRecipeDTO {
    const description = values.description.trim();
    return {
        version,
        description: description === "" ? null : description,
        items: values.items.map((line) => ({
            component_item_id: line.component_item_id,
            quantity: parseRecipeQuantity(line.quantity),
            unit_id: line.unit_id,
            use_size_calc: line.use_size_calc,
        })),
    };
}

// BR33: a save with an old version answers 409 with the code STALE_VERSION and changes nothing.
export function isStaleRecipeVersion(error: unknown): boolean {
    return error instanceof ApiClientError && error.status === 409 && apiErrorCode(error) === "STALE_VERSION";
}

// BR38: a save line with a unit outside the component's options answers 400 INVALID_RECIPE_UNIT with `details.lines[].index`.
// It returns the line indexes (empty when the details hold none), or null for any other error. Not a Zod issue list, so
// `handleApiFormError` cannot map it.
export function invalidRecipeUnitLines(error: unknown): number[] | null {
    return refusedLineIndexes(error, "INVALID_RECIPE_UNIT");
}

/**
 * The line indexes of a 400 refusal with `details.lines[].index` (INVALID_RECIPE_UNIT, INVALID_RECIPE_COMPONENT).
 * Empty when the details hold none; null for any other error. The FG Builder reads its recipe refusals with it (F2).
 */
export function refusedLineIndexes(error: unknown, code: "INVALID_RECIPE_UNIT" | "INVALID_RECIPE_COMPONENT"): number[] | null {
    if (!(error instanceof ApiClientError) || error.status !== 400 || apiErrorCode(error) !== code) return null;
    const body: unknown = error.body;
    if (typeof body !== "object" || body === null || !("details" in body)) return [];
    const details: unknown = body.details;
    if (typeof details !== "object" || details === null || !("lines" in details) || !Array.isArray(details.lines)) return [];
    const indexes: number[] = [];
    for (const entry of details.lines as unknown[]) {
        if (typeof entry === "object" && entry !== null && "index" in entry && typeof entry.index === "number") indexes.push(entry.index);
    }
    return indexes;
}

// FS09: a refusal names a line by its index. While the save is pending the editor may remove or change lines, so the row
// error shows only when the line at that index is still the submitted one. Otherwise the message goes to the strip.
export function isSubmittedLine(
    current: RecipeFormValues["items"][number] | undefined,
    submitted: RequestSaveProductionRecipeDTO["items"][number] | undefined,
): boolean {
    return current !== undefined && submitted !== undefined
        && current.component_item_id === submitted.component_item_id
        && current.unit_id === (submitted.unit_id ?? null)
        && current.use_size_calc === submitted.use_size_calc
        && parseRecipeQuantity(current.quantity) === submitted.quantity;
}
