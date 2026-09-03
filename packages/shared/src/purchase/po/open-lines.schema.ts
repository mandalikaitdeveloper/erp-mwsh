import { z } from "zod";
import { PurchaseOrderCategory } from "../../enums.js";
import { zDate, zQueryNumber } from "../../lib/boundary.js";

export const QueryPurchaseOrderOpenLinesSchema = z.object({
  category: z.enum(PurchaseOrderCategory),
  search: z.string().optional(),
  supplier_slug: z.string().optional(),
  po_month: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
  po_year: zQueryNumber.pipe(z.number().int().min(2000)).optional(),
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().min(1).max(100)).default(25).optional(),
  sort_by: z.enum(["po_date", "po_number"]).default("po_date").optional(),
  sort_order: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QueryPurchaseOrderOpenLinesDTO = z.infer<typeof QueryPurchaseOrderOpenLinesSchema>;

export const ResponsePurchaseOrderOpenLineSchema = z.object({
  po_slug: z.string(),
  po_number: z.string(),
  po_date: zDate,
  estimated_arrival_date: zDate.nullable(),
  status: z.enum(["ORDERED", "PARTIALLY_RECEIVED"]),
  supplier: z.object({ slug: z.string(), name: z.string() }),
  rm: z.object({ slug: z.string(), code: z.string().nullable(), name: z.string() }),
  uom: z.string().nullable(),
  ordered_qty: z.number(),
  net_received_qty: z.number(),
  open_qty: z.number(),
});
export type ResponsePurchaseOrderOpenLineDTO = z.infer<typeof ResponsePurchaseOrderOpenLineSchema>;
