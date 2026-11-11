import { zodResolver } from "@hookform/resolvers/zod";
import { set, type Resolver } from "react-hook-form";
import type { SupplierCurrencyDTO } from "@erp/shared/enums";
import type { RequestFGBuilderDTO } from "@erp/shared/inventory/fg/builder/builder.schema";
import { toSupplierRequests, type FormConversion, type FormIssue, type SupplierRowFormValues } from "@/features/inventory/rm/rm.schema";
import { FGBuilderFormSchema, type FGBuilderFormValues, type RecipeItemFormValues } from "./builder.schema";

// Supplier rows (BR11): a row for a new supplier starts with that supplier's currency;
// a row for an existing supplier has no currency until the supplier is picked.
export const newInlineSupplierRow = (isPreferred: boolean): SupplierRowFormValues => ({
  supplier: { name: "", country: "Indonesia", source: "LOCAL", currency: "IDR" },
  currency: "IDR",
  unit_price: 0,
  is_preferred: isPreferred,
});

export const newExistingSupplierRow = (isPreferred: boolean): SupplierRowFormValues => ({
  supplier_slug: "",
  unit_price: 0,
  is_preferred: isPreferred,
});

// The request DTO always carries currency (BR3, H06): a row without it is refused with a field error on that row.
export function toFGBuilderRequest(values: FGBuilderFormValues): FormConversion<RequestFGBuilderDTO> {
  const issues: FormIssue[] = [];
  const convertRows = (rows: SupplierRowFormValues[] | undefined, path: string) => {
    if (rows === undefined) return undefined;
    const converted = toSupplierRequests(rows, path);
    if (converted.ok) return converted.body;
    issues.push(...converted.issues);
    return undefined;
  };
  const paired_rm_suppliers = convertRows(values.paired_rm_suppliers, "paired_rm_suppliers");
  const recipe = values.recipe
    ? {
      ...values.recipe,
      items: values.recipe.items.map((item, index) => item.mode === "NEW"
        ? { ...item, rm: { ...item.rm, suppliers: convertRows(item.rm.suppliers, `recipe.items.${index}.rm.suppliers`) } }
        : item),
    }
    : values.recipe;
  return issues.length > 0 ? { ok: false, issues } : { ok: true, body: { ...values, paired_rm_suppliers, recipe } };
}

// The shared schema already refuses a row without currency; this shows the Indonesian message on that row.
// reason: the shared schema is typed on the request DTO, the form values widen the row currency.
const sharedResolver = zodResolver(FGBuilderFormSchema) as unknown as Resolver<FGBuilderFormValues>;
export const fgBuilderResolver: Resolver<FGBuilderFormValues> = async (values, context, options) => {
  const result = await sharedResolver(values, context, options);
  const converted = toFGBuilderRequest(values);
  if (!converted.ok) {
    for (const issue of converted.issues) set(result.errors, issue.path, { type: "required", message: issue.message });
  }
  return result;
};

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

export const switchRecipeMode = (item: RecipeItemFormValues, mode: RecipeItemFormValues["mode"]): RecipeItemFormValues => {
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
