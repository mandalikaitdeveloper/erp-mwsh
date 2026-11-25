import { z } from "zod";
import { zDate, zQueryBool, zQueryNumber, withListWindow } from "../../lib/boundary.js";
import {
  PurchaseChargeBilledByEnumSchema,
  PurchaseChargeTreatmentEnumSchema,
  PurchaseOrderChargeTypeEnumSchema,
} from "../../enums.js";

export const QueryChargeCategorySchema = withListWindow(z.object({
  search: z.string().trim().max(100).optional(),
  is_active: zQueryBool.optional(),
  sortBy: z.enum(["name", "created_at"]).optional(),
  sortOrder: z.enum(["asc", "desc"]).optional(),
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().min(1).max(500)).default(20).optional(),
}));
export type QueryChargeCategoryDTO = z.infer<typeof QueryChargeCategorySchema>;

export const ParamChargeCategorySchema = z.object({
  id: zQueryNumber.pipe(z.number().int().positive()),
});
export type ParamChargeCategoryDTO = z.infer<typeof ParamChargeCategorySchema>;

// Zod 4 forbids .partial() on refined objects; the base is exported for the PUT (partial) route.
export const RequestChargeCategoryBaseSchema = z.object({
  name: z.string().trim().min(1, "Nama jenis biaya wajib diisi").max(100),
  treatment: PurchaseChargeTreatmentEnumSchema,
  billed_by: PurchaseChargeBilledByEnumSchema,
  default_charge_type: PurchaseOrderChargeTypeEnumSchema.nullable().optional(),
  default_percent_value: z.number().finite().min(0.01).max(100).nullable().optional(),
  // No .default(): Zod 4 applies defaults inside .partial(), so a PUT without is_active would re-activate. Create defaults to true server-side.
  is_active: z.boolean().optional(),
});
export type RequestChargeCategoryBaseDTO = z.input<typeof RequestChargeCategoryBaseSchema>;
export const RequestChargeCategorySchema = RequestChargeCategoryBaseSchema.superRefine((value, ctx) => {
  if (value.default_percent_value != null && value.default_charge_type !== "PERCENT") {
    ctx.addIssue({ code: "custom", path: ["default_percent_value"], message: "Persentase default hanya untuk tipe Persentase" });
  }
  // po-discount BR1: a discount lowers the supplier payable, so only the supplier bills it.
  if (value.treatment === "DISCOUNT" && value.billed_by !== "SUPPLIER") {
    ctx.addIssue({ code: "custom", path: ["billed_by"], message: "Diskon hanya bisa ditagih oleh Supplier" });
  }
});
export type RequestChargeCategoryDTO = z.input<typeof RequestChargeCategorySchema>;

export const ResponseChargeCategorySchema = z.object({
  id: z.number().int().positive(),
  slug: z.string(),
  name: z.string(),
  treatment: PurchaseChargeTreatmentEnumSchema,
  billed_by: PurchaseChargeBilledByEnumSchema,
  default_charge_type: PurchaseOrderChargeTypeEnumSchema.nullable(),
  default_percent_value: z.number().nullable(),
  is_active: z.boolean(),
  is_system: z.boolean(),
  created_at: zDate,
  updated_at: zDate,
}).strict();
export type ResponseChargeCategoryDTO = z.infer<typeof ResponseChargeCategorySchema>;
