import { z } from "zod";
import {
    RequestGeneralItemSchema,
    type RequestGeneralItemDTO,
    type ResponseGeneralItemDTO,
} from "@erp/shared/purchase/general-item/general-item.schema";

// The form keeps the category as text ("" = none); the wire body sends null for an empty category.
export const GeneralItemFormSchema = RequestGeneralItemSchema.extend({
    category: z.string({ message: "Kategori wajib berupa teks" }).trim().max(255, "Kategori maksimal 255 karakter"),
});
export type GeneralItemFormValues = z.input<typeof GeneralItemFormSchema>;

export const EMPTY_GENERAL_ITEM_FORM: GeneralItemFormValues = { sku: "", name: "", unit: "", category: "", status: "ACTIVE" };

export function toGeneralItemRequest(values: GeneralItemFormValues): RequestGeneralItemDTO {
    const category = values.category?.trim() ?? "";
    return {
        sku: values.sku.trim(),
        name: values.name.trim(),
        unit: values.unit.trim(),
        category: category === "" ? null : category,
        status: values.status ?? "ACTIVE",
    };
}

export function toGeneralItemFormValues(item: ResponseGeneralItemDTO): GeneralItemFormValues {
    return {
        sku: item.sku,
        name: item.name,
        unit: item.unit ?? "",
        category: item.category?.name ?? "",
        status: item.status,
    };
}
