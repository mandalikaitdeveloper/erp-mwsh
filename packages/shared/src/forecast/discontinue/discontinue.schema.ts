import { z } from "zod";
import { ITEM_TYPE, RM_WORK_ORDER_PRIORITY, RMWorkOrderStatus } from "../../enums.js";
import { zQueryNumber, withListWindow } from "../../lib/boundary.js";
import { hasMaxDecimals } from "../../lib/decimal.js";
import { createReportRequestSchema } from "../../report/report.schema.js";
import { ResponseRmNoteSchema } from "../rm/note.schema.js";

// Mirrors CHECK discontinue_anchors_quantity_check of migration 20261111080000_forecast_discontinue (DECIMAL(24,8)).
// A JSON number holds about 15 significant digits: 9 integer digits + 6 decimals (N10).
const MAX_ANCHOR_QUANTITY = 999_999_999;
const ANCHOR_QUANTITY_DECIMALS = 6;

// S9b (ID6): FG items and materials are named by their item id; items have no slug (fg-items ID6).
const fgItemId = z.guid("FG tidak valid");
const materialItemId = z.guid("Material tidak valid");
const itemRef = { item_id: z.guid(), sku: z.string(), name: z.string() };

const bodyMonth = z.number("Bulan harus berupa angka").int("Bulan tidak valid").min(1, "Bulan tidak valid").max(12, "Bulan tidak valid");
const bodyYear = z.number("Tahun harus berupa angka").int("Tahun tidak valid").min(2000, "Tahun tidak valid").max(2100, "Tahun tidak valid");
const queryMonth = zQueryNumber.pipe(bodyMonth);
const queryYear = zQueryNumber.pipe(bodyYear);

const page = zQueryNumber.pipe(z.number().int().min(1)).default(1);
// Same cap as the inventory FG list; the DataTable offers up to 500 rows per page.
const take = zQueryNumber.pipe(z.number().int().min(1).max(500)).default(20);
const search = z.string().trim().max(100, "Pencarian maksimal 100 karakter").optional();
const order = z.enum(["asc", "desc"]).default("asc");

const quantity = z.number().finite().nonnegative();
const nullableAmount = z.number().finite().nonnegative().nullable();

export const DISCONTINUE_FG_SORT_KEYS = ["sku", "name"] as const;
export const DISCONTINUE_MATERIAL_SORT_KEYS = ["sku", "name", "total_need", "recommendation"] as const;

// Period of the loss check and of the anchor reset (query `month`, `year`).
export const QueryDiscontinuePeriodSchema = z.object({
  month: queryMonth,
  year: queryYear,
});
export type QueryDiscontinuePeriodDTO = z.infer<typeof QueryDiscontinuePeriodSchema>;

export const ParamDiscontinueFgSchema = z.object({ fg_item_id: fgItemId });
export type ParamDiscontinueFgDTO = z.infer<typeof ParamDiscontinueFgSchema>;

// FG list (BR1): paged (D5); sort from a whitelist (D05).
export const QueryDiscontinueFgSchema = withListWindow(z.object({
  month: queryMonth,
  year: queryYear,
  page,
  take,
  search,
  sortBy: z.enum(DISCONTINUE_FG_SORT_KEYS).optional(),
  order,
}));
export type QueryDiscontinueFgDTO = z.infer<typeof QueryDiscontinueFgSchema>;

// One row of the FG list (an FG item), and the response of the anchor save.
// An invalid anchor (BR5) keeps its quantity, has `valid: false`, and `equivalent_fg: 0`; it names its material with
// SKU and unit, so it still shows when the material left the recipe. `quantity` is in the anchor item's stock unit (BR4).
export const ResponseDiscontinueFgSchema = z.object({
  ...itemRef,
  anchor: z.object({
    ...itemRef,
    uom: z.string().nullable(),
    quantity,
    equivalent_fg: quantity,
    valid: z.boolean(),
  }).nullable(),
  // The anchor picker options: the counted recipe materials of the FG item, in their stock unit (BR2, BR3).
  recipe_materials: z.array(z.object({
    ...itemRef,
    item_type: z.enum(ITEM_TYPE),
    uom: z.string().nullable(),
    effective_quantity: quantity,
  })),
});
export type ResponseDiscontinueFgDTO = z.infer<typeof ResponseDiscontinueFgSchema>;

// Anchor save (BR4): an upsert on (FG, month, year). The server computes the equivalent FG (S10).
export const RequestDiscontinueAnchorSaveSchema = z.object({
  fg_item_id: fgItemId,
  month: bodyMonth,
  year: bodyYear,
  anchor_item_id: materialItemId,
  quantity: z.number("Kuantitas harus berupa angka")
    .finite("Kuantitas harus berupa angka")
    .gt(0, "Kuantitas harus lebih dari 0")
    .max(MAX_ANCHOR_QUANTITY, "Kuantitas maksimal 999.999.999")
    .refine(hasMaxDecimals(ANCHOR_QUANTITY_DECIMALS), "Kuantitas maksimal 6 angka desimal"),
}).strict();
export type RequestDiscontinueAnchorSaveDTO = z.input<typeof RequestDiscontinueAnchorSaveSchema>;

export const ResponseDiscontinueAnchorResetSchema = z.object({ reset: z.literal(true) });
export type ResponseDiscontinueAnchorResetDTO = z.infer<typeof ResponseDiscontinueAnchorResetSchema>;

// Loss check per FG item (BR6). Stock is the live GOOD total with QC, so no `in_qc` field (ID2).
// A row without a valid IDR price has null price and values (BR7).
export const ResponseDiscontinueLossSchema = z.object({
  rows: z.array(z.object({
    ...itemRef,
    item_type: z.enum(ITEM_TYPE),
    uom: z.string().nullable(),
    stock: quantity,
    open_po: quantity,
    need: quantity,
    need_to_buy: quantity,
    remaining: quantity,
    unit_price: nullableAmount,
    remaining_value: nullableAmount,
    purchase_value: nullableAmount,
  })),
  remaining_value: z.number().finite().nonnegative(),
  purchase_value: z.number().finite().nonnegative(),
  missing_prices: z.number().int().nonnegative(),
  anchor_valid: z.boolean(),
});
export type ResponseDiscontinueLossDTO = z.infer<typeof ResponseDiscontinueLossSchema>;

// Material view (BR8): paged (D5); sort from a whitelist (D05).
export const QueryDiscontinueMaterialSchema = withListWindow(z.object({
  month: queryMonth,
  year: queryYear,
  page,
  take,
  search,
  sortBy: z.enum(DISCONTINUE_MATERIAL_SORT_KEYS).optional(),
  order,
  // recommendation-approval (BR2, AC3): the rows whose WO of the period has this Priority; applied before the page.
  priority: z.enum(RM_WORK_ORDER_PRIORITY).optional(),
}));
export type QueryDiscontinueMaterialDTO = z.infer<typeof QueryDiscontinueMaterialSchema>;

export const ResponseDiscontinueMaterialSchema = z.object({
  ...itemRef,
  item_type: z.enum(ITEM_TYPE),
  uom: z.string().nullable(),
  stock: quantity,
  open_po: quantity,
  total_need: quantity,
  recommendation: quantity,
  breakdown: z.array(z.object({
    ...itemRef,
    need: quantity,
  })),
  // The Discontinue Work Order of the item and month, or null.
  work_order: z.object({
    id: z.number().int().positive(),
    status: z.enum(RMWorkOrderStatus),
    quantity,
    version: z.number().int().positive(),
  }).nullable(),
  // Additive (rm-notes BR1): the item note for the view's month; null = none (S9b BR12).
  note: ResponseRmNoteSchema.nullable().optional(),
  // Additive (recommendation-approval BR2, BR16, R22): the Priority of the row's WO (null = no WO), and true when any
  // allocation row of the WO exists, also a fully cancelled one.
  work_order_priority: z.enum(RM_WORK_ORDER_PRIORITY).nullable().optional(),
  has_allocation: z.boolean().optional(),
});
export type ResponseDiscontinueMaterialDTO = z.infer<typeof ResponseDiscontinueMaterialSchema>;

// Work Order save (BR9). The server recomputes the material view; the client sends only the period.
// One key per confirm-dialog open: a replay returns the first result with `replayed: true` (S11).
export const RequestDiscontinueWorkOrderSaveSchema = z.object({
  month: bodyMonth,
  year: bodyYear,
  idempotency_key: z.uuid("Idempotency key harus UUID"),
}).strict();
export type RequestDiscontinueWorkOrderSaveDTO = z.input<typeof RequestDiscontinueWorkOrderSaveSchema>;

export const DISCONTINUE_WORK_ORDER_SKIP_CODES = [
  "WORK_ORDER_APPROVED",
  "WORK_ORDER_HAS_PURCHASE_ALLOCATIONS",
  "ITEM_PERIOD_FINALIZED",
] as const;

export const ResponseDiscontinueWorkOrderSaveSchema = z.object({
  created: z.number().int().nonnegative(),
  updated: z.number().int().nonnegative(),
  deleted: z.number().int().nonnegative(),
  skipped: z.array(z.object({
    item_id: z.guid(),
    sku: z.string(),
    code: z.enum(DISCONTINUE_WORK_ORDER_SKIP_CODES),
  })),
  replayed: z.boolean(),
});
export type ResponseDiscontinueWorkOrderSaveDTO = z.infer<typeof ResponseDiscontinueWorkOrderSaveSchema>;

// Material CSV report (BR12). Same keys as the export columns, in the default display order.
export const DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS = [
  "sku",
  "name",
  "uom",
  "stock",
  "open_po",
  "total_need",
  "recommendation",
  "work_order_status",
  "work_order_quantity",
  // recommendation-approval (BR2): the WO Priority ("Priority").
  "work_order_priority",
  // rm-notes A1: the note of the item and the view's month ("Catatan").
  "note",
] as const;

// Filter and sort only. No page or take: ALL exports every row up to the cap. Strict.
export const QueryDiscontinueMaterialReportSchema = z.object({
  month: bodyMonth,
  year: bodyYear,
  search,
  sortBy: z.enum(DISCONTINUE_MATERIAL_SORT_KEYS).optional(),
  order: z.enum(["asc", "desc"]).optional(),
  // recommendation-approval (BR2, AC3; DESIGN.md DS-B02): the report holds every row that passes the screen filter.
  priority: z.enum(RM_WORK_ORDER_PRIORITY).optional(),
}).strict();
export type QueryDiscontinueMaterialReportDTO = z.infer<typeof QueryDiscontinueMaterialReportSchema>;

// SELECTED ids are item UUIDs (S9b BR14). Both scopes need the query: the period picks the material view.
export const RequestDiscontinueMaterialReportSchema = createReportRequestSchema(
  materialItemId,
  QueryDiscontinueMaterialReportSchema,
  z.enum(DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS),
).superRefine((request, context) => {
  if (!request.query) context.addIssue({ code: "custom", path: ["query"], message: "Periode wajib diisi" });
});
export type RequestDiscontinueMaterialReportDTO = z.input<typeof RequestDiscontinueMaterialReportSchema>;
