import { z } from "zod";
import { zQueryNumber } from "../../lib/boundary.js";
import { ITEM_TYPE, SupplierCurrency } from "../../enums.js";

// S4-1 item identity of the purchase contract (docs/modules/purchase/po-qc-items/api.md → Contract rules, BR18).

// An exact reduced fraction as two digit strings (`RatioText` of lib/unit-ratio.ts): the item-unit quantity of 1 line unit.
// The client multiplies `quantity × n ÷ d` with `quantityInItemUnit`; never through a float (BR8).
const ratioDigits = z.string().regex(/^[1-9]\d*$/, "Rasio harus berupa angka bulat positif");
export const PurchaseRatioTextSchema = z.object({ n: ratioDigits, d: ratioDigits }).strict();
export type PurchaseRatioTextDTO = z.infer<typeof PurchaseRatioTextSchema>;

export const PurchaseUnitRefSchema = z.object({ id: z.number().int().positive(), name: z.string() }).strict();
export type PurchaseUnitRefDTO = z.infer<typeof PurchaseUnitRefSchema>;

// The item of a PO line, candidate, or tracking row. The screens show the SKU (BR18).
export const PurchaseItemRefSchema = z.object({
  id: z.guid(),
  sku: z.string(),
  name: z.string(),
  type: z.enum(ITEM_TYPE),
}).strict();
export type PurchaseItemRefDTO = z.infer<typeof PurchaseItemRefSchema>;

// S4-1 (BR18, AC19): the item field set of every purchase line row (PO line, PO line list row, candidate row,
// approval correction, tracking item, shipment item, Delivery production row). Required since plan T34; the row
// carries no RM or FG identity (N8).
export const purchaseItemIdentityFields = {
  item: PurchaseItemRefSchema,
  // The frozen line factor (BR8): the exact item-unit quantity of 1 line unit.
  item_unit_ratio: PurchaseRatioTextSchema,
  item_unit: PurchaseUnitRefSchema,
  // The row quantity in the item unit (quantity × n ÷ d); whole for an FG item, at most 2 decimals for an RM item (BR15).
  item_unit_qty: z.number().nonnegative(),
};
// The line unit (BR6) as an object. A row whose `unit` is already the line unit name (tracking rows) uses
// `purchaseItemIdentityFields` with `unit_id` instead.
export const purchaseItemLineFields = {
  ...purchaseItemIdentityFields,
  unit: PurchaseUnitRefSchema,
};
// S4-2 transition (api.md → Item identity in QC responses, BR29, L212): the same fields, optional, on the QC incoming
// item and lot, the goods issue lot reference, and the PO detail receipt row. The last S4-2b contract task (T32)
// makes them required and removes the RM and FG fields.
export const purchaseItemLineFieldsOptional = {
  item: PurchaseItemRefSchema.optional(),
  item_unit_ratio: PurchaseRatioTextSchema.optional(),
  item_unit: PurchaseUnitRefSchema.optional(),
  item_unit_qty: z.number().nonnegative().optional(),
  unit: PurchaseUnitRefSchema.optional(),
};

// GET /api/app/purchase/po/item-options: the item picker of the PO line editor and the item filter (BR1, BR6, BR12).
export const QueryPurchaseOrderItemOptionsSchema = z.object({
  supplier_slug: z.string().trim().min(1).max(255),
  // SKU or name.
  search: z.string().trim().max(100).optional(),
  take: zQueryNumber.pipe(z.number().int().min(1).max(50)).default(50),
});
export type QueryPurchaseOrderItemOptionsDTO = z.infer<typeof QueryPurchaseOrderItemOptionsSchema>;

// One unit a line can use: the item unit first with 1/1, then the units of the item's conversion (`unitOptionsFor`).
export const PurchaseOrderItemUnitOptionSchema = z.object({
  unit_id: z.number().int().positive(),
  name: z.string(),
  ratio: PurchaseRatioTextSchema,
}).strict();
export type PurchaseOrderItemUnitOptionDTO = z.infer<typeof PurchaseOrderItemUnitOptionSchema>;

export const ResponsePurchaseOrderItemOptionSchema = z.object({
  item_id: z.guid(),
  sku: z.string(),
  name: z.string(),
  item_type: z.enum(ITEM_TYPE),
  // The item unit.
  unit: PurchaseUnitRefSchema,
  units: z.array(PurchaseOrderItemUnitOptionSchema),
  // Price per item unit of the `item_suppliers` row of the supplier (BR12); null when the row has no price.
  master_price: z.number().nonnegative().nullable(),
  master_currency: z.enum(SupplierCurrency).nullable(),
}).strict();
export type ResponsePurchaseOrderItemOptionDTO = z.infer<typeof ResponsePurchaseOrderItemOptionSchema>;

export const ResponsePurchaseOrderItemOptionsSchema = z.object({
  items: z.array(ResponsePurchaseOrderItemOptionSchema),
}).strict();
export type ResponsePurchaseOrderItemOptionsDTO = z.infer<typeof ResponsePurchaseOrderItemOptionsSchema>;
