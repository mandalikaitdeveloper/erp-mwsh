import { z } from "zod";

export const PURCHASE_ORDER_STATUS = ["DRAFT", "ORDERED", "PARTIALLY_RECEIVED", "RECEIVED", "CANCELLED"] as const;
export const PURCHASE_ORDER_SOURCE = ["FORECAST_WORK_ORDER", "MANUAL", "MIXED"] as const;
export const PURCHASE_ORDER_CHANGE_TYPE = ["ORDERED", "AMENDED", "REMAINDER_CANCELLED"] as const;
export const PURCHASE_CURRENCY = ["IDR", "USD", "CNY", "EUR"] as const;

export const PurchaseQuantitySchema = z.coerce.number().finite().min(0.01).max(1_000_000_000)
  .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-8, "Maksimal 2 angka desimal");
export type PurchaseQuantityDTO = z.infer<typeof PurchaseQuantitySchema>;
export const PurchaseExchangeRateSchema = z.coerce.number().finite().min(0.000001).max(1_000_000)
  .refine((value) => Math.abs(value * 1_000_000 - Math.round(value * 1_000_000)) < 1e-6, "Maksimal 6 angka desimal");
export type PurchaseExchangeRateDTO = z.infer<typeof PurchaseExchangeRateSchema>;

export const PurchaseOrderItemInputSchema = z.object({
  item_slug: z.string().trim().min(1).max(255).optional(),
  rm_slug: z.string().trim().min(1).max(255),
  ordered_qty: PurchaseQuantitySchema,
  manual_qty: z.coerce.number().finite().min(0).max(1_000_000_000),
  unit_price: PurchaseQuantitySchema,
  expected_delivery_date: z.coerce.date().nullable().optional(),
  notes: z.string().trim().max(1_000).nullable().optional(),
  override_reason: z.string().trim().min(1).max(500).nullable().optional(),
  allocations: z.array(z.object({
    work_order_id: z.coerce.number().int().positive(),
    allocated_qty: PurchaseQuantitySchema,
  })).max(100),
});
export type PurchaseOrderItemInputDTO = z.input<typeof PurchaseOrderItemInputSchema>;

export const PurchaseOrderCancellationSchema = z.object({
  item_slug: z.string().trim().min(1).max(255),
  cancel_qty: PurchaseQuantitySchema,
  allocation_cancellations: z.array(z.object({
    work_order_id: z.coerce.number().int().positive(),
    cancel_qty: PurchaseQuantitySchema,
  })).max(100),
  manual_cancel_qty: z.coerce.number().finite().min(0).max(1_000_000_000),
});
export type PurchaseOrderCancellationDTO = z.input<typeof PurchaseOrderCancellationSchema>;

export const RequestPurchaseOrderSchema = z.object({
  supplier_slug: z.string().trim().min(1).max(255).optional(),
  po_date: z.coerce.date().optional(),
  expected_delivery_date: z.coerce.date().nullable().optional(),
  currency: z.enum(PURCHASE_CURRENCY).optional(),
  exchange_rate: PurchaseExchangeRateSchema.optional(),
  exchange_rate_date: z.coerce.date().nullable().optional(),
  notes: z.string().trim().max(2_000).nullable().optional(),
  expected_version: z.coerce.number().int().positive().optional(),
  reason: z.string().trim().min(1).max(500).optional(),
  items: z.array(PurchaseOrderItemInputSchema).min(1).max(100).optional(),
  cancellations: z.array(PurchaseOrderCancellationSchema).min(1).max(100).optional(),
});
export type RequestPurchaseOrderDTO = z.input<typeof RequestPurchaseOrderSchema>;

export const QueryPurchaseOrderSchema = z.object({
  search: z.string().trim().max(100).optional(),
  status: z.enum(PURCHASE_ORDER_STATUS).optional(),
  supplier_slug: z.string().trim().min(1).max(255).optional(),
  rm_slug: z.string().trim().min(1).max(255).optional(),
  po_month: z.coerce.number().int().min(1).max(12).optional(),
  po_year: z.coerce.number().int().min(2000).max(2100).optional(),
  open_only: z.coerce.boolean().optional(),
  page: z.coerce.number().int().positive().default(1).optional(),
  take: z.coerce.number().int().positive().max(100).default(25).optional(),
  sort_by: z.enum(["created_at", "po_date", "po_number", "total_amount"]).default("created_at").optional(),
  sort_order: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QueryPurchaseOrderDTO = z.input<typeof QueryPurchaseOrderSchema>;

export const ParamPurchaseOrderSchema = z.object({
  slug: z.string().trim().min(1).max(255),
  rm_slug: z.string().trim().min(1).max(255).optional(),
});
export type ParamPurchaseOrderDTO = z.input<typeof ParamPurchaseOrderSchema>;

export const PurchaseOrderItemResponseSchema = z.object({
  slug: z.string(),
  rm: z.object({ slug: z.string(), code: z.string().nullable(), name: z.string(), uom: z.string().nullable() }),
  ordered_qty: z.number().positive(), net_received_qty: z.number().nonnegative(),
  cancelled_qty: z.number().nonnegative(), open_qty: z.number().nonnegative(),
  manual_qty: z.number().nonnegative(), unit_price: z.number().positive(),
  line_total: z.number().nonnegative(), line_total_idr: z.number().nonnegative(),
  expected_delivery_date: z.coerce.date().nullable(), notes: z.string().nullable(),
  override_reason: z.string().nullable(),
  allocations: z.array(z.object({
    work_order_id: z.number().int().positive(), month: z.number().int().min(1).max(12),
    year: z.number().int().min(2000).max(2100), approved_qty: z.number().nonnegative(),
    allocated_qty: z.number().positive(), cancelled_qty: z.number().nonnegative(), active_qty: z.number().nonnegative(),
  })),
});
export type PurchaseOrderItemResponseDTO = z.infer<typeof PurchaseOrderItemResponseSchema>;

export const PurchaseOrderTimelineEntrySchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("ORDERED"), reason: z.null(), actor: z.string(), created_at: z.coerce.date(),
    before: z.object({ status: z.literal("DRAFT"), version: z.number().int().positive() }),
    after: z.object({ status: z.literal("ORDERED"), version: z.number().int().positive(), po_number: z.string() }),
  }),
  z.object({
    type: z.literal("AMENDED"), reason: z.string().min(1), actor: z.string(), created_at: z.coerce.date(),
    before: z.object({ version: z.number().int().positive(), total_amount: z.number().nonnegative(), total_amount_idr: z.number().nonnegative() }),
    after: z.object({ version: z.number().int().positive(), total_amount: z.number().nonnegative(), total_amount_idr: z.number().nonnegative() }),
  }),
  z.object({
    type: z.literal("REMAINDER_CANCELLED"), reason: z.string().min(1), actor: z.string(), created_at: z.coerce.date(),
    before: z.object({ version: z.number().int().positive(), status: z.enum(PURCHASE_ORDER_STATUS) }),
    after: z.object({ version: z.number().int().positive(), status: z.enum(PURCHASE_ORDER_STATUS) }),
  }),
]);
export type PurchaseOrderTimelineEntryDTO = z.infer<typeof PurchaseOrderTimelineEntrySchema>;

export const PurchaseOrderReceiptSummarySchema = z.object({
  slug: z.string(),
  receipt_number: z.string(),
  type: z.enum(["RECEIPT", "REVERSAL"]),
  warehouse: z.object({ slug: z.string(), name: z.string() }),
  receipt_date: z.coerce.date(),
  original_receipt_slug: z.string().nullable(),
  created_by: z.string(),
  created_at: z.coerce.date(),
  items: z.array(z.object({
    slug: z.string(),
    po_item_slug: z.string(),
    rm: z.object({ slug: z.string(), code: z.string().nullable(), name: z.string(), uom: z.string().nullable() }),
    type: z.enum(["RECEIPT", "REVERSAL"]),
    qty: z.number().positive(),
    over_receipt_reason: z.string().nullable(),
    reversal_reason: z.string().nullable(),
    reversal_of_item_slug: z.string().nullable(),
    reversed_by_item_slug: z.string().nullable(),
    is_reversible: z.boolean(),
    created_by: z.string(),
    created_at: z.coerce.date(),
  })),
});
export type PurchaseOrderReceiptSummaryDTO = z.infer<typeof PurchaseOrderReceiptSummarySchema>;

export const ResponsePurchaseOrderSchema = z.object({
  slug: z.string(),
  po_number: z.string().nullable(),
  supplier: z.object({ slug: z.string(), code: z.string(), name: z.string() }),
  source: z.enum(PURCHASE_ORDER_SOURCE),
  status: z.enum(PURCHASE_ORDER_STATUS),
  currency: z.enum(PURCHASE_CURRENCY),
  exchange_rate: z.number().positive(),
  exchange_rate_date: z.coerce.date().nullable(),
  version: z.number().int().positive(),
  po_date: z.coerce.date(),
  expected_delivery_date: z.coerce.date().nullable(),
  notes: z.string().nullable(),
  total_amount: z.number().nonnegative(),
  total_amount_idr: z.number().nonnegative(),
  ordered_by: z.string().nullable(), ordered_at: z.coerce.date().nullable(),
  cancelled_by: z.string().nullable(), cancelled_at: z.coerce.date().nullable(),
  created_by: z.string(), updated_by: z.string(),
  created_at: z.coerce.date(), updated_at: z.coerce.date(),
  items: z.array(PurchaseOrderItemResponseSchema),
  receipts: z.array(PurchaseOrderReceiptSummarySchema),
  timeline: z.array(PurchaseOrderTimelineEntrySchema),
});
export type ResponsePurchaseOrderDTO = z.infer<typeof ResponsePurchaseOrderSchema>;

export const ResponsePurchaseOrderListRowSchema = z.object({
  slug: z.string(),
  po_number: z.string().nullable(),
  supplier: z.object({ slug: z.string(), code: z.string(), name: z.string() }),
  source: z.enum(PURCHASE_ORDER_SOURCE),
  status: z.enum(PURCHASE_ORDER_STATUS),
  currency: z.enum(PURCHASE_CURRENCY),
  version: z.number().int().positive(),
  po_date: z.coerce.date(),
  expected_delivery_date: z.coerce.date().nullable(),
  total_amount: z.number().nonnegative(),
  total_amount_idr: z.number().nonnegative(),
  created_at: z.coerce.date(),
  updated_at: z.coerce.date(),
  item_count: z.number().int().nonnegative(),
  ordered_qty: z.number().nonnegative(),
  net_received_qty: z.number().nonnegative(),
  cancelled_qty: z.number().nonnegative(),
  open_qty: z.number().nonnegative(),
});
export type ResponsePurchaseOrderListRowDTO = z.infer<typeof ResponsePurchaseOrderListRowSchema>;

export const ResponsePurchaseOrderOpenByRmLineSchema = z.object({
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
});
export type ResponsePurchaseOrderOpenByRmLineDTO = z.infer<typeof ResponsePurchaseOrderOpenByRmLineSchema>;

export const ResponsePurchaseOrderOpenByRmSchema = z.object({
  rm: z.object({
    slug: z.string(), code: z.string().nullable(), name: z.string(), uom: z.string().nullable(),
  }),
  ordered_qty: z.number().nonnegative(),
  net_received_qty: z.number().nonnegative(),
  cancelled_qty: z.number().nonnegative(),
  open_qty: z.number().nonnegative(),
  lines: z.array(ResponsePurchaseOrderOpenByRmLineSchema),
});
export type ResponsePurchaseOrderOpenByRmDTO = z.infer<typeof ResponsePurchaseOrderOpenByRmSchema>;
