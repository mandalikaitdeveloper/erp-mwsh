import { z } from "zod";

export const ParamPurchaseOrderOpenByRmSchema = z.object({
  rm_slug: z.string().trim().min(1).max(255),
});
export type ParamPurchaseOrderOpenByRmDTO = z.input<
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
      po_date: z.coerce.date(),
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
