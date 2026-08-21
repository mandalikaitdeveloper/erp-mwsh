import { z } from "zod";
import { zDate, zQueryNumber } from "../../lib/boundary.js";
import { PurchaseReceiptType } from "../../enums.js";
import { PurchaseQuantitySchema } from "../po/po.schema.js";

export const RequestPurchaseReceiptSchema = z.object({
  expected_version: z.number().int().positive().optional(),
  idempotency_key: z.string().uuid().optional(),
  warehouse_slug: z.string().trim().min(1).max(255).optional(),
  receipt_date: zDate.optional(),
  receipt_item_slug: z.string().trim().min(1).max(255).optional(),
  reason: z.string().trim().min(1).max(500).optional(),
  notes: z.string().trim().max(2_000).nullable().optional(),
  items: z
    .array(
      z.object({
        po_item_slug: z.string().trim().min(1).max(255),
        qty: PurchaseQuantitySchema,
        over_receipt_reason: z.string().trim().min(1).max(500).optional(),
      }).strict(),
    )
    .min(1)
    .max(100)
    .optional(),
});
export type RequestPurchaseReceiptDTO = z.input<typeof RequestPurchaseReceiptSchema>;

export const ResponsePurchaseReceiptSchema = z.object({
  slug: z.string(), receipt_number: z.string(), po_slug: z.string(),
  warehouse: z.object({ slug: z.string(), name: z.string() }),
  type: z.enum(PurchaseReceiptType),
  receipt_date: zDate,
  original_receipt_date: zDate.nullable(),
  original_period_month: zDate.nullable(),
  notes: z.string().nullable(), created_by: z.string(), created_at: zDate,
  items: z.array(
    z.object({
      slug: z.string(),
      po_item_slug: z.string(),
      rm: z.object({
        slug: z.string(), code: z.string().nullable(), name: z.string(), uom: z.string().nullable(),
      }),
      type: z.enum(PurchaseReceiptType),
      qty: z.number().positive(),
      over_receipt_reason: z.string().nullable(),
      reversal_reason: z.string().nullable(),
      reversal_of_item_slug: z.string().nullable(),
      reversed_by_item_slug: z.string().nullable(),
      is_reversible: z.boolean(),
      created_by: z.string(),
      created_at: zDate,
    }),
  ),
  po_version: z.number().int().positive(),
});
export type ResponsePurchaseReceiptDTO = z.infer<typeof ResponsePurchaseReceiptSchema>;

export const QueryPurchaseReceiptSchema = z.object({
  page: zQueryNumber.pipe(z.number().int().positive()).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().positive().max(100)).default(25).optional(),
  type: z.enum(PurchaseReceiptType).optional(),
});
export type QueryPurchaseReceiptDTO = z.infer<typeof QueryPurchaseReceiptSchema>;

export const ParamPurchaseReceiptSchema = z.object({
  receipt_slug: z.string().trim().min(1).max(255),
});
export type ParamPurchaseReceiptDTO = z.infer<typeof ParamPurchaseReceiptSchema>;
