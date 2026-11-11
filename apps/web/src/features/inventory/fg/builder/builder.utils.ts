import type { SupplierCurrencyDTO } from "@erp/shared/enums";
import type { RecipeItemDTO } from "@erp/shared/inventory/fg/builder/builder.schema";
import type { RequestSupplierMaterialDTO } from "@erp/shared/inventory/rm/rm.schema";
import type { FGBuilderFormValues } from "./builder.schema";

// Supplier rows (BR11): a row for a new supplier starts with that supplier's currency;
// a row for an existing supplier gets its currency when the supplier is picked.
export const newInlineSupplierRow = (isPreferred: boolean): RequestSupplierMaterialDTO => ({
  supplier: { name: "", country: "Indonesia", source: "LOCAL", currency: "IDR" },
  currency: "IDR",
  unit_price: 0,
  is_preferred: isPreferred,
});

export const newExistingSupplierRow = (isPreferred: boolean): RequestSupplierMaterialDTO => ({
  supplier_slug: "",
  unit_price: 0,
  is_preferred: isPreferred,
});

export const currencyOfSupplier = (
  suppliers: readonly { slug: string; currency: SupplierCurrencyDTO }[],
  slug: string,
): SupplierCurrencyDTO | undefined => suppliers.find((supplier) => supplier.slug === slug)?.currency;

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
