import { z } from "zod";
import { GENDER } from "@erp/shared/enums";
import { RequestCreateFgItemSchema } from "@erp/shared/item/item.schema";
import { ItemSuppliersFormSchema } from "../../item-supplier-form";

const FG_SIZE_MESSAGE = "Ukuran wajib diisi dengan angka bulat lebih dari 0";
const GENDER_MESSAGE = "Gender wajib dipilih";

/** BR21, BR9: a FG size is a whole number above 0. The text must be trimmed before the check. */
export function isFgSizeText(value: string): boolean {
  return /^\d+$/.test(value) && Number(value) > 0;
}

// BR21: size has no default. The form keeps the text (FF04); the converter sends a number.
const sizeText = z.string().trim().refine(isFgSizeText, FG_SIZE_MESSAGE);

// BR21: gender has no default. An unset gender is an error, never UNISEX.
// The shared create schema supplies the SKU, name, category, unit, status, Others (BR4, BR5, BR6),
// and the setting `plan_purchase` (BR1, default off). The supplier rows take the form row type (BR2–BR5).
export const FgBuilderFormSchema = RequestCreateFgItemSchema.extend({
  size: sizeText,
  gender: z.enum(GENDER, { error: GENDER_MESSAGE }),
  suppliers: ItemSuppliersFormSchema.optional(),
});
export type FgBuilderFormValues = z.input<typeof FgBuilderFormSchema>;
