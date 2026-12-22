import { z } from "zod";
import {
  RequestCreateRmItemSchema, type RequestCreateRmItemDTO, type RequestUpdateRmItemDTO, type ResponseItemDTO,
} from "@erp/shared/item/item.schema";
import { ItemSuppliersFormSchema, itemSupplierBody, toItemSupplierFormRows } from "../item-supplier-form";

const MIN_STOCK_MESSAGE = "Stok minimum harus angka 0 atau lebih";

// The form keeps min stock as text (FF04): "" means no value, a decimal comma is allowed.
const minStockText = z.string().trim().refine((value) => {
  if (value === "") return true;
  const parsed = Number(value.replace(",", "."));
  return Number.isFinite(parsed) && parsed >= 0;
}, MIN_STOCK_MESSAGE);

// The RM form sends the shared create body; min stock and supplier rows differ (text in the form, number on the wire).
// The supplier rows take the form row type: a new row has no currency until a supplier is picked (BR11).
export const RmItemFormSchema = RequestCreateRmItemSchema.extend({
  min_stock: minStockText,
  suppliers: ItemSuppliersFormSchema.optional(),
});
export type RmItemFormValues = z.input<typeof RmItemFormSchema>;

// `canEditSuppliers` false omits the rows of a read-only section, so the stored rows stay (BR8).
export function toRmItemRequest(values: RmItemFormValues, canEditSuppliers: boolean): RequestCreateRmItemDTO {
  return {
    sku: values.sku,
    name: values.name,
    category: values.category,
    unit: values.unit,
    unit_conversion_id: values.unit_conversion_id ?? null,
    status: values.status,
    description: values.description,
    min_stock: values.min_stock === "" ? null : Number(values.min_stock.replace(",", ".")),
    is_others: values.is_others,
    special_test_required: values.special_test_required ?? false,
    ...itemSupplierBody(values, canEditSuppliers),
  };
}

// BR20: the edit body has no SKU. The backend refuses a SKU on update.
export function toRmItemUpdateRequest(values: RmItemFormValues, version: number, canEditSuppliers: boolean): RequestUpdateRmItemDTO {
  const { sku: _sku, ...body } = toRmItemRequest(values, canEditSuppliers);
  return { ...body, version };
}

export function toRmItemFormValues(item: ResponseItemDTO | null): RmItemFormValues {
  if (!item) {
    return {
      sku: "",
      name: "",
      category: "",
      unit: "",
      unit_conversion_id: null,
      status: "ACTIVE",
      description: "",
      min_stock: "",
      is_others: false,
      special_test_required: false,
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
    min_stock: item.min_stock === null ? "" : String(item.min_stock),
    is_others: item.is_others ?? false,
    special_test_required: item.special_test_required ?? false,
    suppliers: toItemSupplierFormRows(item.suppliers),
  };
}
