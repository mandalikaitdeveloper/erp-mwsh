import { z } from "zod";
import { zDate, zQueryNumber } from "../../lib/boundary.js";
import { PurchaseOrderCategoryEnumSchema, SupplierSourceEnumSchema } from "../../enums.js";
import { IntegrationCatalogCursorSchema, integrationCatalogPageOf } from "../catalog/catalog.schema.js";

// Read-only PO projection for integration clients (docs/modules/integration/purchase-order, contract v1).
// Numbered statuses only: DRAFT and PENDING_APPROVAL have no po_number and never leave the ERP.
export const INTEGRATION_PURCHASE_ORDER_STATUSES = ["ORDERED", "PARTIALLY_RECEIVED", "RECEIVED", "CANCELLED"] as const;
// The list holds only the statuses that can still receive goods (BR4).
export const INTEGRATION_PURCHASE_ORDER_OPEN_STATUSES = ["ORDERED", "PARTIALLY_RECEIVED"] as const;
export const INTEGRATION_PURCHASE_ORDER_DEFAULT_TAKE = 50;

export const QueryIntegrationPurchaseOrderSchema = z.object({
  take: zQueryNumber.pipe(z.number().int().min(1).max(100)).default(INTEGRATION_PURCHASE_ORDER_DEFAULT_TAKE),
  cursor: IntegrationCatalogCursorSchema.optional(),
}).strict().superRefine((query, ctx) => {
  if (query.cursor && query.cursor.mode !== "full") {
    ctx.addIssue({ code: "custom", path: ["cursor"], message: "cursor tidak valid untuk daftar PO" });
  }
});
export type QueryIntegrationPurchaseOrderDTO = z.infer<typeof QueryIntegrationPurchaseOrderSchema>;

// Same bound as purchase_orders.po_number (VarChar(20)).
export const ParamIntegrationPurchaseOrderSchema = z.object({
  po_number: z.string().trim().min(1, "Nomor PO wajib diisi").max(20, "Nomor PO maksimal 20 karakter"),
}).strict();
export type ParamIntegrationPurchaseOrderDTO = z.infer<typeof ParamIntegrationPurchaseOrderSchema>;

const quantity = z.number().nonnegative();

export const ResponseIntegrationPurchaseOrderItemSchema = z.object({
  slug: z.string(),
  rm: z.object({
    slug: z.string(),
    // Line snapshot, else the current RM barcode, else null (BR8).
    code: z.string().nullable(),
    name: z.string(),
    uom: z.string().nullable(),
    category: z.string().nullable(),
  }).strict(),
  ordered_qty: z.number().positive(),
  cancelled_qty: quantity,
  received_qty: quantity,
  missing_qty: quantity,
  open_qty: quantity,
  expected_delivery_date: zDate.nullable(),
}).strict();
export type ResponseIntegrationPurchaseOrderItemDTO = z.infer<typeof ResponseIntegrationPurchaseOrderItemSchema>;

// No price, amount, currency, exchange rate, payment, charge, approval, or actor field (BR6).
export const ResponseIntegrationPurchaseOrderSchema = z.object({
  slug: z.string(),
  po_number: z.string(),
  status: z.enum(INTEGRATION_PURCHASE_ORDER_STATUSES),
  category: PurchaseOrderCategoryEnumSchema,
  version: z.number().int().positive(),
  po_date: zDate,
  expected_delivery_date: zDate.nullable(),
  ordered_at: zDate.nullable(),
  updated_at: zDate,
  supplier: z.object({ code: z.string(), name: z.string(), source: SupplierSourceEnumSchema }).strict(),
  destination_warehouse: z.object({ slug: z.string(), name: z.string() }).strict().nullable(),
  items: z.array(ResponseIntegrationPurchaseOrderItemSchema).min(1),
}).strict();
export type ResponseIntegrationPurchaseOrderDTO = z.infer<typeof ResponseIntegrationPurchaseOrderSchema>;

export const ResponseIntegrationPurchaseOrderPageSchema = integrationCatalogPageOf(ResponseIntegrationPurchaseOrderSchema);
export type ResponseIntegrationPurchaseOrderPageDTO = z.infer<typeof ResponseIntegrationPurchaseOrderPageSchema>;
