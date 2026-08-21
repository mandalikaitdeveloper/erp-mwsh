import { z } from "zod";
import { zDate } from "../../lib/boundary.js";

export const ParamPurchaseOrderOpenByRmSchema = z.object({
  rm_slug: z.string().trim().min(1).max(255),
});
export type ParamPurchaseOrderOpenByRmDTO = z.infer<
  typeof ParamPurchaseOrderOpenByRmSchema
>;

export const ResponsePurchaseOrderOpenByRmSchema = z.object({
  rm: z.object({
    slug: z.string(),
    code: z.string().nullable(),
    name: z.string(),
    uom: z.string().nullable(),
  }),
  ordered_qty: z.number().nonnegative(),
  net_received_qty: z.number().nonnegative(),
  cancelled_qty: z.number().nonnegative(),
  open_qty: z.number().nonnegative(),
  lines: z.array(
    z.object({
      po_slug: z.string(),
      po_number: z.string(),
      po_date: zDate,
      status: z.enum(["ORDERED", "PARTIALLY_RECEIVED"]),
      supplier: z.object({ slug: z.string(), name: z.string() }),
      ordered_qty: z.number().positive(),
      net_received_qty: z.number().nonnegative(),
      cancelled_qty: z.number().nonnegative(),
      open_qty: z.number().positive(),
      uom: z.string().nullable(),
    }),
  ),
});
export type ResponsePurchaseOrderOpenByRmDTO = z.infer<
  typeof ResponsePurchaseOrderOpenByRmSchema
>;
