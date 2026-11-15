import { z } from "zod";
import { zDate } from "../../lib/boundary.js";
import { PurchaseReceiptType } from "../../enums.js";
import { PurchaseOrderQCSummarySchema, PurchaseQuantitySchema } from "../po/po.schema.js";

const ReceiptQuantitySchema = PurchaseQuantitySchema.or(z.literal(0));

// Immutable QC count correction of one receipt item (PurchaseReceiptQuantityCorrection).
const ReceiptQuantityCorrectionSchema = z.object({
  slug: z.string(),
  delta_qty: PurchaseOrderQCSummarySchema.shape.count_adjustment_qty.refine((value) => value !== 0, "Koreksi tidak boleh 0"),
  count_slug: z.string().nullable(),
  reversal_of_slug: z.string().nullable(),
  over_receipt_reason: z.string().nullable(),
  occurred_on: zDate,
  created_by: z.string(),
  created_at: zDate,
});

export const RequestPurchaseReceiptSchema = z.object({
  expected_version: z.number().int().positive().optional(),
  idempotency_key: z.string().uuid().optional(),
  receipt_date: zDate.optional(),
  receipt_item_slug: z.string().trim().min(1).max(255).optional(),
  reason: z.string().trim().min(1).max(500).optional(),
  notes: z.string().trim().max(2_000).nullable().optional(),
  items: z
    .array(
      z.object({
        po_item_slug: z.string().trim().min(1).max(255),
        qty: ReceiptQuantitySchema,
        missing_qty: ReceiptQuantitySchema.optional(),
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
  // Null for a general receipt (IM25): purchase_receipts.warehouse_id is nullable (L041).
  warehouse: z.object({ slug: z.string(), name: z.string() }).nullable(),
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
      qty: z.number().nonnegative(),
      missing_qty: z.number().nonnegative(),
      over_receipt_reason: z.string().nullable(),
      reversal_reason: z.string().nullable(),
      reversal_of_item_slug: z.string().nullable(),
      reversed_by_item_slug: z.string().nullable(),
      is_reversible: z.boolean(),
      created_by: z.string(),
      created_at: zDate,
      // QC links (additive): legacy receipts omit them.
      qc_lot: z.object({ slug: z.string(), lot_code: z.string() }).nullable().optional(),
      quantity_corrections: z.array(ReceiptQuantityCorrectionSchema).optional(),
    }),
  ),
  po_version: z.number().int().positive(),
  qc_incoming: z.object({ slug: z.string(), incoming_number: z.string() }).nullable().optional(),
});
export type ResponsePurchaseReceiptDTO = z.infer<typeof ResponsePurchaseReceiptSchema>;

export const ParamPurchaseReceiptSchema = z.object({
  receipt_slug: z.string().trim().min(1).max(255),
});
export type ParamPurchaseReceiptDTO = z.infer<typeof ParamPurchaseReceiptSchema>;
