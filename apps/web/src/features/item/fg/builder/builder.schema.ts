import { z } from "zod";
import { GENDER } from "@erp/shared/enums";
import { RequestCreateFgItemSchema } from "@erp/shared/item/item.schema";

const FG_SIZE_MESSAGE = "Ukuran wajib diisi dengan angka bulat lebih dari 0";
const GENDER_MESSAGE = "Gender wajib dipilih";

// BR21: size has no default. The form keeps the text (FF04); the converter sends a number.
const sizeText = z.string().trim().refine((value) => /^\d+$/.test(value) && Number(value) > 0, FG_SIZE_MESSAGE);

// BR21: gender has no default. An unset gender is an error, never UNISEX.
// The shared create schema supplies the SKU, name, category, unit, status, and Others rules (BR4, BR5, BR6).
export const FgBuilderFormSchema = RequestCreateFgItemSchema.extend({
  size: sizeText,
  gender: z.enum(GENDER, { error: GENDER_MESSAGE }),
});
export type FgBuilderFormValues = z.input<typeof FgBuilderFormSchema>;
