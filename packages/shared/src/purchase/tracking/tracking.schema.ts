import { z } from "zod";
import { zDate, zQueryNumber, withListWindow } from "../../lib/boundary.js";
import { hasMaxDecimals } from "../../lib/decimal.js";
import {
  PurchaseOrderCategory,
  PurchaseOrderPaymentStatusEnumSchema,
  PurchaseTrackingProductionStageEnumSchema,
  QCAttachmentDocumentTypeEnumSchema,
  QCDestinationKindEnumSchema,
  QCIncomingStatusEnumSchema,
} from "../../enums.js";
import {
  StockBusinessDateSchema,
  StockNotesSchema,
  StockReasonSchema,
  StockSlugSchema,
} from "../../inventory/stock-condition/stock-condition.schema.js";

// Purchase Order Tracking wire contract (docs/modules/purchase/tracking/api.md).
// Base path /api/app/purchase/tracking. Requests use YYYY-MM-DD calendar dates; responses carry dates through zDate.

// ─── Constants ───────────────────────────────────────────────────────────────
export const PURCHASE_TRACKING_TAB = ["active", "history"] as const;
export const PURCHASE_TRACKING_ACTIVE_STATUS = ["ORDERED", "PARTIALLY_RECEIVED"] as const;
export const PURCHASE_TRACKING_HISTORY_STATUS = ["RECEIVED", "CANCELLED"] as const;
export const PURCHASE_TRACKING_STATUS = [...PURCHASE_TRACKING_ACTIVE_STATUS, ...PURCHASE_TRACKING_HISTORY_STATUS] as const;
export const PURCHASE_TRACKING_FOLLOW_UP = ["OVERDUE_ARRIVAL", "PRODUCTION_BLOCKER", "EXCESS_SHIPPED"] as const;
export const PURCHASE_TRACKING_CHANGE_TARGET = ["PRODUCTION", "SHIPMENT", "REMARK"] as const;
// PUT production = SET, POST shipment = CREATE, PATCH shipment = UPDATE, PATCH remark = SET (BR21).
// A caller that narrows by target (apps/api OPERATIONS_OF_TARGET, a web label map) gains the key in its track.
export const PURCHASE_TRACKING_CHANGE_OPERATION = ["SET", "CREATE", "UPDATE"] as const;
// EDIT: active PO. CORRECTION: completed PO (reason required). READ_ONLY: cancelled PO or no write grant.
export const PURCHASE_TRACKING_MODE = ["EDIT", "CORRECTION", "READ_ONLY"] as const;

export const PURCHASE_TRACKING_ERROR_CODE = {
  STALE_VERSION: "STALE_VERSION",
  IDEMPOTENCY_CONFLICT: "IDEMPOTENCY_CONFLICT",
  PO_NOT_EDITABLE: "PO_NOT_EDITABLE",
  REASON_REQUIRED: "REASON_REQUIRED",
} as const;
export type PurchaseTrackingErrorCode = (typeof PURCHASE_TRACKING_ERROR_CODE)[keyof typeof PURCHASE_TRACKING_ERROR_CODE];

// ─── Primitives ──────────────────────────────────────────────────────────────
// Same bounds as PurchaseQuantitySchema (0.01–1,000,000,000, two decimals) and the table CHECK.
export const PurchaseTrackingQuantitySchema = z
  .number({ error: "Kuantitas harus berupa angka" })
  .finite("Kuantitas harus berupa angka")
  .min(0.01, "Kuantitas minimal 0.01")
  .max(1_000_000_000, "Kuantitas maksimal 1.000.000.000")
  .refine(hasMaxDecimals(2), "Maksimal 2 angka desimal");
export type PurchaseTrackingQuantityDTO = z.infer<typeof PurchaseTrackingQuantitySchema>;

export const PurchaseTrackingCommandKeySchema = z.uuid("Kunci perintah harus UUID");
export type PurchaseTrackingCommandKeyDTO = z.infer<typeof PurchaseTrackingCommandKeySchema>;

// 0 is the initial marker for a production record that does not exist yet.
export const PurchaseTrackingProductionRevisionSchema = z
  .number({ error: "Revisi harus berupa angka" })
  .int("Revisi harus bilangan bulat")
  .min(0, "Revisi minimal 0");
export type PurchaseTrackingProductionRevisionDTO = z.infer<typeof PurchaseTrackingProductionRevisionSchema>;

export const PurchaseTrackingRevisionSchema = z
  .number({ error: "Revisi harus berupa angka" })
  .int("Revisi harus bilangan bulat")
  .min(1, "Revisi minimal 1");
export type PurchaseTrackingRevisionDTO = z.infer<typeof PurchaseTrackingRevisionSchema>;

// Transport is descriptive text (SEA, AIR, REGULER are workbook examples, not an allowlist).
export const PurchaseTrackingTransportMethodSchema = z
  .string({ error: "Metode transportasi wajib diisi" })
  .trim()
  .min(1, "Metode transportasi wajib diisi")
  .max(30, "Metode transportasi maksimal 30 karakter");
export type PurchaseTrackingTransportMethodDTO = z.infer<typeof PurchaseTrackingTransportMethodSchema>;

const ReferenceSchema = z.string().trim().min(1, "Referensi wajib diisi").max(100, "Referensi maksimal 100 karakter");
// Shipment note (`Catatan`, BR12) and the PO remark correction note: trimmed 1-500, as the table CHECK.
const ShipmentNoteSchema = z.string().trim().min(1, "Catatan wajib diisi").max(500, "Catatan maksimal 500 karakter");
const ShipmentSjNumberSchema = z.string().trim().min(1, "Nomor SJ wajib diisi").max(100, "Nomor SJ maksimal 100 karakter");
// PO remark (`Keterangan`, BR21): trimmed 0-1,000; an empty text clears it.
const PoRemarkTextSchema = z.string({ error: "Keterangan harus berupa teks" }).trim().max(1000, "Keterangan maksimal 1.000 karakter");
// 0 is the marker for a PO that has no remark row yet.
const PoRemarkVersionSchema = z.number({ error: "Versi harus berupa angka" }).int("Versi harus bilangan bulat").min(0, "Versi minimal 0");
const BlockerNoteSchema = z.string().trim().min(1, "Catatan kendala wajib diisi").max(500, "Catatan kendala maksimal 500 karakter");
const SearchSchema = z
  .string()
  .trim()
  .max(100, "Pencarian maksimal 100 karakter")
  .transform((value) => value || undefined);
const PageSchema = zQueryNumber.pipe(z.number().int("Halaman harus bilangan bulat").min(1, "Halaman minimal 1")).default(1);
const TakeSchema = zQueryNumber
  .pipe(z.number().int("Jumlah per halaman harus bilangan bulat").min(1, "Jumlah per halaman minimal 1").max(100, "Jumlah per halaman maksimal 100"))
  .default(25);

// ─── Params ──────────────────────────────────────────────────────────────────
export const ParamPurchaseTrackingPoSchema = z.strictObject({ poSlug: StockSlugSchema });
export type ParamPurchaseTrackingPoDTO = z.infer<typeof ParamPurchaseTrackingPoSchema>;

export const ParamPurchaseTrackingProductionSchema = z.strictObject({ poSlug: StockSlugSchema, poItemSlug: StockSlugSchema });
export type ParamPurchaseTrackingProductionDTO = z.infer<typeof ParamPurchaseTrackingProductionSchema>;

export const ParamPurchaseTrackingShipmentSchema = z.strictObject({ poSlug: StockSlugSchema, shipmentSlug: StockSlugSchema });
export type ParamPurchaseTrackingShipmentDTO = z.infer<typeof ParamPurchaseTrackingShipmentSchema>;

// ─── Queries ─────────────────────────────────────────────────────────────────
// GET /: fixed order PO date DESC, id DESC. An incompatible tab and status is a 400.
export const QueryPurchaseTrackingSchema = withListWindow(
  z
    .strictObject({
      tab: z.enum(PURCHASE_TRACKING_TAB, { error: "Tab harus active atau history" }).default("active"),
      category: z.enum(PurchaseOrderCategory, { error: "Kategori PO tidak valid" }).optional(),
      status: z.enum(PURCHASE_TRACKING_STATUS, { error: "Status PO tidak valid" }).optional(),
      search: SearchSchema.optional(),
      page: PageSchema,
      take: TakeSchema,
    })
    .superRefine((value, ctx) => {
      if (value.status === undefined) return;
      const allowed: readonly string[] = value.tab === "active" ? PURCHASE_TRACKING_ACTIVE_STATUS : PURCHASE_TRACKING_HISTORY_STATUS;
      if (!allowed.includes(value.status)) ctx.addIssue({ code: "custom", path: ["status"], message: "Status tidak sesuai dengan tab" });
    })
);
export type QueryPurchaseTrackingDTO = z.infer<typeof QueryPurchaseTrackingSchema>;

// GET /:poSlug/shipments: fixed order creation time DESC, id DESC.
export const QueryPurchaseTrackingShipmentSchema = withListWindow(z.strictObject({ page: PageSchema, take: TakeSchema }));
export type QueryPurchaseTrackingShipmentDTO = z.infer<typeof QueryPurchaseTrackingShipmentSchema>;

// GET /:poSlug/changes: fixed order event time DESC, id DESC.
export const QueryPurchaseTrackingChangeSchema = withListWindow(z.strictObject({ page: PageSchema, take: TakeSchema }));
export type QueryPurchaseTrackingChangeDTO = z.infer<typeof QueryPurchaseTrackingChangeSchema>;

// ─── Requests ────────────────────────────────────────────────────────────────
const addFinishBeforeStartIssue = (
  start: string | null | undefined,
  finish: string | null | undefined,
  path: string,
  message: string,
  ctx: z.RefinementCtx,
): void => {
  if (start && finish && finish < start) ctx.addIssue({ code: "custom", path: [path], message });
};

// PUT /:poSlug/items/:poItemSlug/production. Send expected_revision 0 for the first save.
// The base schema has no refinement, so a form can `.omit()` and `.extend()` it (Zod 4 refuses both on a refined schema).
export const RequestPurchaseTrackingProductionBaseSchema = z.strictObject({
  idempotency_key: PurchaseTrackingCommandKeySchema,
  expected_revision: PurchaseTrackingProductionRevisionSchema,
  stage: PurchaseTrackingProductionStageEnumSchema,
  planned_start_date: StockBusinessDateSchema.nullable().optional(),
  planned_finish_date: StockBusinessDateSchema.nullable().optional(),
  actual_start_date: StockBusinessDateSchema.nullable().optional(),
  actual_finish_date: StockBusinessDateSchema.nullable().optional(),
  blocker_note: BlockerNoteSchema.nullable().optional(),
  // Required by the service on a completed PO; the schema only bounds it.
  reason: StockReasonSchema.optional(),
});
export type RequestPurchaseTrackingProductionBaseDTO = z.input<typeof RequestPurchaseTrackingProductionBaseSchema>;
export const RequestPurchaseTrackingProductionSchema = RequestPurchaseTrackingProductionBaseSchema
  .superRefine((value, ctx) => {
    const message = "Tanggal selesai tidak boleh sebelum tanggal mulai";
    addFinishBeforeStartIssue(value.planned_start_date, value.planned_finish_date, "planned_finish_date", message, ctx);
    addFinishBeforeStartIssue(value.actual_start_date, value.actual_finish_date, "actual_finish_date", message, ctx);
  });
export type RequestPurchaseTrackingProductionDTO = z.input<typeof RequestPurchaseTrackingProductionSchema>;

export const PurchaseTrackingShipmentItemInputSchema = z.strictObject({
  po_item_slug: StockSlugSchema,
  quantity: PurchaseTrackingQuantitySchema,
  // Additive (single form): overrides the shipment destination of a Kertas Tester item with an active pair.
  destination_warehouse_slug: StockSlugSchema.optional(),
});
export type PurchaseTrackingShipmentItemInputDTO = z.infer<typeof PurchaseTrackingShipmentItemInputSchema>;

const ShipmentItemsSchema = z
  .array(PurchaseTrackingShipmentItemInputSchema)
  .min(1, "Minimal 1 item")
  .max(100, "Maksimal 100 item")
  .superRefine((items, ctx) => {
    const seen = new Set<string>();
    items.forEach((item, index) => {
      if (seen.has(item.po_item_slug)) {
        ctx.addIssue({ code: "custom", path: [index, "po_item_slug"], message: "Item PO tidak boleh duplikat dalam satu pengiriman" });
      }
      seen.add(item.po_item_slug);
    });
  });

// POST /:poSlug/shipments. A shipped_on date marks the shipment as shipped.
// There is no arrived_on: only the arrival command (Tandai Tiba) sets it, and the strict object refuses it.
// The request schema equals the base schema; both names stay because the web form extends the base.
export const RequestPurchaseTrackingShipmentCreateBaseSchema = z.strictObject({
  idempotency_key: PurchaseTrackingCommandKeySchema,
  transport_method: PurchaseTrackingTransportMethodSchema,
  reference: ReferenceSchema.nullable().optional(),
  shipped_on: StockBusinessDateSchema.nullable().optional(),
  eta_date: StockBusinessDateSchema.nullable().optional(),
  items: ShipmentItemsSchema,
  // Additive (single form, BR1, BR3, BR12): the service requires shipped_on and the destination once a document exists.
  note: ShipmentNoteSchema.optional(),
  sj_number: ShipmentSjNumberSchema.optional(),
  sj_date: StockBusinessDateSchema.optional(),
  destination_warehouse_slug: StockSlugSchema.optional(),
  // Required by the service for a quantity above net ordered. The T20 task removes it; `note` replaces it.
  reason: StockReasonSchema.optional(),
});
export type RequestPurchaseTrackingShipmentCreateBaseDTO = z.input<typeof RequestPurchaseTrackingShipmentCreateBaseSchema>;
export const RequestPurchaseTrackingShipmentCreateSchema = RequestPurchaseTrackingShipmentCreateBaseSchema;
export type RequestPurchaseTrackingShipmentCreateDTO = z.input<typeof RequestPurchaseTrackingShipmentCreateSchema>;

// PATCH /:poSlug/shipments/:shipmentSlug. Send only changed fields. A null clears an optional field.
// An items array replaces the whole allocation set; the service records the previous set in the change.
// There is no arrived_on: only the arrival command (Tandai Tiba) sets it, and the strict object refuses it.
export const RequestPurchaseTrackingShipmentUpdateSchema = z
  .strictObject({
    idempotency_key: PurchaseTrackingCommandKeySchema,
    expected_revision: PurchaseTrackingRevisionSchema,
    transport_method: PurchaseTrackingTransportMethodSchema.optional(),
    reference: ReferenceSchema.nullable().optional(),
    shipped_on: StockBusinessDateSchema.nullable().optional(),
    eta_date: StockBusinessDateSchema.nullable().optional(),
    items: ShipmentItemsSchema.optional(),
    // Additive (single form, BR12): required by the service when a save changes an existing ship date or ETA.
    note: ShipmentNoteSchema.optional(),
    sj_number: ShipmentSjNumberSchema.nullable().optional(),
    sj_date: StockBusinessDateSchema.nullable().optional(),
    destination_warehouse_slug: StockSlugSchema.optional(),
    // Required by the service on a completed PO or a quantity above net ordered. The T20 task removes it.
    reason: StockReasonSchema.optional(),
  })
  .superRefine((value, ctx) => {
    const changed = [
      value.transport_method, value.reference, value.shipped_on, value.eta_date, value.items,
      value.note, value.sj_number, value.sj_date, value.destination_warehouse_slug,
    ].some((field) => field !== undefined);
    if (!changed) ctx.addIssue({ code: "custom", message: "Minimal satu data pengiriman harus diubah" });
  });
export type RequestPurchaseTrackingShipmentUpdateDTO = z.input<typeof RequestPurchaseTrackingShipmentUpdateSchema>;

// PATCH /:poSlug/remark (BR21, BR22). expected_version 0 means no remark row yet; an empty remark clears it.
// `note` is the correction note the service requires on a completed PO (tracking BR20).
export const RequestPurchaseTrackingRemarkSchema = z.strictObject({
  idempotency_key: PurchaseTrackingCommandKeySchema,
  expected_version: PoRemarkVersionSchema,
  remark: PoRemarkTextSchema,
  note: ShipmentNoteSchema.optional(),
});
export type RequestPurchaseTrackingRemarkDTO = z.input<typeof RequestPurchaseTrackingRemarkSchema>;

// Multipart part names of the arrival command (api.md → "Arrival request (multipart)").
// Part `payload` holds one JSON text that RequestPurchaseTrackingArrivalSchema validates;
// `sj_files` (0–5 files) and `packing_list_files` (0–5 files), together 1–5, hold the files. The route and the service enforce
// the counts and sizes with QC_ARRIVAL_MAX_* from the QC incoming contract.
export const PURCHASE_TRACKING_ARRIVAL_PAYLOAD_FIELD = "payload";
export const PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD = "sj_files";
export const PURCHASE_TRACKING_ARRIVAL_PACKING_LIST_FILES_FIELD = "packing_list_files";

// POST /:poSlug/shipments/:shipmentSlug/arrival (Tandai Tiba). One transaction sets arrived_on and creates the QC incoming.
// The server sets shipped_on (when empty), the incoming items, and the allocation; the strict object refuses them.
export const RequestPurchaseTrackingArrivalSchema = z.strictObject({
  idempotency_key: PurchaseTrackingCommandKeySchema,
  expected_revision: PurchaseTrackingRevisionSchema,
  arrived_on: StockBusinessDateSchema,
  // Part B: the arrival goes straight to this RM warehouse (BR12). items overrides the destination of a Kertas Tester item (BR13).
  destination_warehouse_slug: StockSlugSchema,
  items: z
    .array(z.strictObject({ po_item_slug: StockSlugSchema, destination_warehouse_slug: StockSlugSchema }))
    .min(1, "Minimal 1 item")
    .max(100, "Maksimal 100 item")
    .refine((rows) => new Set(rows.map((row) => row.po_item_slug)).size === rows.length, "Item PO tidak boleh duplikat")
    .optional(),
  // BR2: Tandai Tiba accepts an empty SJ number and an empty SJ date. A blank SJ number counts as absent.
  sj_number: z.string().trim().max(100, "Nomor SJ maksimal 100 karakter").transform((value) => (value === "" ? null : value)).nullable().optional(),
  // An empty or blank SJ date (an empty date field) counts as null; any other value must be a valid date.
  sj_date: z
    .union([z.string().trim().max(0).transform(() => null), StockBusinessDateSchema, z.null()])
    .optional(),
  notes: StockNotesSchema.optional(),
});
export type RequestPurchaseTrackingArrivalDTO = z.input<typeof RequestPurchaseTrackingArrivalSchema>;

// ─── Responses ───────────────────────────────────────────────────────────────
const PoStatusSchema = z.enum(PURCHASE_TRACKING_STATUS);
const PagingSchema = {
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  take: z.number().int().positive(),
};

export const ResponsePurchaseTrackingProductionSchema = z.object({
  po_item_slug: z.string(),
  stage: PurchaseTrackingProductionStageEnumSchema,
  planned_start_date: zDate.nullable(),
  planned_finish_date: zDate.nullable(),
  actual_start_date: zDate.nullable(),
  actual_finish_date: zDate.nullable(),
  blocker_note: z.string().nullable(),
  revision: PurchaseTrackingRevisionSchema,
  updated_by: z.string(),
  updated_at: zDate,
});
export type ResponsePurchaseTrackingProductionDTO = z.infer<typeof ResponsePurchaseTrackingProductionSchema>;

export const ResponsePurchaseTrackingShipmentItemSchema = z.object({
  po_item_slug: z.string(),
  rm_code: z.string().nullable(),
  rm_name: z.string(),
  unit: z.string().nullable(),
  quantity: z.number().positive(),
  // Additive: the room the Tandai Tiba dialog offers for this PO item (receipt flow BR5).
  arrival_room_qty: z.number().nonnegative().optional(),
  // Additive (part B, BR13): the active paired FG of the item RM; null without a pair.
  paired_fg: z.object({ slug: z.string(), name: z.string() }).nullable().optional(),
  // Additive (single form): the destination of this item; null when the shipment destination applies.
  destination: z.object({ slug: z.string(), name: z.string(), kind: QCDestinationKindEnumSchema }).nullable().optional(),
});
export type ResponsePurchaseTrackingShipmentItemDTO = z.infer<typeof ResponsePurchaseTrackingShipmentItemSchema>;

// The QC incoming that one arrival created.
export const ResponsePurchaseTrackingQcIncomingSchema = z.object({
  slug: z.string(),
  code: z.string(),
  // Additive (single form): the QC incoming number shown in the toast and the list.
  incoming_number: z.string().optional(),
  // Additive: the incoming version, for a stored-document delete without `qc:incoming:read`.
  version: z.number().int().optional(),
  status: QCIncomingStatusEnumSchema,
});
export type ResponsePurchaseTrackingQcIncomingDTO = z.infer<typeof ResponsePurchaseTrackingQcIncomingSchema>;

// An active document of the linked incoming (single form, BR1).
export const ResponsePurchaseTrackingShipmentDocumentSchema = z.object({
  slug: z.string(),
  file_name: z.string(),
  document_type: QCAttachmentDocumentTypeEnumSchema,
  size: z.number().int().nonnegative(),
  url: z.string(),
});
export type ResponsePurchaseTrackingShipmentDocumentDTO = z.infer<typeof ResponsePurchaseTrackingShipmentDocumentSchema>;

// The remark (`Keterangan`) of one PO (BR21).
export const ResponsePurchaseTrackingRemarkSchema = z.object({
  text: z.string(),
  version: PurchaseTrackingRevisionSchema,
  updated_by: z.string(),
  updated_at: zDate,
});
export type ResponsePurchaseTrackingRemarkDTO = z.infer<typeof ResponsePurchaseTrackingRemarkSchema>;

// PATCH /:poSlug/remark response. A replay returns the first response with replayed: true.
export const ResponsePurchaseTrackingRemarkResultSchema = z.object({
  remark: ResponsePurchaseTrackingRemarkSchema,
  replayed: z.boolean().optional(),
});
export type ResponsePurchaseTrackingRemarkResultDTO = z.infer<typeof ResponsePurchaseTrackingRemarkResultSchema>;

export const ResponsePurchaseTrackingShipmentSchema = z.object({
  slug: z.string(),
  po_slug: z.string(),
  transport_method: z.string(),
  reference: z.string().nullable(),
  shipped_on: zDate.nullable(),
  eta_date: zDate.nullable(),
  arrived_on: zDate.nullable(),
  // True when shipped_on is set: only a confirmed shipment counts toward shipped quantity.
  is_shipped: z.boolean(),
  // Server-computed per shipment in Asia/Jakarta calendar days. overdue_days is null when the ETA is missing
  // or not passed, after actual arrival, and on a history PO. missing_eta marks an open shipment without an ETA.
  overdue_days: z.number().int().positive().nullable(),
  missing_eta: z.boolean(),
  revision: PurchaseTrackingRevisionSchema,
  items: z.array(ResponsePurchaseTrackingShipmentItemSchema),
  // Additive: the QC incoming of the arrival; absent or null while the shipment has not arrived.
  qc_incoming: ResponsePurchaseTrackingQcIncomingSchema.nullable().optional(),
  // Additive (single form): arrived_on is the ATA, the receive date of `Terima Fisik` (BR16).
  note: z.string().nullable().optional(),
  sj_number: z.string().nullable().optional(),
  sj_date: zDate.nullable().optional(),
  destination: z.object({ slug: z.string(), name: z.string() }).nullable().optional(),
  documents: z.array(ResponsePurchaseTrackingShipmentDocumentSchema).optional(),
  // arrived_on != null; the web locks the sheet on it (BR6).
  is_received: z.boolean().optional(),
  // True only on the save that created the incoming.
  incoming_created: z.boolean().optional(),
  created_by: z.string(),
  updated_by: z.string(),
  created_at: zDate,
  updated_at: zDate,
});
export type ResponsePurchaseTrackingShipmentDTO = z.infer<typeof ResponsePurchaseTrackingShipmentSchema>;

// Arrival command response. A replay of the same key returns the first response with 200 and replayed: true.
export const ResponsePurchaseTrackingArrivalSchema = z.object({
  slug: z.string(),
  arrived_on: zDate,
  shipped_on: zDate,
  revision: PurchaseTrackingRevisionSchema,
  qc_incoming: ResponsePurchaseTrackingQcIncomingSchema,
  replayed: z.boolean().optional(),
});
export type ResponsePurchaseTrackingArrivalDTO = z.infer<typeof ResponsePurchaseTrackingArrivalSchema>;

// GET /destination-warehouses: the active STANDARD Warehouses the Tandai Tiba dialog offers, by name, no paging.
// kind RM (type RAW_MATERIAL) or FG (type FINISH_GOODS). It needs no Warehouse key.
export const ResponsePurchaseTrackingDestinationWarehouseSchema = z.object({
  slug: z.string(),
  name: z.string(),
  kind: QCDestinationKindEnumSchema,
});
export type ResponsePurchaseTrackingDestinationWarehouseDTO = z.infer<typeof ResponsePurchaseTrackingDestinationWarehouseSchema>;
export const ResponsePurchaseTrackingDestinationWarehouseListSchema = z.array(ResponsePurchaseTrackingDestinationWarehouseSchema);
export type ResponsePurchaseTrackingDestinationWarehouseListDTO = z.infer<typeof ResponsePurchaseTrackingDestinationWarehouseListSchema>;

export const ResponsePurchaseTrackingShipmentListSchema = z.object({
  items: z.array(ResponsePurchaseTrackingShipmentSchema),
  ...PagingSchema,
});
export type ResponsePurchaseTrackingShipmentListDTO = z.infer<typeof ResponsePurchaseTrackingShipmentListSchema>;

export const ResponsePurchaseTrackingChangeSchema = z.object({
  id: z.uuid(),
  target: z.enum(PURCHASE_TRACKING_CHANGE_TARGET),
  target_id: z.string(),
  operation: z.enum(PURCHASE_TRACKING_CHANGE_OPERATION),
  actor_email: z.string(),
  act_as_target_email: z.string().nullable(),
  reason: z.string().nullable(),
  before: z.record(z.string(), z.unknown()).nullable(),
  after: z.record(z.string(), z.unknown()),
  created_at: zDate,
});
export type ResponsePurchaseTrackingChangeDTO = z.infer<typeof ResponsePurchaseTrackingChangeSchema>;

export const ResponsePurchaseTrackingChangeListSchema = z.object({
  items: z.array(ResponsePurchaseTrackingChangeSchema),
  ...PagingSchema,
});
export type ResponsePurchaseTrackingChangeListDTO = z.infer<typeof ResponsePurchaseTrackingChangeListSchema>;

// Quantities per unit. Shipment-derived fields are null when the PO has no shipment data (history PO).
export const ResponsePurchaseTrackingTotalSchema = z.object({
  unit: z.string().nullable(),
  ordered_qty: z.number().nonnegative(),
  shipped_qty: z.number().nonnegative().nullable(),
  remaining_to_ship_qty: z.number().nonnegative().nullable(),
  excess_shipped_qty: z.number().nonnegative().nullable(),
  received_qty: z.number().nonnegative(),
  supplier_open_qty: z.number().nonnegative(),
});
export type ResponsePurchaseTrackingTotalDTO = z.infer<typeof ResponsePurchaseTrackingTotalSchema>;

export const ResponsePurchaseTrackingRowSchema = z.object({
  slug: z.string(),
  po_number: z.string().nullable(),
  category: z.enum(PurchaseOrderCategory),
  status: PoStatusSchema,
  payment_status: PurchaseOrderPaymentStatusEnumSchema,
  supplier: z.object({ slug: z.string(), name: z.string() }),
  po_date: zDate,
  tracking_available: z.boolean(),
  next_eta_date: zDate.nullable(),
  // Additive (single form, BR18): ETA = earliest ETA of the open shipments; ATA = latest receive date. Null shows "-".
  eta_date: zDate.nullable().optional(),
  ata_date: zDate.nullable().optional(),
  // Additive (BR21): null when no remark row exists.
  remark: ResponsePurchaseTrackingRemarkSchema.nullable().optional(),
  // Calendar days in Asia/Jakarta; null when nothing is overdue.
  overdue_days: z.number().int().positive().nullable(),
  // Shown separately from follow_up.
  missing_eta: z.boolean(),
  // Empty on the history tab.
  follow_up: z.array(z.enum(PURCHASE_TRACKING_FOLLOW_UP)),
  totals: z.array(ResponsePurchaseTrackingTotalSchema),
});
export type ResponsePurchaseTrackingRowDTO = z.infer<typeof ResponsePurchaseTrackingRowSchema>;

export const ResponsePurchaseTrackingListSchema = z.object({
  items: z.array(ResponsePurchaseTrackingRowSchema),
  ...PagingSchema,
  query: QueryPurchaseTrackingSchema,
});
export type ResponsePurchaseTrackingListDTO = z.infer<typeof ResponsePurchaseTrackingListSchema>;

export const ResponsePurchaseTrackingItemSchema = z.object({
  slug: z.string(),
  rm: z.object({ slug: z.string(), code: z.string().nullable(), name: z.string(), uom: z.string().nullable() }),
  unit: z.string().nullable(),
  ordered_qty: z.number().nonnegative(),
  cancelled_qty: z.number().nonnegative(),
  net_ordered_qty: z.number().nonnegative(),
  shipped_qty: z.number().nonnegative().nullable(),
  remaining_to_ship_qty: z.number().nonnegative().nullable(),
  excess_shipped_qty: z.number().nonnegative().nullable(),
  // Physical receipt and the open supplier obligation come from supplier coverage.
  received_qty: z.number().nonnegative(),
  supplier_open_qty: z.number().nonnegative(),
  // Additive: the other two of the four item quantities (receipt flow BR15).
  in_qc_qty: z.number().nonnegative().optional(),
  open_qty: z.number().nonnegative().optional(),
  // Shippable quantity (BR31): arrival room minus the other shipments that have not arrived.
  shippable_qty: z.number().nonnegative(),
  production: ResponsePurchaseTrackingProductionSchema.nullable(),
  // Additive (part B, BR13): the active paired FG of the item RM; null without a pair.
  paired_fg: z.object({ slug: z.string(), name: z.string() }).nullable().optional(),
});
export type ResponsePurchaseTrackingItemDTO = z.infer<typeof ResponsePurchaseTrackingItemSchema>;

export const ResponsePurchaseTrackingDetailSchema = ResponsePurchaseTrackingRowSchema.extend({
  expected_delivery_date: zDate.nullable(),
  // False when the PO has no shipment record and is in history.
  shipment_data_available: z.boolean(),
  items: z.array(ResponsePurchaseTrackingItemSchema),
  capabilities: z.object({
    mode: z.enum(PURCHASE_TRACKING_MODE),
    can_write: z.boolean(),
  }),
});
export type ResponsePurchaseTrackingDetailDTO = z.infer<typeof ResponsePurchaseTrackingDetailSchema>;
