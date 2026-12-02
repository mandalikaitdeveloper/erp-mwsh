import type { FieldPath } from "react-hook-form";
import type {
  RequestCreateFgItemDTO, RequestUpdateFgItemDTO, ResponseItemDTO,
} from "@erp/shared/item/item.schema";
import type { FgBuilderFormValues } from "./builder.schema";
import { itemSupplierBody, toItemSupplierFormRows } from "../../item-supplier-form";

// The builder steps (ui.md → FG Builder). Recipe, forecast, and supplier steps come later.
export const FG_BUILDER_STEPS = ["identitas", "detail", "pembelian", "tinjau"] as const;
export type FgBuilderStep = (typeof FG_BUILDER_STEPS)[number];

// The fields that the step button (Lanjut on Identitas and Detail, Tinjau on Pembelian) validates before it leaves a step.
// The summary step (Tinjau) has none; Tambah or Simpan validates every field on submit.
export const FG_BUILDER_STEP_FIELDS: Record<FgBuilderStep, FieldPath<FgBuilderFormValues>[]> = {
  identitas: ["sku", "name", "category", "unit", "unit_conversion_id"],
  detail: ["size", "gender", "is_others", "status", "description"],
  pembelian: ["plan_purchase", "suppliers"],
  tinjau: [],
};

// Form (strings) → create body (numbers). Called after the form schema validated the input.
// `canEditSuppliers` false omits the rows of a read-only section (BR8); a create is always editable.
export function toFgBuilderRequest(values: FgBuilderFormValues, canEditSuppliers: boolean): RequestCreateFgItemDTO {
  return {
    sku: values.sku,
    name: values.name,
    category: values.category,
    unit: values.unit,
    unit_conversion_id: values.unit_conversion_id ?? null,
    status: values.status,
    description: values.description,
    size: Number(values.size),
    gender: values.gender,
    is_others: values.is_others,
    ...itemSupplierBody(values, canEditSuppliers),
  };
}

// BR20: the edit body has no SKU. The version is the one the editor loaded (D12).
export function toFgBuilderUpdateRequest(
  values: FgBuilderFormValues,
  version: number,
  canEditSuppliers: boolean,
): RequestUpdateFgItemDTO {
  const { sku: _sku, ...body } = toFgBuilderRequest(values, canEditSuppliers);
  return { ...body, version };
}

// BR21: a new item starts with no unit, category, size, or gender. Only status and Others have a default.
export function toFgBuilderFormValues(item: ResponseItemDTO | null): Partial<FgBuilderFormValues> {
  if (!item) {
    return {
      sku: "",
      name: "",
      category: "",
      unit: "",
      unit_conversion_id: null,
      status: "ACTIVE",
      description: "",
      size: "",
      gender: undefined,
      is_others: false,
      plan_purchase: false,
      suppliers: [],
    };
  }
  return {
    sku: item.sku,
    name: item.name,
    category: item.category.name,
    unit: item.unit,
    unit_conversion_id: item.unit_conversion?.id ?? null,
    status: item.status,
    description: item.description ?? "",
    size: item.size === null ? "" : String(item.size),
    gender: item.gender ?? undefined,
    is_others: item.is_others,
    // Purchase data (S2): absent on an older response, so the form starts with the setting off and no rows.
    plan_purchase: item.plan_purchase ?? false,
    suppliers: toItemSupplierFormRows(item.suppliers),
  };
}

// Form field name → builder step. Server detail paths use the same names (FF03).
const STEP_BY_FIELD = new Map<string, FgBuilderStep>([
  ["sku", "identitas"],
  ["name", "identitas"],
  ["category", "identitas"],
  ["unit", "identitas"],
  ["unit_conversion_id", "identitas"],
  ["size", "detail"],
  ["gender", "detail"],
  ["is_others", "detail"],
  ["status", "detail"],
  ["description", "detail"],
  ["plan_purchase", "pembelian"],
]);

// An error with an unknown path opens the first step, where the editor starts.
// Supplier rows report their own paths (`suppliers.1.unit_price`), so the prefix decides the step.
export function stepForError(path: string): FgBuilderStep {
  if (path === "suppliers" || path.startsWith("suppliers.")) return "pembelian";
  return STEP_BY_FIELD.get(path) ?? "identitas";
}
