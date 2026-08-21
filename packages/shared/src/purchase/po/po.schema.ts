import { z } from "zod";
import { zDate, zQueryNumber, zQueryBool } from "../../lib/boundary.js";
import {
  PurchaseOrderSource,
  PurchaseOrderStatus,
  PurchaseReceiptType,
  SupplierCurrency,
} from "../../enums.js";
export const PurchaseQuantitySchema = z
  .number()
  .finite()
  .min(0.01)
  .max(1_000_000_000)
  .refine(
    (value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-8,
    "Maksimal 2 angka desimal",
  );

export const PurchaseExchangeRateSchema = z
  .number()
  .finite()
  .min(0.000001)
  .max(1_000_000)
  .refine(
    (value) =>
      Math.abs(value * 1_000_000 - Math.round(value * 1_000_000)) < 1e-6,
    "Maksimal 6 angka desimal",
  );

const PurchaseOrderItemInputSchema = z.object({
  item_slug: z.string().trim().min(1).max(255).optional(),
  rm_slug: z.string().trim().min(1).max(255),
  ordered_qty: PurchaseQuantitySchema,
  manual_qty: z.number().min(0).max(1_000_000_000),
  unit_price: PurchaseQuantitySchema,
  expected_delivery_date: zDate.nullable().optional(),
  notes: z.string().trim().max(1_000).nullable().optional(),
  override_reason: z.string().trim().min(1).max(500).nullable().optional(),
  allocations: z
    .array(
      z.object({
        work_order_id: z.number().int().positive(),
        allocated_qty: PurchaseQuantitySchema,
      }),
    )
    .max(100),
});

const PurchaseOrderCancellationSchema = z.object({
  item_slug: z.string().trim().min(1).max(255),
  cancel_qty: PurchaseQuantitySchema,
  allocation_cancellations: z
    .array(
      z.object({
        work_order_id: z.number().int().positive(),
        cancel_qty: PurchaseQuantitySchema,
      }),
    )
    .max(100),
  manual_cancel_qty: z.number().finite().min(0).max(1_000_000_000),
});

export const RequestPurchaseOrderSchema = z.object({
  supplier_slug: z.string().trim().min(1).max(255).optional(),
  po_date: zDate.optional(),
  expected_delivery_date: zDate.nullable().optional(),
  currency: z.enum(SupplierCurrency).optional(),
  exchange_rate: PurchaseExchangeRateSchema.optional(),
  exchange_rate_date: zDate.nullable().optional(),
  notes: z.string().trim().max(2_000).nullable().optional(),
  expected_version: z.number().int().positive().optional(),
  reason: z.string().trim().min(1).max(500).optional(),
  items: z.array(PurchaseOrderItemInputSchema).min(1).max(100).optional(),
  cancellations: z
    .array(PurchaseOrderCancellationSchema)
    .min(1)
    .max(100)
    .optional(),
});
export type RequestPurchaseOrderDTO = z.input<
  typeof RequestPurchaseOrderSchema
>;

export const QueryPurchaseOrderSchema = z.object({
  search: z.string().trim().max(100).optional(),
  status: z.enum(PurchaseOrderStatus).optional(),
  supplier_slug: z.string().trim().min(1).max(255).optional(),
  rm_slug: z.string().trim().min(1).max(255).optional(),
  po_month: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
  po_year: zQueryNumber.pipe(z.number().int().min(2000).max(2100)).optional(),
  open_only: zQueryBool.optional(),
  page: zQueryNumber.pipe(z.number().int().positive()).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().positive().max(100)).default(25).optional(),
  sort_by: z
    .enum(["created_at", "po_date", "po_number", "total_amount"])
    .default("created_at")
    .optional(),
  sort_order: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QueryPurchaseOrderDTO = z.infer<typeof QueryPurchaseOrderSchema>;

export const ParamPurchaseOrderSchema = z.object({
  slug: z.string().trim().min(1).max(255),
  rm_slug: z.string().trim().min(1).max(255).optional(),
});
export type ParamPurchaseOrderDTO = z.infer<typeof ParamPurchaseOrderSchema>;

const PurchaseOrderItemResponseSchema = z.object({
  slug: z.string(),
  rm: z.object({
    slug: z.string(),
    code: z.string().nullable(),
    name: z.string(),
    uom: z.string().nullable(),
  }),
  ordered_qty: z.number().positive(),
  net_received_qty: z.number().nonnegative(),
  cancelled_qty: z.number().nonnegative(),
  open_qty: z.number().nonnegative(),
  manual_qty: z.number().nonnegative(),
  unit_price: z.number().positive(),
  line_total: z.number().nonnegative(),
  line_total_idr: z.number().nonnegative(),
  expected_delivery_date: zDate.nullable(),
  notes: z.string().nullable(),
  override_reason: z.string().nullable(),
  allocations: z.array(
    z.object({
      work_order_id: z.number().int().positive(),
      month: z.number().int().min(1).max(12),
      year: z.number().int().min(2000).max(2100),
      approved_qty: z.number().nonnegative(),
      allocated_qty: z.number().positive(),
      cancelled_qty: z.number().nonnegative(),
      active_qty: z.number().nonnegative(),
    }),
  ),
});
const PurchaseOrderTimelineEntrySchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("ORDERED"),
    reason: z.null(),
    actor: z.string(),
    created_at: zDate,
    before: z.object({
      status: z.literal("DRAFT"),
      version: z.number().int().positive(),
    }),
    after: z.object({
      status: z.literal("ORDERED"),
      version: z.number().int().positive(),
      po_number: z.string(),
    }),
  }),
  z.object({
    type: z.literal("AMENDED"),
    reason: z.string().min(1),
    actor: z.string(),
    created_at: zDate,
    before: z.object({
      version: z.number().int().positive(),
      total_amount: z.number().nonnegative(),
      total_amount_idr: z.number().nonnegative(),
    }),
    after: z.object({
      version: z.number().int().positive(),
      total_amount: z.number().nonnegative(),
      total_amount_idr: z.number().nonnegative(),
    }),
  }),
  z.object({
    type: z.literal("REMAINDER_CANCELLED"),
    reason: z.string().min(1),
    actor: z.string(),
    created_at: zDate,
    before: z.object({
      version: z.number().int().positive(),
      status: z.enum(PurchaseOrderStatus),
    }),
    after: z.object({
      version: z.number().int().positive(),
      status: z.enum(PurchaseOrderStatus),
    }),
  }),
]);
const PurchaseOrderReceiptSummarySchema = z.object({
  slug: z.string(),
  receipt_number: z.string(),
  type: z.enum(PurchaseReceiptType),
  warehouse: z.object({ slug: z.string(), name: z.string() }),
  receipt_date: zDate,
  original_receipt_slug: z.string().nullable(),
  created_by: z.string(),
  created_at: zDate,
  items: z.array(
    z.object({
      slug: z.string(),
      po_item_slug: z.string(),
      rm: z.object({
        slug: z.string(),
        code: z.string().nullable(),
        name: z.string(),
        uom: z.string().nullable(),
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
});
export const ResponsePurchaseOrderSchema = z.object({
  slug: z.string(),
  po_number: z.string().nullable(),
  supplier: z.object({ slug: z.string(), code: z.string(), name: z.string() }),
  source: z.enum(PurchaseOrderSource),
  status: z.enum(PurchaseOrderStatus),
  currency: z.enum(SupplierCurrency),
  exchange_rate: z.number().positive(),
  exchange_rate_date: zDate.nullable(),
  version: z.number().int().positive(),
  po_date: zDate,
  expected_delivery_date: zDate.nullable(),
  notes: z.string().nullable(),
  total_amount: z.number().nonnegative(),
  total_amount_idr: z.number().nonnegative(),
  ordered_by: z.string().nullable(),
  ordered_at: zDate.nullable(),
  cancelled_by: z.string().nullable(),
  cancelled_at: zDate.nullable(),
  created_by: z.string(),
  updated_by: z.string(),
  created_at: zDate,
  updated_at: zDate,
  // Line-level aggregates. Always present, on both the detail and the list
  // response, so one schema covers both (backend-schema-dto: "Single schema
  // for detail AND list items").
  item_count: z.number().int().nonnegative(),
  ordered_qty: z.number().nonnegative(),
  net_received_qty: z.number().nonnegative(),
  cancelled_qty: z.number().nonnegative(),
  open_qty: z.number().nonnegative(),
  // Detail-only collections: the list endpoint omits them to keep its payload
  // and its aggregate-only SQL unchanged.
  items: z.array(PurchaseOrderItemResponseSchema).optional(),
  receipts: z.array(PurchaseOrderReceiptSummarySchema).optional(),
  timeline: z.array(PurchaseOrderTimelineEntrySchema).optional(),
});
export type ResponsePurchaseOrderDTO = z.infer<
  typeof ResponsePurchaseOrderSchema
>;
