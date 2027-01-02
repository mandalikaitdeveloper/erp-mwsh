import { z } from "zod";
import { zDate, zListTake, zQueryNumber, withListWindow } from "../../lib/boundary.js";
import { hasMaxDecimals } from "../../lib/decimal.js";
import { zPaginated } from "../../lib/paginated.js";
import {
  PurchaseOrderCategory,
  PurchaseOrderPaymentStatusEnumSchema,
  PurchaseOrderSourceEnumSchema,
  PurchaseTrackingProductionStageEnumSchema,
  QCAttachmentDocumentTypeEnumSchema,
  QCDestinationKindEnumSchema,
  QCIncomingStatusEnumSchema,
} from "../../enums.js";
import {
  StockBusinessDateSchema,
  StockReasonSchema,
  StockSlugSchema,
} from "../../warehouse/stock/stock-condition.schema.js";
import { purchaseItemIdentityFields } from "../po/item-options.schema.js";

// Purchase Order Tracking wire contract (docs/modules/purchase/tracking/api.md).
// Base path /api/app/purchase/tracking. Requests use YYYY-MM-DD calendar dates; responses carry dates through zDate.

// ─── Constants ───────────────────────────────────────────────────────────────
export const PURCHASE_TRACKING_TAB = ["active", "history"] as const;
export const PURCHASE_TRACKING_ACTIVE_STATUS = ["ORDERED", "PARTIALLY_RECEIVED"] as const;
export const PURCHASE_TRACKING_HISTORY_STATUS = ["RECEIVED", "CANCELLED"] as const;
export const PURCHASE_TRACKING_STATUS = [...PURCHASE_TRACKING_ACTIVE_STATUS, ...PURCHASE_TRACKING_HISTORY_STATUS] as const;
export const PURCHASE_TRACKING_FOLLOW_UP = ["OVERDUE_ARRIVAL", "PRODUCTION_BLOCKER"] as const;
// PO_ETA = a PO ETA revision from PO Tracking (PU4 BR8); written with operation SET (first set) or UPDATE.
export const PURCHASE_TRACKING_CHANGE_TARGET = ["PRODUCTION", "SHIPMENT", "REMARK", "PRODUCTION_BATCH", "PO_ETA"] as const;
// PU4 BR1, BR2: tracking status of a PO. The first five belong to tab `active`, the last two to tab `history`.
export const PURCHASE_TRACKING_PO_ACTIVE_STATUS = ["ORDERED", "WAITING_SHIPMENT", "IN_TRANSIT", "PARTIALLY_RECEIVED", "FULLY_RECEIVED"] as const;
export const PURCHASE_TRACKING_PO_HISTORY_STATUS = ["COMPLETED", "CANCELLED"] as const;
export const PURCHASE_TRACKING_PO_STATUS = [...PURCHASE_TRACKING_PO_ACTIVE_STATUS, ...PURCHASE_TRACKING_PO_HISTORY_STATUS] as const;
// PU4 BR6. ON_SCHEDULE never comes with OVERDUE or UPCOMING_ETA. The list filter accepts the first two only.
export const PURCHASE_TRACKING_INDICATOR = ["OVERDUE", "UPCOMING_ETA", "MISSING_PACKING_LIST", "PENDING_QC", "DELIVERY_ISSUE", "ON_SCHEDULE"] as const;
export const PURCHASE_TRACKING_INDICATOR_FILTER = ["OVERDUE", "UPCOMING_ETA"] as const;
// PU4 design choice D3: the button of column `Tindakan` (ui.md → Tindakan), first match in this order.
export const PURCHASE_TRACKING_NEXT_ACTION = [
  "FOLLOW_UP_SUPPLIER", "COMPLETE_PACKING_LIST", "DECIDE_REJECT_FOLLOWUP", "CREATE_DELIVERY", "MONITOR_QC", "MONITOR",
] as const;
// PU4 api.md → GET /:poSlug/eta-history.
export const PURCHASE_TRACKING_ETA_HISTORY_KIND = ["INITIAL", "PO_REVISION", "SHIPMENT_SET", "SHIPMENT_REVISION"] as const;
export const PURCHASE_TRACKING_ETA_HISTORY_SOURCE = ["PO", "TRACKING", "PO_AMEND", "SHIPMENT"] as const;
// Quantity flag of a PO item (lot-inspection BR28 to BR30): received above the net order, above 110% of it, or a short count.
export const PURCHASE_TRACKING_QUANTITY_FLAG = ["SURPLUS", "SURPLUS_OVER_TOLERANCE", "SHORTAGE"] as const;
// PUT production = SET, POST shipment = CREATE, PATCH shipment = UPDATE, PATCH remark = SET (BR21).
// AUTO_START = the first payment starts production on its own (termin-tracking BR15, S2).
// A caller that narrows by target (apps/api OPERATIONS_OF_TARGET, a web label map) gains the key in its track.
// DELETE = a batch removed (production batches, PB-BR12).
export const PURCHASE_TRACKING_CHANGE_OPERATION = ["SET", "CREATE", "UPDATE", "AUTO_START", "DELETE"] as const;
// Timeline status of a PO item in production (termin-tracking BR21, S3); flow.md → Timeline status.
export const PURCHASE_TRACKING_TIMELINE_STATUS = ["FINISHED", "OVERDUE", "NOT_STARTED", "NEAR_FINISH", "FOLLOW_UP", "IN_PRODUCTION"] as const;
// Finish and arrival status (BR33, BR34, S3 amendment): ATA − ETA is 0 (ON_TIME), above 0 (LATE), below 0 (EARLY).
export const PURCHASE_TRACKING_ARRIVAL_STATUS = ["ON_TIME", "LATE", "EARLY"] as const;
// PO Delivery tab (BR25, S3): in_transit = shipped and not arrived; all = every shipment in scope.
export const PURCHASE_TRACKING_DELIVERY_TAB = ["in_transit", "all"] as const;
// Delivery status of one shipment (BR25, S3).
export const PURCHASE_TRACKING_DELIVERY_STATUS = ["NOT_SHIPPED", "IN_TRANSIT", "LATE", "ARRIVED"] as const;
// EDIT: active PO. CORRECTION: completed PO (reason required). READ_ONLY: cancelled PO or no write grant.
export const PURCHASE_TRACKING_MODE = ["EDIT", "CORRECTION", "READ_ONLY"] as const;

export const PURCHASE_TRACKING_ERROR_CODE = {
  STALE_VERSION: "STALE_VERSION",
  IDEMPOTENCY_CONFLICT: "IDEMPOTENCY_CONFLICT",
  PO_NOT_EDITABLE: "PO_NOT_EDITABLE",
  REASON_REQUIRED: "REASON_REQUIRED",
  // Production batches (PB-BR3, PB-BR7, PB-AC16): the legacy production PUT on an item with several batches; an undo
  // after the quantity shipped; a shipment above the finished batch quantity.
  BATCH_REQUIRED: "BATCH_REQUIRED",
  QUANTITY_ALREADY_SHIPPED: "QUANTITY_ALREADY_SHIPPED",
  QUANTITY_NOT_FINISHED: "QUANTITY_NOT_FINISHED",
  // PU4 BR22: PUT /:poSlug/eta on a cancelled PO, a RECEIVED PO, or a PO whose Belum dikirim quantity is 0 (409).
  ETA_NOT_REVISABLE: "ETA_NOT_REVISABLE",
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

// Whole days of the termin-tracking S2 and S3 inputs; the table CHECKs bound the same ranges.
const ProductionDaysSchema = z
  .number({ error: "Hari produksi harus berupa angka" })
  .int("Hari produksi harus bilangan bulat")
  .min(1, "Hari produksi minimal 1")
  .max(999, "Hari produksi maksimal 999");
const TransitDaysSchema = z
  .number({ error: "Hari transit harus berupa angka" })
  .int("Hari transit harus bilangan bulat")
  .min(0, "Hari transit minimal 0")
  .max(365, "Hari transit maksimal 365");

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
const TakeSchema = zListTake;

// ─── Params ──────────────────────────────────────────────────────────────────
export const ParamPurchaseTrackingPoSchema = z.strictObject({ poSlug: StockSlugSchema });
export type ParamPurchaseTrackingPoDTO = z.infer<typeof ParamPurchaseTrackingPoSchema>;

export const ParamPurchaseTrackingProductionSchema = z.strictObject({ poSlug: StockSlugSchema, poItemSlug: StockSlugSchema });
export type ParamPurchaseTrackingProductionDTO = z.infer<typeof ParamPurchaseTrackingProductionSchema>;

// /:poSlug/items/:poItemSlug/batches/:batchSlug (production batches).
export const ParamPurchaseTrackingBatchSchema = z.strictObject({ poSlug: StockSlugSchema, poItemSlug: StockSlugSchema, batchSlug: StockSlugSchema });
export type ParamPurchaseTrackingBatchDTO = z.infer<typeof ParamPurchaseTrackingBatchSchema>;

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
      // PU4 (BR1, BR4): tracking status and indicator filters; a card click sends one of them.
      tracking_status: z.enum(PURCHASE_TRACKING_PO_STATUS, { error: "Status tracking tidak valid" }).optional(),
      indicator: z.enum(PURCHASE_TRACKING_INDICATOR_FILTER, { error: "Indikator harus OVERDUE atau UPCOMING_ETA" }).optional(),
      search: SearchSchema.optional(),
      page: PageSchema,
      take: TakeSchema,
    })
    .superRefine((value, ctx) => {
      if (value.status !== undefined) {
        // Tab `active` also accepts RECEIVED: a RECEIVED PO that is not Selesai stays open (PU4 BR1).
        const allowed: readonly string[] = value.tab === "active" ? [...PURCHASE_TRACKING_ACTIVE_STATUS, "RECEIVED"] : PURCHASE_TRACKING_HISTORY_STATUS;
        if (!allowed.includes(value.status)) ctx.addIssue({ code: "custom", path: ["status"], message: "Status tidak sesuai dengan tab" });
      }
      if (value.tracking_status !== undefined) {
        const allowed: readonly string[] = value.tab === "active" ? PURCHASE_TRACKING_PO_ACTIVE_STATUS : PURCHASE_TRACKING_PO_HISTORY_STATUS;
        if (!allowed.includes(value.tracking_status)) {
          ctx.addIssue({ code: "custom", path: ["tracking_status"], message: "Status tracking tidak sesuai dengan tab" });
        }
      }
      if (value.indicator !== undefined && value.tab !== "active") {
        ctx.addIssue({ code: "custom", path: ["indicator"], message: "Indikator hanya untuk tab PO Terbuka" });
      }
    })
);
export type QueryPurchaseTrackingDTO = z.infer<typeof QueryPurchaseTrackingSchema>;

// Page size of the S3 lists: ADR 0026 take with the default 50 of api.md → Query (S3).
const S3TakeSchema = zListTake.unwrap().default(50);

// GET /production-items (BR23): fixed order PO date ASC, PO id, PO item order.
export const QueryPurchaseTrackingProductionItemSchema = withListWindow(
  z.strictObject({
    category: z.enum(PurchaseOrderCategory, { error: "Kategori PO tidak valid" }).optional(),
    search: SearchSchema.optional(),
    page: PageSchema,
    take: S3TakeSchema,
  })
);
export type QueryPurchaseTrackingProductionItemDTO = z.infer<typeof QueryPurchaseTrackingProductionItemSchema>;

// GET /deliveries (BR25): tab in_transit orders by ETA ASC NULLS LAST; tab all by creation time DESC.
export const QueryPurchaseTrackingDeliverySchema = withListWindow(
  z.strictObject({
    tab: z.enum(PURCHASE_TRACKING_DELIVERY_TAB, { error: "Tab harus in_transit atau all" }).default("in_transit"),
    category: z.enum(PurchaseOrderCategory, { error: "Kategori PO tidak valid" }).optional(),
    search: SearchSchema.optional(),
    page: PageSchema,
    take: S3TakeSchema,
  })
);
export type QueryPurchaseTrackingDeliveryDTO = z.infer<typeof QueryPurchaseTrackingDeliverySchema>;

// GET /:poSlug/shipments: fixed order creation time DESC, id DESC.
export const QueryPurchaseTrackingShipmentSchema = withListWindow(z.strictObject({ page: PageSchema, take: TakeSchema }));
export type QueryPurchaseTrackingShipmentDTO = z.infer<typeof QueryPurchaseTrackingShipmentSchema>;

// GET /:poSlug/changes: fixed order event time DESC, id DESC.
export const QueryPurchaseTrackingChangeSchema = withListWindow(z.strictObject({ page: PageSchema, take: TakeSchema }));
export type QueryPurchaseTrackingChangeDTO = z.infer<typeof QueryPurchaseTrackingChangeSchema>;

// GET /:poSlug/eta-history (PU4): fixed order event time ASC, id ASC.
export const QueryPurchaseTrackingEtaHistorySchema = withListWindow(z.strictObject({ page: PageSchema, take: TakeSchema }));
export type QueryPurchaseTrackingEtaHistoryDTO = z.infer<typeof QueryPurchaseTrackingEtaHistorySchema>;

// ─── Requests ────────────────────────────────────────────────────────────────
// PUT /:poSlug/items/:poItemSlug/production. Send expected_revision 0 for the first save.
// The base schema has no refinement, so a form can `.omit()` and `.extend()` it (Zod 4 refuses both on a refined schema).
export const RequestPurchaseTrackingProductionBaseSchema = z.strictObject({
  idempotency_key: PurchaseTrackingCommandKeySchema,
  expected_revision: PurchaseTrackingProductionRevisionSchema,
  stage: PurchaseTrackingProductionStageEnumSchema,
  // BR17 (S2): whole days 1-999. The server computes the finish = start + days.
  // Amendment S3-B (BR35): the request has no start or finish date. The system sets the start, and
  // `finished` is the one action that sets or clears the ATA. The strict object refuses every date (422).
  // The response keeps all date fields.
  production_days: ProductionDaysSchema.nullable().optional(),
  // true = Tandai Selesai (ATA = today, Asia/Jakarta); false = Batalkan Selesai (clears the ATA).
  finished: z.boolean().optional(),
  blocker_note: BlockerNoteSchema.nullable().optional(),
  // Required by the service on a completed PO; the schema only bounds it.
  reason: StockReasonSchema.optional(),
});
export type RequestPurchaseTrackingProductionBaseDTO = z.input<typeof RequestPurchaseTrackingProductionBaseSchema>;
// Kept as its own name for callers; the request has no cross-field rule since BR35.
export const RequestPurchaseTrackingProductionSchema = RequestPurchaseTrackingProductionBaseSchema;
export type RequestPurchaseTrackingProductionDTO = z.input<typeof RequestPurchaseTrackingProductionSchema>;

// ─── Production batches (PB-BR1 to PB-BR12) ──────────────────────────────────
// POST /:poSlug/items/:poItemSlug/batches. The server numbers the batch and sets the start (BR35 rules per batch).
export const RequestPurchaseTrackingBatchCreateSchema = z.strictObject({
  idempotency_key: PurchaseTrackingCommandKeySchema,
  quantity: PurchaseTrackingQuantitySchema,
  production_days: ProductionDaysSchema.nullable().optional(),
  blocker_note: BlockerNoteSchema.nullable().optional(),
});
export type RequestPurchaseTrackingBatchCreateDTO = z.input<typeof RequestPurchaseTrackingBatchCreateSchema>;

// PUT /:poSlug/items/:poItemSlug/batches/:batchSlug. The request has no stage and no date: the server derives the stage
// (PB-BR9) and owns the dates. `finished` true or false is Tandai Selesai or Batalkan Selesai. The base has no refinement so a
// form can `.omit()` and `.extend()` it.
export const RequestPurchaseTrackingBatchUpdateBaseSchema = z.strictObject({
  idempotency_key: PurchaseTrackingCommandKeySchema,
  expected_revision: z.number({ error: "Revisi harus berupa angka" }).int("Revisi harus bilangan bulat").min(1, "Revisi minimal 1"),
  quantity: PurchaseTrackingQuantitySchema.optional(),
  production_days: ProductionDaysSchema.nullable().optional(),
  blocker_note: BlockerNoteSchema.nullable().optional(),
  finished: z.boolean().optional(),
  // Required by the service on a completed PO; the schema only bounds it.
  reason: StockReasonSchema.optional(),
});
export type RequestPurchaseTrackingBatchUpdateBaseDTO = z.input<typeof RequestPurchaseTrackingBatchUpdateBaseSchema>;
export const RequestPurchaseTrackingBatchUpdateSchema = RequestPurchaseTrackingBatchUpdateBaseSchema;
export type RequestPurchaseTrackingBatchUpdateDTO = z.input<typeof RequestPurchaseTrackingBatchUpdateSchema>;

// DELETE /:poSlug/items/:poItemSlug/batches/:batchSlug (JSON body): an unfinished batch only.
export const RequestPurchaseTrackingBatchDeleteSchema = z.strictObject({
  idempotency_key: PurchaseTrackingCommandKeySchema,
  expected_revision: z.number({ error: "Revisi harus berupa angka" }).int("Revisi harus bilangan bulat").min(1, "Revisi minimal 1"),
  reason: StockReasonSchema.optional(),
});
export type RequestPurchaseTrackingBatchDeleteDTO = z.input<typeof RequestPurchaseTrackingBatchDeleteSchema>;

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

// POST /:poSlug/shipments. BR39 (supersedes the shipment part of BR35): shipped_on is a business day; when it is absent the server
// sets today (Asia/Jakarta). The service refuses a day after today or before the PO date with 422 at shipped_on.
// There is no arrived_on: only the receive command sets it, and the strict object refuses it.
// The request schema equals the base; the web form extends the base.
export const RequestPurchaseTrackingShipmentCreateBaseSchema = z.strictObject({
  idempotency_key: PurchaseTrackingCommandKeySchema,
  transport_method: PurchaseTrackingTransportMethodSchema,
  reference: ReferenceSchema.nullable().optional(),
  // Additive (BR39): the ship date; absent = today. Not nullable.
  shipped_on: StockBusinessDateSchema.optional(),
  // Additive (BR26, S3): whole days 0-365. The server computes the ETA = ship date + days.
  // The request has no eta_date: the strict object refuses it (plan T40).
  transit_days: TransitDaysSchema.nullable().optional(),
  items: ShipmentItemsSchema,
  // Additive (single form, BR1, BR3, BR12): the service requires shipped_on and the destination once a document exists.
  note: ShipmentNoteSchema.optional(),
  delivery_note_number: ShipmentSjNumberSchema.optional(),
  delivery_note_date: StockBusinessDateSchema.optional(),
  destination_warehouse_slug: StockSlugSchema.optional(),
});
export type RequestPurchaseTrackingShipmentCreateBaseDTO = z.input<typeof RequestPurchaseTrackingShipmentCreateBaseSchema>;
export const RequestPurchaseTrackingShipmentCreateSchema = RequestPurchaseTrackingShipmentCreateBaseSchema;
export type RequestPurchaseTrackingShipmentCreateDTO = z.input<typeof RequestPurchaseTrackingShipmentCreateSchema>;

// PATCH /:poSlug/shipments/:shipmentSlug. Send only changed fields. A null clears an optional field.
// An items array replaces the whole allocation set; the service records the previous set in the change.
// There is no arrived_on: only the receive command sets it, and the strict object refuses it.
export const RequestPurchaseTrackingShipmentUpdateSchema = z
  .strictObject({
    idempotency_key: PurchaseTrackingCommandKeySchema,
    expected_revision: PurchaseTrackingRevisionSchema,
    transport_method: PurchaseTrackingTransportMethodSchema.optional(),
    reference: ReferenceSchema.nullable().optional(),
    // Additive (BR39): a new ship date (BR12: a change needs the note; BR6: locked after Terima Fisik). Not nullable.
    shipped_on: StockBusinessDateSchema.optional(),
    // Additive (BR26, S3): the service checks the days against the ship date (BR39: the new one when it changes).
    transit_days: TransitDaysSchema.nullable().optional(),
    items: ShipmentItemsSchema.optional(),
    // Additive (single form, BR12): required by the service when a save changes an existing ship date or transit days.
    note: ShipmentNoteSchema.optional(),
    delivery_note_number: ShipmentSjNumberSchema.nullable().optional(),
    delivery_note_date: StockBusinessDateSchema.nullable().optional(),
    destination_warehouse_slug: StockSlugSchema.optional(),
  })
  .superRefine((value, ctx) => {
    const changed = [
      value.transport_method, value.reference, value.shipped_on, value.transit_days, value.items,
      value.note, value.delivery_note_number, value.delivery_note_date, value.destination_warehouse_slug,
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

// PUT /:poSlug/eta (PU4 BR8, BR22). expected_version 0 means no ETA row yet. The strict object has no status, count,
// first-ETA, or version-result key (AB3). The reason is required when the PO has a latest PO ETA; the service checks that
// (422 at `reason`); the schema bounds it to 1-500 characters after trim. The service also checks the date against the PO date.
export const RequestPurchaseTrackingPoEtaSchema = z.strictObject({
  idempotency_key: PurchaseTrackingCommandKeySchema,
  expected_version: PoRemarkVersionSchema,
  eta_date: StockBusinessDateSchema,
  reason: StockReasonSchema.optional(),
});
export type RequestPurchaseTrackingPoEtaDTO = z.input<typeof RequestPurchaseTrackingPoEtaSchema>;

// PUT /:poSlug/eta with days (shipment-eta-list BR7, BR8; PU4 BR8, BR22). It replaces the date schema above, which plan
// task T19 removes. The service computes ETA PO = PO date + lead_time_days. expected_version 0 means no ETA row yet. The
// strict object has no eta_date, status, count, first-ETA, or version-result key (AB3). The reason is required when the PO
// has a latest PO ETA; the service checks that (422 at `reason`); the schema bounds it to 1-500 characters after trim.
export const RequestPurchaseTrackingPoEtaDaysSchema = z.strictObject({
  idempotency_key: PurchaseTrackingCommandKeySchema,
  expected_version: PoRemarkVersionSchema,
  lead_time_days: z
    .number({ error: "Lead time harus berupa angka" })
    .int("Lead time harus bilangan bulat")
    .min(0, "Lead time minimal 0 hari")
    .max(365, "Lead time maksimal 365 hari"),
  reason: StockReasonSchema.optional(),
});
export type RequestPurchaseTrackingPoEtaDaysDTO = z.input<typeof RequestPurchaseTrackingPoEtaDaysSchema>;

// Multipart part names of the shipment save (api.md → "Shipment create and edit").
// Part `payload` holds one JSON text that the shipment create or update schema validates;
// `sj_files` (0–5 files) and `packing_list_files` (0–5 files) hold the Surat Jalan files. The route and the service enforce
// the counts and sizes with QC_ARRIVAL_MAX_* from the QC incoming contract.
export const PURCHASE_TRACKING_ARRIVAL_PAYLOAD_FIELD = "payload";
export const PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD = "sj_files";
export const PURCHASE_TRACKING_ARRIVAL_PACKING_LIST_FILES_FIELD = "packing_list_files";

// ─── Responses ───────────────────────────────────────────────────────────────
const PoStatusSchema = z.enum(PURCHASE_TRACKING_STATUS);

export const ResponsePurchaseTrackingProductionSchema = z.object({
  po_item_slug: z.string(),
  stage: PurchaseTrackingProductionStageEnumSchema,
  planned_start_date: zDate.nullable(),
  planned_finish_date: zDate.nullable(),
  // Additive (BR17, BR30, S2).
  production_days: z.number().int().nullable().optional(),
  check_required: z.boolean().optional(),
  actual_start_date: zDate.nullable(),
  actual_finish_date: zDate.nullable(),
  blocker_note: z.string().nullable(),
  revision: PurchaseTrackingRevisionSchema,
  updated_by: z.string(),
  updated_at: zDate,
});
export type ResponsePurchaseTrackingProductionDTO = z.infer<typeof ResponsePurchaseTrackingProductionSchema>;

// S4-1 (BR6, BR8, BR9, BR18, AC19): the item field set of an item line, with no RM or FG identity (N8). `unit` stays
// the line unit name; unit_id is the line unit id.
const trackingItemLineFields = {
  ...purchaseItemIdentityFields,
  unit_id: z.number().int().positive(),
};

// One production batch (PB-BR1). The item level `production` object stays as the summary of the item.
export const ResponsePurchaseTrackingBatchSchema = z.object({
  slug: z.string(),
  batch_no: z.number().int().positive(),
  quantity: z.number().positive(),
  stage: PurchaseTrackingProductionStageEnumSchema,
  planned_start_date: zDate.nullable(),
  planned_finish_date: zDate.nullable(),
  production_days: z.number().int().nullable(),
  check_required: z.boolean(),
  actual_start_date: zDate.nullable(),
  actual_finish_date: zDate.nullable(),
  blocker_note: z.string().nullable(),
  /** The finished quantity of this batch is (partly) in a shipment: its production cannot change any more (PB-BR7). */
  in_delivery: z.boolean().default(false),
  revision: PurchaseTrackingRevisionSchema,
  updated_by: z.string(),
  updated_at: zDate,
});
export type ResponsePurchaseTrackingBatchDTO = z.infer<typeof ResponsePurchaseTrackingBatchSchema>;

export const ResponsePurchaseTrackingBatchDeleteSchema = z.object({ slug: z.string(), batch_no: z.number().int().positive() });
export type ResponsePurchaseTrackingBatchDeleteDTO = z.infer<typeof ResponsePurchaseTrackingBatchDeleteSchema>;

// The count result of one item in one shipment (lot-inspection BR32, BR33).
export const ResponsePurchaseTrackingCountResultSchema = z.object({
  received_qty: z.number().nonnegative(),
  // Both are null until every active lot of the item is counted.
  counted_qty: z.number().nonnegative().nullable(),
  // Hasil hitung − Dikirim.
  difference_qty: z.number().finite().nullable(),
  // One row per counted lot: the automatic note and the typed reasons.
  lots: z.array(z.object({
    lot_code: z.string(),
    note: z.string().nullable(),
    opened_box_reason: z.string().nullable(),
    over_receipt_reason: z.string().nullable(),
  })),
});
export type ResponsePurchaseTrackingCountResultDTO = z.infer<typeof ResponsePurchaseTrackingCountResultSchema>;

export const ResponsePurchaseTrackingShipmentItemSchema = z.object({
  po_item_slug: z.string(),
  unit: z.string().nullable(),
  quantity: z.number().positive(),
  // Additive: the room the Tandai Tiba dialog offers for this PO item (receipt flow BR5).
  arrival_room_qty: z.number().nonnegative().optional(),
  // Additive (single form): the destination of this item; null when the shipment destination applies.
  destination: z.object({ slug: z.string(), name: z.string(), kind: QCDestinationKindEnumSchema }).nullable().optional(),
  // lot-inspection BR32: null before `Terima Fisik`.
  count_result: ResponsePurchaseTrackingCountResultSchema.nullable(),
  // S4-1: `quantity` is in the line unit; item_unit_qty is that quantity in the item unit.
  ...trackingItemLineFields,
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
  // Additive (BR26, S3): ETA = shipped_on + transit_days.
  transit_days: z.number().int().nullable().optional(),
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
  delivery_note_number: z.string().nullable().optional(),
  delivery_note_date: zDate.nullable().optional(),
  // Additive (final-decision BR67): true when delivery_note_number is the internal number of its QC Incoming (I22), from the same snapshot.
  delivery_note_number_internal: z.boolean().optional(),
  destination: z.object({ slug: z.string(), name: z.string() }).nullable().optional(),
  documents: z.array(ResponsePurchaseTrackingShipmentDocumentSchema).optional(),
  // arrived_on != null; the web locks the sheet on it (BR6).
  is_received: z.boolean().optional(),
  // Additive (PU4 BR11): an open shipment without an active Packing List file (a legacy Surat Jalan only shipment).
  missing_packing_list: z.boolean().optional(),
  // True only on the save that created the incoming.
  incoming_created: z.boolean().optional(),
  created_by: z.string(),
  updated_by: z.string(),
  created_at: zDate,
  updated_at: zDate,
});
export type ResponsePurchaseTrackingShipmentDTO = z.infer<typeof ResponsePurchaseTrackingShipmentSchema>;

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

export const ResponsePurchaseTrackingShipmentListSchema = zPaginated(ResponsePurchaseTrackingShipmentSchema);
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

export const ResponsePurchaseTrackingChangeListSchema = zPaginated(ResponsePurchaseTrackingChangeSchema);
export type ResponsePurchaseTrackingChangeListDTO = z.infer<typeof ResponsePurchaseTrackingChangeListSchema>;

// PU4 BR15: QC quantities of an item or of a unit. `hold_qty` counts lots decided HOLD only; `undecided_qty` counts lots
// without a quality decision; `good_shortfall_qty` = max(net ordered - GOOD, 0).
export const ResponsePurchaseTrackingQcSchema = z.object({
  undecided_qty: z.number().nonnegative(),
  hold_qty: z.number().nonnegative(),
  good_qty: z.number().nonnegative(),
  reject_qty: z.number().nonnegative(),
  good_shortfall_qty: z.number().nonnegative(),
});
export type ResponsePurchaseTrackingQcDTO = z.infer<typeof ResponsePurchaseTrackingQcSchema>;

// Quantities per unit. Shipment-derived fields are null when the PO has no shipment data (history PO).
export const ResponsePurchaseTrackingTotalSchema = z.object({
  unit: z.string().nullable(),
  ordered_qty: z.number().nonnegative(),
  shipped_qty: z.number().nonnegative().nullable(),
  remaining_to_ship_qty: z.number().nonnegative().nullable(),
  excess_shipped_qty: z.number().nonnegative().nullable(),
  received_qty: z.number().nonnegative(),
  supplier_open_qty: z.number().nonnegative(),
  // Additive (PU4 BR14): `Dalam perjalanan`, null when the PO has no shipment data.
  in_transit_qty: z.number().nonnegative().nullable().optional(),
  // Additive (PU4 BR15): the detail only.
  qc: ResponsePurchaseTrackingQcSchema.optional(),
});
export type ResponsePurchaseTrackingTotalDTO = z.infer<typeof ResponsePurchaseTrackingTotalSchema>;

// shipment-eta-list BR1, BR2: one shipment of a list row; `no` is its entry number in the PO (created_at, id).
export const ResponsePurchaseTrackingShipmentEtaSchema = z.object({
  no: z.number().int().min(1),
  eta_date: zDate.nullable(),
  arrived_on: zDate.nullable(),
});
export type ResponsePurchaseTrackingShipmentEtaDTO = z.infer<typeof ResponsePurchaseTrackingShipmentEtaSchema>;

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
  // lot-inspection BR31: the different flags of the items. Empty on a cancelled PO.
  quantity_flags: z.array(z.enum(PURCHASE_TRACKING_QUANTITY_FLAG)),
  totals: z.array(ResponsePurchaseTrackingTotalSchema),
  // Additive (PU4, H06): each field is optional so a deployed client still parses the row.
  tracking_status: z.enum(PURCHASE_TRACKING_PO_STATUS).optional(),
  indicators: z.array(z.enum(PURCHASE_TRACKING_INDICATOR)).optional(),
  // BR23: the earliest ETA of the open shipments and the latest PO ETA while Belum dikirim is above 0.
  latest_eta_date: zDate.nullable().optional(),
  next_action: z.enum(PURCHASE_TRACKING_NEXT_ACTION).optional(),
  // BR5 Total Item.
  item_count: z.number().int().nonnegative().optional(),
  // BR13: distinct non-null shipment references, at most 10.
  references: z.array(z.string()).max(10).optional(),
  // BR5: PU1 fields. Until the PU1 lock `source` is the PO source and `priority` is null.
  source: PurchaseOrderSourceEnumSchema.optional(),
  priority: z.string().nullable().optional(),
  // Additive (shipment-eta-list BR1 to BR4, H06): the first three shipments, the count of all shipments, and the PO ETA
  // of the quantity not shipped (BR3; null when the PO has none).
  shipment_etas: z.array(ResponsePurchaseTrackingShipmentEtaSchema).max(3).optional(),
  shipment_count: z.number().int().nonnegative().optional(),
  unshipped_eta: z.object({ eta_date: zDate.nullable() }).nullable().optional(),
});
export type ResponsePurchaseTrackingRowDTO = z.infer<typeof ResponsePurchaseTrackingRowSchema>;

// BR4: counts over category and search, not over tracking_status or indicator (design choice D1).
export const ResponsePurchaseTrackingCardsSchema = z.object({
  open: z.number().int().nonnegative(),
  waiting_shipment: z.number().int().nonnegative(),
  in_transit: z.number().int().nonnegative(),
  upcoming_eta: z.number().int().nonnegative(),
  overdue: z.number().int().nonnegative(),
  partially_received: z.number().int().nonnegative(),
  completed: z.number().int().nonnegative(),
});
export type ResponsePurchaseTrackingCardsDTO = z.infer<typeof ResponsePurchaseTrackingCardsSchema>;

export const ResponsePurchaseTrackingListSchema = zPaginated(ResponsePurchaseTrackingRowSchema, QueryPurchaseTrackingSchema).extend({
  summary: z.object({ cards: ResponsePurchaseTrackingCardsSchema }).optional(),
});
export type ResponsePurchaseTrackingListDTO = z.infer<typeof ResponsePurchaseTrackingListSchema>;

// PU4 api.md → Response (GET /:poSlug): the ETA block. `version` is 0 when the PO has no ETA row.
export const ResponsePurchaseTrackingEtaSchema = z.object({
  initial_eta_date: zDate.nullable(),
  po_eta_date: zDate.nullable(),
  latest_eta_date: zDate.nullable(),
  // Latest minus first ETA in whole days; null without both.
  initial_delay_days: z.number().int().nullable(),
  version: PoRemarkVersionSchema,
  // BR22 and the write key.
  can_revise: z.boolean(),
  // Additive (shipment-eta-list BR9): latest PO ETA − PO date in calendar days; null without a PO ETA.
  po_eta_lead_days: z.number().int().nonnegative().nullable().optional(),
});
export type ResponsePurchaseTrackingEtaDTO = z.infer<typeof ResponsePurchaseTrackingEtaSchema>;

// PUT /:poSlug/eta: the new ETA block; `replayed` is true on a replay of the same key.
export const ResponsePurchaseTrackingPoEtaResultSchema = z.object({
  eta: ResponsePurchaseTrackingEtaSchema,
  replayed: z.boolean().optional(),
});
export type ResponsePurchaseTrackingPoEtaResultDTO = z.infer<typeof ResponsePurchaseTrackingPoEtaResultSchema>;

// GET /:poSlug/eta-history, oldest first.
export const ResponsePurchaseTrackingEtaHistoryEntrySchema = z.object({
  kind: z.enum(PURCHASE_TRACKING_ETA_HISTORY_KIND),
  // Number of a revision in time order over the PO and its shipments; null for INITIAL and SHIPMENT_SET.
  revision_no: z.number().int().min(1).nullable(),
  eta_date: zDate,
  previous_eta_date: zDate.nullable(),
  source: z.enum(PURCHASE_TRACKING_ETA_HISTORY_SOURCE),
  shipment: z.object({ slug: z.string(), reference: z.string().nullable() }).nullable(),
  reason: z.string().nullable(),
  // Null for INITIAL.
  actor_email: z.string().nullable(),
  created_at: zDate,
});
export type ResponsePurchaseTrackingEtaHistoryEntryDTO = z.infer<typeof ResponsePurchaseTrackingEtaHistoryEntrySchema>;

export const ResponsePurchaseTrackingEtaHistoryListSchema = zPaginated(ResponsePurchaseTrackingEtaHistoryEntrySchema);
export type ResponsePurchaseTrackingEtaHistoryListDTO = z.infer<typeof ResponsePurchaseTrackingEtaHistoryListSchema>;

export const ResponsePurchaseTrackingItemSchema = z.object({
  slug: z.string(),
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
  // lot-inspection BR27 to BR30: null without a flag. The surplus is the sum over the counted lots.
  quantity_flag: z.enum(PURCHASE_TRACKING_QUANTITY_FLAG).nullable(),
  count_surplus_qty: z.number().nonnegative(),
  production: ResponsePurchaseTrackingProductionSchema.nullable(),
  // S4-1: quantities are in the line unit; item_unit_qty is net_ordered_qty in the item unit.
  ...trackingItemLineFields,
  // Additive (production batches): the batches of the item by number, the finished quantity, and the net quantity not
  // yet in a batch. The `production` object above is the summary of the batches (PB-BR5).
  batches: z.array(ResponsePurchaseTrackingBatchSchema).optional(),
  finished_qty: z.number().nonnegative().optional(),
  unallocated_qty: z.number().nonnegative().optional(),
  // Additive (PU4 BR14, BR15): quantity in transit and the QC quantities of the item.
  in_transit_qty: z.number().nonnegative().optional(),
  qc: ResponsePurchaseTrackingQcSchema.optional(),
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
  // Additive (PU4): the ETA block and the pending REJECT follow-up count (BR17).
  eta: ResponsePurchaseTrackingEtaSchema.optional(),
  pending_reject_followup_count: z.number().int().nonnegative().optional(),
});
export type ResponsePurchaseTrackingDetailDTO = z.infer<typeof ResponsePurchaseTrackingDetailSchema>;

// ─── S3 lists (termin-tracking api.md → Slice S3) ─────────────────────────────
export const ResponsePurchaseTrackingProductionItemSchema = z.object({
  po: z.object({
    slug: z.string(),
    po_number: z.string().nullable(),
    po_date: zDate,
    category: z.enum(PurchaseOrderCategory),
    supplier: z.object({ slug: z.string(), name: z.string() }),
  }),
  po_item_slug: z.string(),
  unit: z.string().nullable(),
  net_ordered_qty: z.number().nonnegative(),
  shipped_qty: z.number().nonnegative(),
  // shipped − net ordered; the list keeps only negative rows (BR22, BR23).
  outstanding_qty: z.number().negative(),
  production: ResponsePurchaseTrackingProductionSchema.nullable(),
  timeline_status: z.enum(PURCHASE_TRACKING_TIMELINE_STATUS).nullable(),
  days_left: z.number().int().nullable(),
  // Additive (BR33): actual_finish_date − planned_finish_date; null without either date.
  finish_deviation_days: z.number().int().nullable().optional(),
  finish_status: z.enum(PURCHASE_TRACKING_ARRIVAL_STATUS).nullable().optional(),
  can_edit_production: z.boolean(),
  // S4-1 (Delivery list on items): quantities are in the line unit; item_unit_qty is net_ordered_qty in the item unit.
  ...trackingItemLineFields,
});
export type ResponsePurchaseTrackingProductionItemDTO = z.infer<typeof ResponsePurchaseTrackingProductionItemSchema>;

// summary.outstanding_by_unit[].qty is a positive decimal string (absolute value of the sum, AC29).
export const ResponsePurchaseTrackingProductionSummarySchema = z.object({
  po_count: z.number().int().nonnegative(),
  item_count: z.number().int().nonnegative(),
  supplier_count: z.number().int().nonnegative(),
  outstanding_by_unit: z.array(
    z.object({
      unit: z.string().nullable(),
      qty: z.string().regex(/^\d+(\.\d+)?$/, "Kuantitas harus desimal positif").refine((value) => Number(value) > 0, "Kuantitas harus positif"),
    }),
  ),
});
export type ResponsePurchaseTrackingProductionSummaryDTO = z.infer<typeof ResponsePurchaseTrackingProductionSummarySchema>;

export const ResponsePurchaseTrackingProductionItemListSchema = zPaginated(ResponsePurchaseTrackingProductionItemSchema).extend({
  summary: ResponsePurchaseTrackingProductionSummarySchema,
});
export type ResponsePurchaseTrackingProductionItemListDTO = z.infer<typeof ResponsePurchaseTrackingProductionItemListSchema>;

export const ResponsePurchaseTrackingDeliverySchema = z.object({
  slug: z.string(),
  transport_method: z.string(),
  reference: z.string().nullable(),
  shipped_on: zDate.nullable(),
  eta_date: zDate.nullable(),
  transit_days: z.number().int().nullable(),
  arrived_on: zDate.nullable(),
  po: z.object({
    slug: z.string(),
    po_number: z.string().nullable(),
    category: z.enum(PurchaseOrderCategory),
    status: PoStatusSchema,
    supplier: z.object({ slug: z.string(), name: z.string() }),
  }),
  item_count: z.number().int().nonnegative(),
  status: z.enum(PURCHASE_TRACKING_DELIVERY_STATUS),
  // Null without an ETA; 0 when on time (api.md → Response S3).
  late_days: z.number().int().nonnegative().nullable(),
  // Additive (BR34): arrived_on − eta_date; null without either date.
  arrival_deviation_days: z.number().int().nullable().optional(),
  arrival_status: z.enum(PURCHASE_TRACKING_ARRIVAL_STATUS).nullable().optional(),
  // lot-inspection BR31: the different flags of the items in this shipment.
  quantity_flags: z.array(z.enum(PURCHASE_TRACKING_QUANTITY_FLAG)),
  // Additive (shipment-eta-list BR5): entry number of this shipment and the count of all shipments of its PO.
  shipment_no: z.number().int().min(1).optional(),
  shipment_count: z.number().int().min(1).optional(),
});
export type ResponsePurchaseTrackingDeliveryDTO = z.infer<typeof ResponsePurchaseTrackingDeliverySchema>;

export const ResponsePurchaseTrackingDeliveryListSchema = zPaginated(ResponsePurchaseTrackingDeliverySchema);
export type ResponsePurchaseTrackingDeliveryListDTO = z.infer<typeof ResponsePurchaseTrackingDeliveryListSchema>;
