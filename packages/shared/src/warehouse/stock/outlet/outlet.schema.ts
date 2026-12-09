import { z } from "zod";
import { zDate, zListTake, zQueryNumber, withListWindow } from "../../../lib/boundary.js";
import { zPaginated } from "../../../lib/paginated.js";
import {
  FGStockQuantitySchema,
  StockBusinessDateSchema,
  StockNotesSchema,
  StockReasonSchema,
  StockSlugSchema,
} from "../../../inventory/stock-condition/stock-condition.schema.js";
import { ResponseTableReportSchema } from "../../../report/report.schema.js";
import { ResponseItemStockConditionDocumentSchema } from "../condition/condition.schema.js";
import {
  ITEM_STOCK_ADJUST_MODE,
  ITEM_STOCK_QTY_MAX,
  QueryItemStockCardFieldsSchema,
  ResponseItemStockCardMovementSchema,
  ResponseItemStockCardSchema,
  checkMonthRange,
} from "../stock/stock.schema.js";

// Outlet item stock contract (docs/modules/warehouse/item-stock/api.md → S7f delta; ADR 0028).
// An outlet is the second location kind of item stock. Only FG items, GOOD and RETURN conditions (BR76).
// No body or query takes a Warehouse, a month for a write, a time, or a condition other than the one the route fixes.
// The server computes every quantity, status, and actor. The unrefined base is exported where a refine exists (L397).

const idempotencyKey = z.uuid("Idempotency key harus UUID");
const itemId = z.string().trim().min(1, "Item tidak valid").max(64, "Item tidak valid");
const quantity = z.number().finite().min(0);
const search = z
  .string()
  .trim()
  .max(100, "Pencarian maksimal 100 karakter")
  .transform((value) => value || undefined)
  .optional();
const outletSlug = StockSlugSchema;

const OutletReferenceSchema = z.strictObject({ slug: z.string(), code: z.string(), name: z.string() });
const ItemReferenceSchema = z.strictObject({ id: z.string(), sku: z.string(), name: z.string() });

// ─── Query: Daftar ───────────────────────────────────────────────────────
export const QueryItemStockOutletSchema = withListWindow(z.object({
  search,
  outlet: outletSlug.optional(),
  page: zQueryNumber.pipe(z.number().int("Halaman harus bilangan bulat").min(1, "Halaman minimal 1")).default(1),
  take: zListTake,
}));
export type QueryItemStockOutletDTO = z.infer<typeof QueryItemStockOutletSchema>;

// One row per outlet and item with a balance above 0 (BR76). `return_available_qty` is RETURN minus its reserved part (BR78).
export const ResponseItemStockOutletItemSchema = z.strictObject({
  outlet: OutletReferenceSchema,
  item: ItemReferenceSchema,
  good_qty: quantity,
  return_qty: quantity,
  return_reserved_qty: quantity,
  return_available_qty: quantity,
  total_qty: quantity,
});
export type ResponseItemStockOutletItemDTO = z.infer<typeof ResponseItemStockOutletItemSchema>;

export const ResponseItemStockOutletListSchema = zPaginated(ResponseItemStockOutletItemSchema);
export type ResponseItemStockOutletListDTO = z.infer<typeof ResponseItemStockOutletListSchema>;

// ─── Report: the list filters and the output format (BR36) ───────────────
// A report covers every row of the view, up to the cap of REPORT_MAX_ROWS: no page and no take.
export const ITEM_STOCK_OUTLET_REPORT_FORMATS = ["csv", "print"] as const;
export const QueryItemStockOutletReportSchema = z.strictObject({
  search,
  outlet: outletSlug.optional(),
  format: z.enum(ITEM_STOCK_OUTLET_REPORT_FORMATS, { error: "Format laporan harus csv atau print" }),
});
export type QueryItemStockOutletReportDTO = z.infer<typeof QueryItemStockOutletReportSchema>;

// The print window and the CSV share the table report shape of the item stock tabs.
export const ResponseItemStockOutletReportSchema = ResponseTableReportSchema;
export type ResponseItemStockOutletReportDTO = z.infer<typeof ResponseItemStockOutletReportSchema>;

// ─── Options: live outlets ───────────────────────────────────────────────
export const QueryItemStockOutletOptionSchema = z.object({
  search,
  take: zQueryNumber.pipe(z.number().int("Jumlah harus bilangan bulat").min(1, "Jumlah minimal 1").max(500, "Jumlah maksimal 500")).default(100),
});
export type QueryItemStockOutletOptionDTO = z.infer<typeof QueryItemStockOutletOptionSchema>;

export const ResponseItemStockOutletOptionSchema = OutletReferenceSchema;
export type ResponseItemStockOutletOptionDTO = z.infer<typeof ResponseItemStockOutletOptionSchema>;

// ─── Kartu Stok of one item at one outlet ────────────────────────────────
export const ParamItemStockOutletCardSchema = z.object({ itemId: z.guid("Item tidak valid") });
export type ParamItemStockOutletCardDTO = z.infer<typeof ParamItemStockOutletCardSchema>;

// The Kartu Stok range rules of the Warehouse card apply; the location is an outlet slug and the condition is GOOD or RETURN (BR76).
export const ITEM_STOCK_OUTLET_CONDITIONS = ["GOOD", "RETURN"] as const;
export const QueryItemStockOutletCardSchema = withListWindow(
  QueryItemStockCardFieldsSchema.omit({ location_slug: true, stock_condition: true })
    .extend({
      outlet: outletSlug,
      stock_condition: z.enum(ITEM_STOCK_OUTLET_CONDITIONS, { error: "Kondisi harus GOOD atau RETURN" }).default("GOOD"),
    })
    .superRefine(checkMonthRange),
);
export type QueryItemStockOutletCardDTO = z.infer<typeof QueryItemStockOutletCardSchema>;

// S7g: a movement of a sales import names its import, so the row shows the sales date and links to it (BR96).
// Optional and nullable (L212): the lock is additive for apps/api, which fills it later.
export const ResponseItemStockOutletCardSalesImportSchema = z.strictObject({
  slug: z.string(),
  document_number: z.string(),
  sales_date: StockBusinessDateSchema,
});
export type ResponseItemStockOutletCardSalesImportDTO = z.infer<typeof ResponseItemStockOutletCardSalesImportSchema>;

export const ResponseItemStockOutletCardMovementSchema = ResponseItemStockCardMovementSchema.extend({
  sales_import: ResponseItemStockOutletCardSalesImportSchema.nullable().optional(),
});
export type ResponseItemStockOutletCardMovementDTO = z.infer<typeof ResponseItemStockOutletCardMovementSchema>;

// Same shape as the Warehouse card; `location` and `locations` name outlets. Each row adds `sales_import`.
export const ResponseItemStockOutletCardSchema = ResponseItemStockCardSchema.extend({
  items: z.array(ResponseItemStockOutletCardMovementSchema),
});
export type ResponseItemStockOutletCardDTO = z.infer<typeof ResponseItemStockOutletCardSchema>;

// ─── Request: Adjust (BR81) ──────────────────────────────────────────────
// A signed whole number: above 0 adds GOOD, below 0 removes GOOD. The server posts GOOD only (BR76).
export const ItemStockOutletAdjustQtySchema = z
  .number("Qty harus berupa angka")
  .finite()
  .int("Qty FG harus bilangan bulat")
  .min(-ITEM_STOCK_QTY_MAX, "Qty melebihi batas maksimum")
  .max(ITEM_STOCK_QTY_MAX, "Qty melebihi batas maksimum")
  .refine((value) => value !== 0, "Qty tidak boleh 0");
export type ItemStockOutletAdjustQtyDTO = z.infer<typeof ItemStockOutletAdjustQtySchema>;

export const RequestItemStockOutletAdjustSchema = z.strictObject({
  item_id: itemId,
  outlet_slug: outletSlug,
  qty: ItemStockOutletAdjustQtySchema,
  reason: StockReasonSchema,
  idempotency_key: idempotencyKey,
});
export type RequestItemStockOutletAdjustDTO = z.input<typeof RequestItemStockOutletAdjustSchema>;

export const ResponseItemStockOutletAdjustSchema = z.object({
  movement: z.object({
    id: z.number().int(),
    item_id: z.string(),
    outlet_slug: z.string(),
    created_at: zDate,
    movement_type: z.enum(ITEM_STOCK_ADJUST_MODE),
    qty: z.number().finite().positive(),
    qty_before: quantity,
    qty_after: quantity,
  }),
  replayed: z.boolean(),
});
export type ResponseItemStockOutletAdjustDTO = z.infer<typeof ResponseItemStockOutletAdjustSchema>;

// ─── Request: condition move GOOD to RETURN, and its reversal (BR80) ─────
// The body names no condition: the route fixes GOOD to RETURN. The service checks the date window with `conditionDateBounds`.
// The schema has no cross-field rule, so no refine wraps it and a form can use .pick() or .extend() on it (L397).
export const RequestItemStockOutletConditionSchema = z.strictObject({
  item_id: itemId,
  outlet_slug: outletSlug,
  occurred_on: StockBusinessDateSchema,
  qty: FGStockQuantitySchema,
  reason: StockReasonSchema,
  notes: StockNotesSchema.optional(),
  idempotency_key: idempotencyKey,
});
export type RequestItemStockOutletConditionDTO = z.input<typeof RequestItemStockOutletConditionSchema>;

export const RequestItemStockOutletConditionReverseSchema = z.strictObject({
  expected_version: z.number().int("Versi harus bilangan bulat").positive("Versi harus > 0"),
  reason: StockReasonSchema,
  idempotency_key: idempotencyKey,
});
export type RequestItemStockOutletConditionReverseDTO = z.input<typeof RequestItemStockOutletConditionReverseSchema>;

export const ParamItemStockOutletConditionSchema = z.object({ slug: StockSlugSchema });
export type ParamItemStockOutletConditionDTO = z.infer<typeof ParamItemStockOutletConditionSchema>;

// The document of the Warehouse condition move, with the outlet in place of the location and without attachments (BR80).
// `balances` holds the two conditions the move touches: GOOD and RETURN, before and after.
export const ResponseItemStockOutletConditionDocumentSchema = ResponseItemStockConditionDocumentSchema
  .omit({ location: true, attachments: true })
  .extend({ outlet: OutletReferenceSchema });
export type ResponseItemStockOutletConditionDocumentDTO = z.infer<typeof ResponseItemStockOutletConditionDocumentSchema>;

// Create and reverse send `replayed`; the detail read does not.
export const ResponseItemStockOutletConditionSchema = z.strictObject({
  document: ResponseItemStockOutletConditionDocumentSchema,
  replayed: z.boolean().optional(),
});
export type ResponseItemStockOutletConditionDTO = z.infer<typeof ResponseItemStockOutletConditionSchema>;
