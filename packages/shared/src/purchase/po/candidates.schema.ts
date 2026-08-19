import { z } from "zod";
import { SupplierCurrency } from "../../enums.js";

export const QueryPurchaseRmCandidateSchema = z.object({
  month: z.coerce.number().int().min(1).max(12).optional(),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
});
export type QueryPurchaseRmCandidateDTO = z.input<typeof QueryPurchaseRmCandidateSchema>;

export const ResponsePurchaseRmCandidateSchema = z.object({
  rm_slug: z.string(),
  rm_code: z.string().nullable(),
  rm_name: z.string(),
  uom: z.string().nullable(),
  month: z.number().int(),
  year: z.number().int(),
  approved_qty: z.number(),
});
export type ResponsePurchaseRmCandidateDTO = z.infer<typeof ResponsePurchaseRmCandidateSchema>;

export const ParamPurchaseRmCandidateSchema = z.object({
  rm_slug: z.string().trim().min(1).max(255),
});
export type ParamPurchaseRmCandidateDTO = z.input<typeof ParamPurchaseRmCandidateSchema>;

export const ResponsePurchaseRmSupplierCompareItemSchema = z.object({
  supplier_slug: z.string(),
  supplier_code: z.string().nullable(),
  supplier_name: z.string(),
  currency: z.enum(SupplierCurrency),
  unit_price: z.number(),
  min_buy: z.number().nullable(),
  lead_time: z.number().nullable(),
  is_preferred: z.boolean(),
});
export type ResponsePurchaseRmSupplierCompareItemDTO = z.infer<
  typeof ResponsePurchaseRmSupplierCompareItemSchema
>;

export const ResponsePurchaseRmSupplierCompareSchema = z.object({
  rm_slug: z.string(),
  rm_code: z.string().nullable(),
  rm_name: z.string(),
  uom: z.string().nullable(),
  suppliers: z.array(ResponsePurchaseRmSupplierCompareItemSchema),
});
export type ResponsePurchaseRmSupplierCompareDTO = z.infer<typeof ResponsePurchaseRmSupplierCompareSchema>;
