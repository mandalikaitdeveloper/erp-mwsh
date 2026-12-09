import { z } from "zod";
import type { Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { GENDER } from "@erp/shared/enums";
import { RequestCreateFgItemSchema, RequestFgRecipeNewItemSchema } from "@erp/shared/item/item.schema";
import { PRODUCTION_RECIPE_DESCRIPTION_MAX_LENGTH, PRODUCTION_RECIPE_MAX_LINES } from "@erp/shared/production/recipe/recipe.schema";
import { RecipeQuantityTextSchema } from "@/features/production/recipe/recipe-form";
import { ItemSuppliersFormSchema } from "@/features/item/item-supplier-form";
import { ForecastFormSchema } from "./builder-forecast";

const FG_SIZE_MESSAGE = "Ukuran wajib diisi dengan angka bulat lebih dari 0";
const GENDER_MESSAGE = "Gender wajib dipilih";

/** BR21, BR9: a FG size is a whole number above 0. The text must be trimmed before the check. */
export function isFgSizeText(value: string): boolean {
  return /^\d+$/.test(value) && Number(value) > 0;
}

// BR21: size has no default. The form keeps the text (FF04); the converter sends a number.
const sizeText = z.string().trim().refine(isFgSizeText, FG_SIZE_MESSAGE);

export const RECIPE_MIN_LINES_MESSAGE = "Resep minimal punya 1 bahan baku";

// F2: one row of the step "Resep". An existing component holds `component_item_id`; a new RM row holds `new_item`
// (BR51) and an empty `component_item_id`. The field names follow the request (FF03), so a server path such as
// `recipe.items.1.new_item.sku` lands on its field. The quantity is text (FF04, BR3); the unit is null for the item unit (BR37).
const recipeLine = z.object({
  component_item_id: z.string(),
  new_item: RequestFgRecipeNewItemSchema.optional(),
  quantity: RecipeQuantityTextSchema,
  unit_id: z.number().int().positive().nullable(),
  use_size_calc: z.boolean(),
}).superRefine((line, ctx) => {
  if (line.new_item === undefined && !z.guid().safeParse(line.component_item_id).success) {
    ctx.addIssue({ code: "custom", path: ["component_item_id"], message: "Bahan tidak valid" });
  }
});

// BR50: the form accepts an empty step: a create sends no recipe then. `fgBuilderFormSchemaFor` adds the minimum of 1 line.
const recipeForm = z.object({
  description: z.string().trim().max(PRODUCTION_RECIPE_DESCRIPTION_MAX_LENGTH, "Keterangan maksimal 500 karakter"),
  items: z.array(recipeLine).max(PRODUCTION_RECIPE_MAX_LINES, `Resep maksimal ${PRODUCTION_RECIPE_MAX_LINES} bahan`),
});

// BR21: gender has no default. An unset gender is an error, never UNISEX.
// The shared create schema supplies the SKU, name, category, unit, status, Others (BR4, BR5, BR6),
// and the setting `plan_purchase` (BR1, default off). The supplier rows take the form row type (BR2–BR5).
// `recipe` takes the form rows of the step "Resep" instead of the wire body (L397).
export const FgBuilderFormSchema = RequestCreateFgItemSchema.extend({
  size: sizeText,
  gender: z.enum(GENDER, { error: GENDER_MESSAGE }),
  suppliers: ItemSuppliersFormSchema.optional(),
  recipe: recipeForm.optional(),
  // BR12: the step "Forecast" holds text values. The form has them only for an editor with the forecast keys (AC17).
  forecast: ForecastFormSchema.optional(),
});
export type FgBuilderFormValues = z.input<typeof FgBuilderFormSchema>;

/**
 * The schema of one form session. An edit of an item with a stored recipe needs 1 line when the editor changes the step:
 * the Builder never deletes a recipe (BR50, AC110). The locked status New Launching skips the check (BR55).
 */
export function fgBuilderFormSchemaFor(requireRecipeLine: boolean): typeof FgBuilderFormSchema {
  if (!requireRecipeLine) return FgBuilderFormSchema;
  return FgBuilderFormSchema.superRefine((values, ctx) => {
    if (values.status === "NEW_LAUNCHING" || values.recipe === undefined || values.recipe.items.length > 0) return;
    ctx.addIssue({ code: "custom", path: ["recipe", "items"], message: RECIPE_MIN_LINES_MESSAGE });
  });
}

/**
 * The resolver of one form session. The recipe rows count only while the editor can use the step: with the key
 * `production:recipe:write` and a status other than New Launching (BR49, BR55). A hidden or locked row never blocks the save.
 */
export function fgBuilderResolver(requireRecipeLine: boolean, canWriteRecipe: boolean): Resolver<FgBuilderFormValues> {
  const withRecipe = zodResolver(fgBuilderFormSchemaFor(requireRecipeLine));
  const withoutRecipe = zodResolver(FgBuilderFormSchema);
  return (values, context, options) => {
    if (canWriteRecipe && values.status !== "NEW_LAUNCHING") return withRecipe(values, context, options);
    const { recipe: _recipe, ...rest } = values;
    return withoutRecipe(rest, context, options);
  };
}
