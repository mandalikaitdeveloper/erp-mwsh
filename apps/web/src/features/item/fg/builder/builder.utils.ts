import type { FieldPath } from "react-hook-form";
import type {
  RequestCreateFgItemDTO, RequestUpdateFgItemDTO, ResponseItemDTO,
} from "@erp/shared/item/item.schema";
import type { FgBuilderFormValues } from "./builder.schema";
import { toItemSupplierFormRows } from "../../item-supplier-form";

// The builder steps of slice 1a (ui.md → FG Builder). Recipe, forecast, and supplier steps come later.
export const FG_BUILDER_STEPS = ["identitas", "detail", "tinjau"] as const;
export type FgBuilderStep = (typeof FG_BUILDER_STEPS)[number];

// The fields that the step button (Lanjut on Identitas, Tinjau on Detail) validates before it leaves a step.
// The summary step (Tinjau) has none; Tambah or Simpan validates every field on submit.
export const FG_BUILDER_STEP_FIELDS: Record<FgBuilderStep, FieldPath<FgBuilderFormValues>[]> = {
  identitas: ["sku", "name", "category", "unit"],
  detail: ["size", "gender", "is_others", "status", "description"],
  tinjau: [],
};

// Form (strings) → create body (numbers). Called after the form schema validated the input.
export function toFgBuilderRequest(values: FgBuilderFormValues): RequestCreateFgItemDTO {
  return {
    sku: values.sku,
    name: values.name,
    category: values.category,
    unit: values.unit,
    status: values.status,
    description: values.description,
    size: Number(values.size),
    gender: values.gender,
    is_others: values.is_others,
  };
}

// BR20: the edit body has no SKU. The version is the one the editor loaded (D12).
export function toFgBuilderUpdateRequest(values: FgBuilderFormValues, version: number): RequestUpdateFgItemDTO {
  const { sku: _sku, ...body } = toFgBuilderRequest(values);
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
  ["size", "detail"],
  ["gender", "detail"],
  ["is_others", "detail"],
  ["status", "detail"],
  ["description", "detail"],
]);

// An error with an unknown path opens the first step, where the editor starts.
export function stepForError(path: string): FgBuilderStep {
  return STEP_BY_FIELD.get(path) ?? "identitas";
}
