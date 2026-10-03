import type { RecipeItemDTO } from "@erp/shared/inventory/fg/builder/builder.schema";
import type { FGBuilderFormValues } from "./builder.schema";

export const toggleRecipe = (values: FGBuilderFormValues, enabled: boolean): FGBuilderFormValues => ({
  ...values,
  has_recipe: enabled,
  recipe: enabled ? values.recipe ?? { items: [] } : null,
});

export const togglePairing = (values: FGBuilderFormValues, enabled: boolean): FGBuilderFormValues => {
  const { paired_rm_quantity, paired_rm_suppliers, ...rest } = values;
  return enabled
    ? { ...rest, create_paired_rm: true, paired_rm_quantity: paired_rm_quantity ?? 1, paired_rm_suppliers: paired_rm_suppliers ?? [] }
    : { ...rest, create_paired_rm: false, recipe: values.has_recipe ? values.recipe : null };
};

export const switchRecipeMode = (item: RecipeItemDTO, mode: RecipeItemDTO["mode"]): RecipeItemDTO => {
  const common = { quantity: item.quantity, use_size_calc: item.use_size_calc ?? false };
  return mode === "NEW"
    ? { ...common, mode, rm: { name: "", unit: "", is_others: false } }
    : { ...common, mode, rm_slug: "" };
};

export const stepForError = (path: string): "product" | "recipe" | "materials" | "forecast" => {
  if (path.startsWith("fg.forecast_group")) return "forecast";
  if (path.startsWith("paired_rm_suppliers") || /^recipe\.items\.\d+\.rm\.suppliers(?:\.|$)/.test(path)) return "materials";
  if (path.startsWith("recipe") || path === "paired_rm_quantity") return "recipe";
  return "product";
};
