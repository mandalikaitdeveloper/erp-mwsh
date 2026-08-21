import { z } from "zod";
import { SupplierCurrency } from "../../enums.js";

export const ParamPurchaseRmSupplierCompareSchema = z.object({
  rm_slug: z.string().trim().min(1).max(255),
});
export type ParamPurchaseRmSupplierCompareDTO = z.infer<
  typeof ParamPurchaseRmSupplierCompareSchema
>;

export const ResponsePurchaseRmSupplierCompareSchema = z.object({
  rm_slug: z.string(),
  rm_code: z.string().nullable(),
  rm_name: z.string(),
  uom: z.string().nullable(),
  suppliers: z.array(
    z.object({
      supplier_slug: z.string(),
      supplier_code: z.string().nullable(),
      supplier_name: z.string(),
      currency: z.enum(SupplierCurrency),
      unit_price: z.number(),
      min_buy: z.number().nullable(),
      lead_time: z.number().nullable(),
      is_preferred: z.boolean(),
    }),
  ),
});
export type ResponsePurchaseRmSupplierCompareDTO = z.infer<
  typeof ResponsePurchaseRmSupplierCompareSchema
>;
