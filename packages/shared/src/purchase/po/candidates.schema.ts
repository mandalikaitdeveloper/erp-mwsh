import { z } from "zod";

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
