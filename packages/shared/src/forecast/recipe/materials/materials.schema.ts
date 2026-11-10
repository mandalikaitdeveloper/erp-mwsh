import { z } from "zod";
import { SupplierCurrency } from "../../../enums.js";
import {
  QueryFGRecipeBOMSchema,
  ResponseFGRecipeBOMSchema,
} from "../recipe.schema.js";

export const QueryRecipeMaterialSchema = QueryFGRecipeBOMSchema;
export type QueryRecipeMaterialDTO = z.infer<typeof QueryRecipeMaterialSchema>;

export const ParamRecipeMaterialSchema = z.object({
  rm_slug: z.string().trim().min(1).max(255),
});
export type ParamRecipeMaterialDTO = z.infer<typeof ParamRecipeMaterialSchema>;

const commercialSchema = z.object({
  supplier: z.string().nullable(),
  category: z.string().nullable(),
  source: z.string().nullable(),
  price: z.number().finite().nullable(),
  currency: z.enum(SupplierCurrency).nullable(),
});

const totalsEntrySchema = z.object({
  month: z.number().int().min(1).max(12),
  year: z.number().int(),
  value: z.number().finite(),
  complete: z.boolean(),
});

const allocationSchema = z.object({
  fg_slug: z.string(),
  fg_code: z.string(),
  fg_name: z.string(),
  history: ResponseFGRecipeBOMSchema.shape.history,
  monthly: ResponseFGRecipeBOMSchema.shape.forecast,
  safety_stock: ResponseFGRecipeBOMSchema.shape.safety_stock,
  safety_stock_outlet: ResponseFGRecipeBOMSchema.shape.safety_stock.optional(),
  total_safety_stock: ResponseFGRecipeBOMSchema.shape.safety_stock.optional(),
});

const materialFields = {
  material: z.object({
    slug: z.string(),
    barcode: z.string().nullable(),
    name: z.string(),
    unit: z.string().nullable(),
  }),
  period: QueryFGRecipeBOMSchema,
  stock: z.number().finite(),
  total_requirement: z.number().finite(),
  stock_gap: z.number().finite(),
  complete: z.boolean(),
  affected_fg_count: z.number().int().nonnegative(),
  allocations: z.array(allocationSchema),
  // Source of every safety_stock on this read (see ResponseFGRecipeBOMSchema).
  safety_source: ResponseFGRecipeBOMSchema.shape.safety_source,
  safety_window_months: ResponseFGRecipeBOMSchema.shape.safety_window_months,
  totals: z.object({
    history: z.array(totalsEntrySchema),
    monthly: z.array(totalsEntrySchema),
    safety_stock: z.object({ value: z.number().finite(), complete: z.boolean() }),
    safety_stock_outlet: z.object({ value: z.number().finite(), complete: z.boolean() }).optional(),
    total_safety_stock: z.object({ value: z.number().finite(), complete: z.boolean() }).optional(),
  }),
};

export const ResponseRecipeMaterialSchema = z.discriminatedUnion("commercial_access", [
  z.object({ ...materialFields, commercial_access: z.literal(false) }).strict(),
  z.object({ ...materialFields, commercial_access: z.literal(true), commercial: commercialSchema }).strict(),
]);
export type ResponseRecipeMaterialDTO = z.infer<typeof ResponseRecipeMaterialSchema>;
