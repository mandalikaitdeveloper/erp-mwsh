import { z } from "zod";
import { zDate, zQueryBool, zQueryNumber, withListWindow } from "../../lib/boundary.js";
import { zPaginated } from "../../lib/paginated.js";
import {
  ITEM_TYPE,
  MovementEntityTypeEnumSchema,
  StockDomainEnumSchema,
  StockTransferLocationKindEnumSchema,
  StockTransferOutletDirectionEnumSchema,
  StockTransferReceiptStatusEnumSchema,
  StockTransferResolutionKindEnumSchema,
  StockTransferResolutionStatusEnumSchema,
  StockTransferStatusEnumSchema,
  WAREHOUSE_TYPE,
} from "../../enums.js";
import {
  RMStockBalanceQuantitySchema,
  RMStockNonnegativeQuantitySchema,
  RMStockQuantitySchema,
  StockNotesSchema,
  StockReasonSchema,
  StockSlugSchema,
} from "../../inventory/stock-condition/stock-condition.schema.js";
import { WarehouseNextStepsSchema } from "../next-step.schema.js";

// Warehouse transfer contract (docs/modules/warehouse/transfer/api.md). S7c1: a new draft holds ITEM lines,
// identified by `item_id` at create, and by `line_id` after that. A line of a document made before S7c1 (LEGACY)
// is readable only: no request names `item_slug`, `rm_id`, or `fg_id` (BR49, AC99). The server computes every
// counter, status, and actor: a body key that is not listed here is refused (AB7).

// BR4 (S7e, ADR 0027): a line moves GOOD, REJECT, or RETURN stock. HOLD is refused (AC5).
export const STOCK_TRANSFER_CONDITIONS = ["GOOD", "REJECT", "RETURN"] as const;
export const StockTransferConditionEnumSchema = z.enum(STOCK_TRANSFER_CONDITIONS, {
  error: "Kondisi stok transfer harus GOOD, REJECT, atau RETURN",
});
export type StockTransferConditionEnumDTO = z.infer<typeof StockTransferConditionEnumSchema>;

// List tabs. The mapping to statuses is in api.md → List query.
export const STOCK_TRANSFER_STATUS_GROUPS = [
  "draft",
  "preparing",
  "pending_approval",
  "ready_to_send",
  "in_transit",
  "completed",
  "cancelled",
] as const;
export const StockTransferStatusGroupEnumSchema = z.enum(STOCK_TRANSFER_STATUS_GROUPS, { error: "Kelompok status tidak valid" });
export type StockTransferStatusGroupEnumDTO = z.infer<typeof StockTransferStatusGroupEnumSchema>;

// Slice 2 (ux-flow BR16, C4): the list also takes `status_group=my_tasks`, the transfers with a next step
// the actor can take. It is a filter, not a status group: the seven groups above stay a closed list.
export const STOCK_TRANSFER_LIST_VIEWS = [...STOCK_TRANSFER_STATUS_GROUPS, "my_tasks"] as const;
export const StockTransferListViewEnumSchema = z.enum(STOCK_TRANSFER_LIST_VIEWS, { error: "Kelompok status tidak valid" });
export type StockTransferListViewEnumDTO = z.infer<typeof StockTransferListViewEnumSchema>;

export const STOCK_TRANSFER_SORT_KEYS = ["created_at", "document_number"] as const;
export const STOCK_TRANSFER_PRINT_KINDS = ["PACKING_LIST", "DELIVERY_NOTE", "RECEIPT_PROOF", "DIFFERENCE_REPORT"] as const;
export const StockTransferPrintKindEnumSchema = z.enum(STOCK_TRANSFER_PRINT_KINDS, { error: "Jenis cetak tidak valid" });
export type StockTransferPrintKindEnumDTO = z.infer<typeof StockTransferPrintKindEnumSchema>;

const StockTransferVersionSchema = z.number().int("Versi harus bilangan bulat").positive("Versi harus > 0");
const StockTransferIdempotencyKeySchema = z.uuid("Idempotency key harus UUID");
const StockTransferLineIdSchema = z.uuid("ID baris tidak valid");
const MAX_LINES = 100;

// ─── Request items ───────────────────────────────────────────────────────────
// BR50 (S7e, ADR 0027): an item transfer carries GOOD, REJECT, or RETURN lines. HOLD is refused.
// REJECT and RETURN apply to FG items only; the service checks the item type.
export const StockTransferItemConditionSchema = z.enum(["GOOD", "REJECT", "RETURN"], { error: "Kondisi ini tidak bisa ditransfer" });
export type StockTransferItemConditionDTO = z.infer<typeof StockTransferItemConditionSchema>;

// Draft ITEM line (create, edit). RM quantities have 2 decimals; the service refuses a fraction on an FG line.
// `stock_condition` is optional: GOOD, REJECT, or RETURN. The strict object refuses item_slug, rm_id, and fg_id (AC99).
export const StockTransferLineInputSchema = z.strictObject({
  item_id: z.guid("Item tidak valid"),
  qty: RMStockQuantitySchema,
  stock_condition: StockTransferItemConditionSchema.optional(),
});
export type StockTransferLineInputDTO = z.input<typeof StockTransferLineInputSchema>;

// Prepared quantity of one line: 0 to the packing list quantity (BR9); the service checks the upper bound.
export const StockTransferPrepareItemSchema = z.strictObject({
  line_id: StockTransferLineIdSchema,
  prepared_qty: RMStockNonnegativeQuantitySchema,
});
export type StockTransferPrepareItemDTO = z.input<typeof StockTransferPrepareItemSchema>;

// Received quantity of one line: 0 to the free difference (BR12); the service checks the bound and the total.
export const StockTransferReceiptItemInputSchema = z.strictObject({
  line_id: StockTransferLineIdSchema,
  qty: RMStockNonnegativeQuantitySchema,
});
export type StockTransferReceiptItemInputDTO = z.input<typeof StockTransferReceiptItemInputSchema>;

type StockTransferLineRules = {
  items?: ReadonlyArray<{ line_id?: string | undefined; item_id?: string | undefined; stock_condition?: string | undefined }> | undefined;
};

// Cross-field rule: a line appears once. A missing stock_condition means GOOD, so an item with and without
// the literal is one line. Zod refuses .pick()/.partial() on a refined object, so the bases stay unrefined
// and the route applies this check with .superRefine(validateStockTransferLines).
export function validateStockTransferLines(value: StockTransferLineRules, ctx: z.RefinementCtx): void {
  const seen = new Set<string>();
  value.items?.forEach((item, index) => {
    const key = item.line_id ?? `${item.item_id ?? ""}|${item.stock_condition ?? "GOOD"}`;
    if (seen.has(key)) ctx.addIssue({ code: "custom", path: ["items", index], message: "Baris tidak boleh duplikat" });
    seen.add(key);
  });
}

type StockTransferEndRules = {
  source_warehouse_slug?: string | undefined;
  source_outlet_slug?: string | undefined;
  destination_warehouse_slug?: string | undefined;
  destination_outlet_slug?: string | undefined;
};

// S7f (ADR 0028, BR77–BR79): each side of a draft is a Warehouse or an outlet, never both and never neither. The route applies
// this check with .superRefine(validateStockTransferEnds), as it does for the lines. The base stays unrefined (L397). The rules that
// need the database (the outlet is live, the Warehouse supplies it, no outlet to outlet) stay in the service.
export function validateStockTransferEnds(value: StockTransferEndRules, ctx: z.RefinementCtx): void {
  const sides = [
    { warehouse: value.source_warehouse_slug, outlet: value.source_outlet_slug, name: "source", label: "asal" },
    { warehouse: value.destination_warehouse_slug, outlet: value.destination_outlet_slug, name: "destination", label: "tujuan" },
  ] as const;
  for (const side of sides) {
    const path = [`${side.name}_warehouse_slug`];
    if (side.warehouse !== undefined && side.outlet !== undefined) {
      ctx.addIssue({ code: "custom", path, message: `Pilih gudang atau outlet ${side.label}, tidak keduanya` });
    } else if (side.warehouse === undefined && side.outlet === undefined) {
      ctx.addIssue({ code: "custom", path, message: `Pilih gudang atau outlet ${side.label}` });
    }
  }
}

// ─── Request: draft (create POST /, edit PUT /:slug) ─────────────────────────
// Create takes no expected_version; edit requires it. The server sets the document number, status, and actors.
// `entity_type` is required with no default: it is the item type of an ITEM document (BR49, transfer data.md → S7c1).
// S7f: each end is a Warehouse slug or an outlet slug; the refine "exactly one source and one destination" is `validateStockTransferEnds`.
export const RequestStockTransferBaseSchema = z.strictObject({
  entity_type: MovementEntityTypeEnumSchema,
  source_warehouse_slug: StockSlugSchema.optional(),
  destination_warehouse_slug: StockSlugSchema.optional(),
  source_outlet_slug: StockSlugSchema.optional(),
  destination_outlet_slug: StockSlugSchema.optional(),
  notes: StockNotesSchema.optional(),
  items: z.array(StockTransferLineInputSchema).min(1, "Minimal 1 baris").max(MAX_LINES, `Maksimal ${MAX_LINES} baris`).optional(),
  expected_version: StockTransferVersionSchema.optional(),
  idempotency_key: StockTransferIdempotencyKeySchema,
});
export type RequestStockTransferBaseDTO = z.input<typeof RequestStockTransferBaseSchema>;

// The name stays an unrefined object (L212): the API route and the web form call .pick(), .required(), and .omit() on it, and Zod 4
// refuses those on a refined object. Callers that need the ends rule add .superRefine(validateStockTransferEnds).
export const RequestStockTransferSchema = RequestStockTransferBaseSchema;
export type RequestStockTransferDTO = z.input<typeof RequestStockTransferSchema>;

// ─── Request: prepare (POST /:slug/prepare) and request-send (POST /:slug/request-send) ──
// Prepare requires items. Request-send takes items only for "Simpan dan Ajukan".
export const RequestStockTransferPrepareSchema = z.strictObject({
  items: z.array(StockTransferPrepareItemSchema).min(1, "Minimal 1 baris").max(MAX_LINES, `Maksimal ${MAX_LINES} baris`).optional(),
  expected_version: StockTransferVersionSchema.optional(),
  idempotency_key: StockTransferIdempotencyKeySchema,
});
export type RequestStockTransferPrepareDTO = z.input<typeof RequestStockTransferPrepareSchema>;

// ─── Request: receipt check (POST /:slug/receipts) ───────────────────────────
export const RequestStockTransferReceiptSchema = z.strictObject({
  items: z.array(StockTransferReceiptItemInputSchema).min(1, "Minimal 1 baris").max(MAX_LINES, `Maksimal ${MAX_LINES} baris`),
  expected_version: StockTransferVersionSchema,
  idempotency_key: StockTransferIdempotencyKeySchema,
});
export type RequestStockTransferReceiptDTO = z.input<typeof RequestStockTransferReceiptSchema>;

// ─── Request: return or loss (POST /:slug/resolutions) ───────────────────────
export const RequestStockTransferResolutionSchema = z.strictObject({
  line_id: StockTransferLineIdSchema,
  kind: StockTransferResolutionKindEnumSchema,
  qty: RMStockQuantitySchema,
  reason: StockReasonSchema,
  expected_version: StockTransferVersionSchema,
  idempotency_key: StockTransferIdempotencyKeySchema,
});
export type RequestStockTransferResolutionDTO = z.input<typeof RequestStockTransferResolutionSchema>;

// ─── Request: reservation reduction (POST /:slug/reservation-reductions) ─────
// S7c1 (BR50, AC108, AC109): lowers `reserved_qty` of ITEM lines before Send. The service checks that each target is
// at least `prepared_qty` and below the current `reserved_qty`, and that the document is ITEM. `requested_qty` and
// `prepared_qty` do not change. The base stays unrefined for the dialog form (L397); the request adds the duplicate check.
export const StockTransferReservationReductionLineSchema = z.strictObject({
  line_id: StockTransferLineIdSchema,
  reserved_qty: RMStockNonnegativeQuantitySchema,
});
export type StockTransferReservationReductionLineDTO = z.input<typeof StockTransferReservationReductionLineSchema>;

export const RequestStockTransferReservationReductionBaseSchema = z.strictObject({
  lines: z.array(StockTransferReservationReductionLineSchema).min(1, "Minimal 1 baris").max(MAX_LINES, `Maksimal ${MAX_LINES} baris`),
  reason: StockReasonSchema,
  expected_version: StockTransferVersionSchema,
  idempotency_key: StockTransferIdempotencyKeySchema,
});
export type RequestStockTransferReservationReductionBaseDTO = z.input<typeof RequestStockTransferReservationReductionBaseSchema>;

export const RequestStockTransferReservationReductionSchema = RequestStockTransferReservationReductionBaseSchema.superRefine((value, ctx) => {
  const seen = new Set<string>();
  value.lines.forEach((reduction, index) => {
    if (seen.has(reduction.line_id)) ctx.addIssue({ code: "custom", path: ["lines", index], message: "Baris tidak boleh duplikat" });
    seen.add(reduction.line_id);
  });
});
export type RequestStockTransferReservationReductionDTO = z.input<typeof RequestStockTransferReservationReductionSchema>;

// ─── Request: receipt at an outlet (POST /:slug/outlet-receipt) ──────────────
// S7f (BR77): the outlet receives a Kiriman in one step, with no approval. A line names the item, not the line id: FG items only.
// `received_qty` is a whole number from 0 to the sent quantity; the service checks the upper bound and the free difference.
export const StockTransferOutletReceiptLineSchema = z.strictObject({
  item_id: z.guid("Item tidak valid"),
  received_qty: z.number("Jumlah harus berupa angka").finite().int("Jumlah FG harus bilangan bulat").min(0, "Jumlah tidak boleh negatif").max(1_000_000_000, "Jumlah melebihi batas maksimum"),
});
export type StockTransferOutletReceiptLineDTO = z.input<typeof StockTransferOutletReceiptLineSchema>;

export const RequestStockTransferOutletReceiptBaseSchema = z.strictObject({
  expected_version: StockTransferVersionSchema,
  lines: z.array(StockTransferOutletReceiptLineSchema).min(1, "Minimal 1 baris").max(MAX_LINES, `Maksimal ${MAX_LINES} baris`),
  idempotency_key: StockTransferIdempotencyKeySchema,
});
export type RequestStockTransferOutletReceiptBaseDTO = z.input<typeof RequestStockTransferOutletReceiptBaseSchema>;

export const RequestStockTransferOutletReceiptSchema = RequestStockTransferOutletReceiptBaseSchema.superRefine((value, ctx) => {
  const seen = new Set<string>();
  value.lines.forEach((receiptLine, index) => {
    if (seen.has(receiptLine.item_id)) ctx.addIssue({ code: "custom", path: ["lines", index, "item_id"], message: "Barang tidak boleh ganda" });
    seen.add(receiptLine.item_id);
  });
});
export type RequestStockTransferOutletReceiptDTO = z.input<typeof RequestStockTransferOutletReceiptSchema>;

// ─── Request: one action on an existing document ─────────────────────────────
// Submit, approve, send, receipt approve, return confirm, loss approve, and outcome cancel pick
// expected_version and idempotency_key. Reject and cancel also require reason.
export const RequestStockTransferActionSchema = z.strictObject({
  expected_version: StockTransferVersionSchema.optional(),
  idempotency_key: StockTransferIdempotencyKeySchema,
  reason: StockReasonSchema.optional(),
});
export type RequestStockTransferActionDTO = z.input<typeof RequestStockTransferActionSchema>;

// ─── Response ────────────────────────────────────────────────────────────────
export const StockTransferActorSchema = z.object({ id: z.string(), email: z.string(), name: z.string() });
export type StockTransferActorDTO = z.infer<typeof StockTransferActorSchema>;

const StockTransferWarehouseReferenceSchema = z.object({ slug: z.string(), name: z.string() });

// S7f (ADR 0028): one end of a transfer, a Warehouse or an outlet. The old `source_warehouse` and `destination_warehouse` stay;
// the response holds both forms, and a later task makes the Warehouse ones null for an outlet end.
export const StockTransferLocationReferenceSchema = z.object({
  kind: StockTransferLocationKindEnumSchema,
  slug: z.string(),
  name: z.string(),
});
export type StockTransferLocationReferenceDTO = z.infer<typeof StockTransferLocationReferenceSchema>;

// Counters are stored sums (data.md → Normalization). free_qty is sent − received − returned − lost − pending.
// S7c1 (L212): a LEGACY line has `slug` and `code`; an ITEM line has `id`, `sku`, and `type`. Every S7c1 field is optional in the lock,
// so a response written before S7c1 still parses. A later task tightens the two shapes.
export const ResponseStockTransferLineItemSchema = z.object({
  name: z.string(),
  slug: z.string().optional(),
  code: z.string().nullable().optional(),
  id: z.string().optional(),
  sku: z.string().optional(),
  type: z.enum(ITEM_TYPE).optional(),
});
export type ResponseStockTransferLineItemDTO = z.infer<typeof ResponseStockTransferLineItemSchema>;

export const ResponseStockTransferItemSchema = z.object({
  id: z.uuid(),
  stock_domain: StockDomainEnumSchema.optional(),
  item: ResponseStockTransferLineItemSchema,
  stock_condition: StockTransferConditionEnumSchema,
  requested_qty: RMStockBalanceQuantitySchema,
  // GOOD quantity held at the source by the draft; 0 for a LEGACY line (BR50).
  reserved_qty: RMStockBalanceQuantitySchema.optional(),
  // S7c2 (BR61): `reserved_qty` minus `qty` of the source key of an ITEM line, when above 0. Otherwise 0. The total of
  // the key, not split across transfers. Detail only. Optional in the lock (L212).
  shortage_qty: RMStockBalanceQuantitySchema.optional(),
  prepared_qty: RMStockBalanceQuantitySchema,
  sent_qty: RMStockBalanceQuantitySchema,
  received_qty: RMStockBalanceQuantitySchema,
  returned_qty: RMStockBalanceQuantitySchema,
  lost_qty: RMStockBalanceQuantitySchema,
  pending_qty: RMStockBalanceQuantitySchema,
  free_qty: RMStockBalanceQuantitySchema,
});
export type ResponseStockTransferItemDTO = z.infer<typeof ResponseStockTransferItemSchema>;

export const ResponseStockTransferReceiptSchema = z.object({
  id: z.uuid(),
  sequence: z.number().int().positive(),
  status: StockTransferReceiptStatusEnumSchema,
  approval_required: z.boolean(),
  checked_by: StockTransferActorSchema,
  decided_by: StockTransferActorSchema.nullable(),
  decided_at: zDate.nullable(),
  reject_reason: z.string().nullable(),
  posting_group_id: z.uuid().nullable(),
  created_at: zDate,
  items: z.array(z.object({ line_id: z.uuid(), qty: RMStockBalanceQuantitySchema })),
});
export type ResponseStockTransferReceiptDTO = z.infer<typeof ResponseStockTransferReceiptSchema>;

export const ResponseStockTransferResolutionSchema = z.object({
  id: z.uuid(),
  line_id: z.uuid(),
  kind: StockTransferResolutionKindEnumSchema,
  status: StockTransferResolutionStatusEnumSchema,
  qty: RMStockBalanceQuantitySchema,
  reason: z.string(),
  recorded_by: StockTransferActorSchema,
  decided_by: StockTransferActorSchema.nullable(),
  decided_at: zDate.nullable(),
  reject_reason: z.string().nullable(),
  posting_group_id: z.uuid().nullable(),
  created_at: zDate,
});
export type ResponseStockTransferResolutionDTO = z.infer<typeof ResponseStockTransferResolutionSchema>;

// One entry of the `details` of a RESERVATION_REDUCED event (transfer data.md → S7c1).
export const ResponseStockTransferEventDetailSchema = z.object({
  line_id: z.uuid(),
  item_id: z.string(),
  reserved_before: RMStockBalanceQuantitySchema,
  reserved_after: RMStockBalanceQuantitySchema,
});
export type ResponseStockTransferEventDetailDTO = z.infer<typeof ResponseStockTransferEventDetailSchema>;

// One history row of stock_transfer_events. The actor is the snapshot of the event.
export const ResponseStockTransferEventSchema = z.object({
  action: z.string(),
  status_before: StockTransferStatusEnumSchema.nullable(),
  status_after: StockTransferStatusEnumSchema.nullable(),
  reason: z.string().nullable(),
  // Only a reservation reduction writes details; other events leave them null (L212: optional in the lock).
  details: z.array(ResponseStockTransferEventDetailSchema).nullable().optional(),
  actor: StockTransferActorSchema,
  created_at: zDate,
});
export type ResponseStockTransferEventDTO = z.infer<typeof ResponseStockTransferEventSchema>;

// S7c2 (transfer api.md → Read additions): the side of a transfer that is a frozen Warehouse. The wire values are
// uppercase; the service maps its internal lowercase TransferSide (ARC decision 8).
export const STOCK_TRANSFER_FROZEN_SIDES = ["SOURCE", "DESTINATION"] as const;
export const StockTransferFrozenSideEnumSchema = z.enum(STOCK_TRANSFER_FROZEN_SIDES, { error: "Sisi gudang tidak valid" });
export type StockTransferFrozenSideEnumDTO = z.infer<typeof StockTransferFrozenSideEnumSchema>;

// One entry per frozen side: the Warehouse name and the slug and number of its active opname (the UI links by `opname_slug`).
export const ResponseStockTransferFrozenSideSchema = z.object({
  side: StockTransferFrozenSideEnumSchema,
  warehouse_name: z.string(),
  opname_slug: z.string(),
  document_number: z.string(),
});
export type ResponseStockTransferFrozenSideDTO = z.infer<typeof ResponseStockTransferFrozenSideSchema>;

// One projection for list and detail. Detail adds items, receipts, resolutions, and timeline.
export const ResponseStockTransferSchema = z.object({
  slug: z.string(),
  document_number: z.string(),
  entity_type: MovementEntityTypeEnumSchema,
  // LEGACY = made before S7c1 (the web shows "Stok lama"); ITEM = item stock. Optional in the lock (L212).
  stock_domain: StockDomainEnumSchema.optional(),
  // S7c2 (BR61): true when an unsent ITEM transfer holds a reserved line on a short key. False for every LEGACY document.
  // List row and detail. Optional in the lock (L212).
  held: z.boolean().optional(),
  // S7c2 (BR57): one entry per side that is a frozen Warehouse; empty when none. Detail only. Optional in the lock (L212).
  frozen_sides: z.array(ResponseStockTransferFrozenSideSchema).optional(),
  status: StockTransferStatusEnumSchema,
  version: StockTransferVersionSchema,
  source_warehouse: StockTransferWarehouseReferenceSchema,
  destination_warehouse: StockTransferWarehouseReferenceSchema,
  // S7f: the two ends as a location reference. Optional in the lock (L212); the service sends both from T8 on.
  source: StockTransferLocationReferenceSchema.optional(),
  destination: StockTransferLocationReferenceSchema.optional(),
  notes: z.string().nullable(),
  // Taken once at the request-send; null before it (BR21).
  send_approval_required: z.boolean().nullable(),
  sent_by: StockTransferActorSchema.nullable(),
  sent_at: zDate.nullable(),
  send_posting_group_id: z.uuid().nullable(),
  cancel_reason: z.string().nullable(),
  cancelled_by: StockTransferActorSchema.nullable(),
  cancelled_at: zDate.nullable(),
  created_by: z.string(),
  created_at: zDate,
  updated_at: zDate,
  summary: z.object({
    line_count: z.number().int().nonnegative(),
    total_requested: RMStockBalanceQuantitySchema,
    total_prepared: RMStockBalanceQuantitySchema,
    total_sent: RMStockBalanceQuantitySchema,
    // Open difference: sent minus received, returned, and lost.
    total_open: RMStockBalanceQuantitySchema,
  }),
  items: z.array(ResponseStockTransferItemSchema).optional(),
  receipts: z.array(ResponseStockTransferReceiptSchema).optional(),
  resolutions: z.array(ResponseStockTransferResolutionSchema).optional(),
  timeline: z.array(ResponseStockTransferEventSchema).optional(),
  // Slice 2 (ux-flow C4, C5): a list row holds the steps the actor can take now; the detail holds every open step.
  next_steps: WarehouseNextStepsSchema.optional(),
  // Mutation responses: true when an idempotent replay returns the first result.
  replayed: z.boolean().optional(),
});
export type ResponseStockTransferDTO = z.infer<typeof ResponseStockTransferSchema>;

// ─── Query / Param ───────────────────────────────────────────────────────────
export const QueryStockTransferSchema = withListWindow(z.object({
  search: z.string().trim().max(100, "Pencarian maksimal 100 karakter").transform((value) => value || undefined).optional(),
  status_group: StockTransferListViewEnumSchema.optional(),
  entity_type: MovementEntityTypeEnumSchema.optional(),
  source_warehouse: StockSlugSchema.optional(),
  destination_warehouse: StockSlugSchema.optional(),
  // S7f: filters the transfers that have this outlet at an end, and the direction of the outlet end (api.md → Changed endpoints).
  outlet: StockSlugSchema.optional(),
  direction: StockTransferOutletDirectionEnumSchema.optional(),
  // S7f: `true` keeps only the transfers with an outlet source or an outlet destination. Absent: no change (the "Stok Item Outlet" Transfer tab).
  has_outlet_end: zQueryBool.optional(),
  page: zQueryNumber.pipe(z.number().int().min(1, "Halaman minimal 1")).default(1),
  take: zQueryNumber.pipe(z.number().int().min(1, "Jumlah per halaman minimal 1").max(500, "Jumlah per halaman maksimal 500")).default(20),
  sortBy: z.enum(STOCK_TRANSFER_SORT_KEYS).default("created_at"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
}));
export type QueryStockTransferDTO = z.infer<typeof QueryStockTransferSchema>;

// GET /item-options (S7c1, ITEM only): items of `entity_type` with their GOOD stock at the source Warehouse.
export const QueryStockTransferItemOptionSchema = z.object({
  source_warehouse_slug: StockSlugSchema,
  // S7f (BR78): the source outlet of a Retur, with `stock_condition=RETURN`. Optional in the lock (L212). `source_warehouse_slug` stays
  // required here: making it optional breaks `transfer.service.ts:211` in apps/api (additive lock). The BE task that serves a Retur lookup relaxes it.
  source_outlet_slug: StockSlugSchema.optional(),
  entity_type: MovementEntityTypeEnumSchema,
  search: z.string().trim().max(100, "Pencarian maksimal 100 karakter").transform((value) => value || undefined).optional(),
  take: zQueryNumber.pipe(z.number().int().min(1, "Jumlah minimal 1").max(100, "Jumlah maksimal 100")).default(25),
  // S7e: the condition whose stock the option shows. Optional: the service treats a missing value as GOOD (L212, additive lock).
  stock_condition: StockTransferItemConditionSchema.optional(),
});
export type QueryStockTransferItemOptionDTO = z.infer<typeof QueryStockTransferItemOptionSchema>;

// GET /warehouse-options (revision 2026-11-22, BR35): `filter` and `source` list the Warehouses of the
// actor's scope; `destination` lists the Warehouses supplied from `source_warehouse`.
export const STOCK_TRANSFER_WAREHOUSE_OPTION_PURPOSES = ["filter", "source", "destination"] as const;
export const QueryStockTransferWarehouseOptionSchema = z
  .object({
    purpose: z.enum(STOCK_TRANSFER_WAREHOUSE_OPTION_PURPOSES, { error: "Tujuan opsi gudang tidak valid" }).default("filter"),
    source_warehouse: StockSlugSchema.optional(),
  })
  .superRefine((value, ctx) => {
    if (value.purpose === "destination" && value.source_warehouse === undefined) {
      ctx.addIssue({ code: "custom", path: ["source_warehouse"], message: "Gudang asal wajib diisi untuk opsi gudang tujuan" });
    }
    if (value.purpose !== "destination" && value.source_warehouse !== undefined) {
      ctx.addIssue({ code: "custom", path: ["source_warehouse"], message: "Gudang asal hanya untuk opsi gudang tujuan" });
    }
  });
export type QueryStockTransferWarehouseOptionDTO = z.infer<typeof QueryStockTransferWarehouseOptionSchema>;

// GET /outlet-warehouse-options (S7f, BR78): the Warehouses that supply one outlet.
export const QueryStockTransferOutletWarehouseOptionSchema = z.object({ outlet_slug: StockSlugSchema });
export type QueryStockTransferOutletWarehouseOptionDTO = z.infer<typeof QueryStockTransferOutletWarehouseOptionSchema>;

// GET /outlet-item-options (S7f, api.md → S7f delta; contract-lock deviation 3): FG items with RETURN Sisa at the source outlet of a Retur.
// A separate query keeps `source_warehouse_slug` required on /item-options.
export const QueryStockTransferOutletItemOptionSchema = z.object({
  source_outlet_slug: StockSlugSchema,
  search: z.string().trim().max(100, "Pencarian maksimal 100 karakter").transform((value) => value || undefined).optional(),
  take: zQueryNumber.pipe(z.number().int().min(1, "Jumlah minimal 1").max(100, "Jumlah maksimal 100")).default(25),
});
export type QueryStockTransferOutletItemOptionDTO = z.infer<typeof QueryStockTransferOutletItemOptionSchema>;

// GET /:slug/print: only the bukti penerimaan names a receipt.
export const QueryStockTransferPrintSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("PACKING_LIST") }),
  z.strictObject({ kind: z.literal("DELIVERY_NOTE") }),
  z.strictObject({ kind: z.literal("DIFFERENCE_REPORT") }),
  z.strictObject({ kind: z.literal("RECEIPT_PROOF"), receipt: z.uuid("ID pemeriksaan penerimaan tidak valid") }),
], { error: "Jenis cetak tidak valid" });
export type QueryStockTransferPrintDTO = z.infer<typeof QueryStockTransferPrintSchema>;

export const ParamStockTransferSchema = z.object({ slug: StockSlugSchema });
export type ParamStockTransferDTO = z.infer<typeof ParamStockTransferSchema>;

export const ParamStockTransferReceiptSchema = z.object({
  slug: StockSlugSchema,
  receipt: z.uuid("ID pemeriksaan penerimaan tidak valid"),
});
export type ParamStockTransferReceiptDTO = z.infer<typeof ParamStockTransferReceiptSchema>;

export const ParamStockTransferResolutionSchema = z.object({
  slug: StockSlugSchema,
  id: z.uuid("ID penyelesaian selisih tidak valid"),
});
export type ParamStockTransferResolutionDTO = z.infer<typeof ParamStockTransferResolutionSchema>;

// ─── Response: list, options, print data ─────────────────────────────────────
// The list returns the page and one count per tab for the other filters, from one grouped query.
export const ResponseStockTransferListSchema = zPaginated(ResponseStockTransferSchema, QueryStockTransferSchema).extend({
  group_counts: z.object({
    draft: z.number().int().nonnegative(),
    preparing: z.number().int().nonnegative(),
    pending_approval: z.number().int().nonnegative(),
    ready_to_send: z.number().int().nonnegative(),
    in_transit: z.number().int().nonnegative(),
    completed: z.number().int().nonnegative(),
    cancelled: z.number().int().nonnegative(),
    // Slice 2 (ux-flow C4): the total of `status_group=my_tasks`. Not a status group: no "Semua" sum counts it.
    my_tasks: z.number().int().nonnegative().optional(),
  }),
});
export type ResponseStockTransferListDTO = z.infer<typeof ResponseStockTransferListSchema>;

// GET /warehouse-options: Warehouses with the STANDARD role.
export const ResponseStockTransferWarehouseOptionSchema = z.object({
  slug: z.string(),
  name: z.string(),
  type: z.array(z.enum(WAREHOUSE_TYPE)),
  // S7e: SUPPLY for a Warehouse that supplies the transfer, REVERSE for a Warehouse that receives a return. Optional in the lock (L212).
  route: z.enum(["SUPPLY", "REVERSE"]).optional(),
});
export type ResponseStockTransferWarehouseOptionDTO = z.infer<typeof ResponseStockTransferWarehouseOptionSchema>;

// S7f (BR77): `purpose=destination` also lists the outlets that the source Warehouse supplies, with `route: "OUTLET"` and an empty `type`.
// A separate schema keeps the closed list of `route` above unchanged: widening it breaks the web form type (additive lock, L212).
// The BE and FE tasks of S7f move the destination options to this schema.
export const ResponseStockTransferDestinationOptionSchema = ResponseStockTransferWarehouseOptionSchema.extend({
  route: z.enum(["SUPPLY", "REVERSE", "OUTLET"]).optional(),
});
export type ResponseStockTransferDestinationOptionDTO = z.infer<typeof ResponseStockTransferDestinationOptionSchema>;

// GET /outlet-warehouse-options: one Warehouse that supplies the outlet.
export const ResponseStockTransferOutletWarehouseOptionSchema = z.object({
  slug: z.string(),
  name: z.string(),
  type: z.array(z.enum(WAREHOUSE_TYPE)),
});
export type ResponseStockTransferOutletWarehouseOptionDTO = z.infer<typeof ResponseStockTransferOutletWarehouseOptionSchema>;

// One ITEM option: GOOD quantity, Dipesan, and Tersedia at the source Warehouse. The service lists rows with good_available_qty > 0.
// S7e: qty, reserved_qty, and available_qty of the condition the query names (`stock_condition`). Optional in the lock (L212).
export const ResponseStockTransferItemOptionSchema = z.object({
  item_id: z.string(),
  sku: z.string(),
  name: z.string(),
  good_qty: RMStockBalanceQuantitySchema,
  good_reserved_qty: RMStockBalanceQuantitySchema,
  good_available_qty: RMStockBalanceQuantitySchema,
  qty: RMStockBalanceQuantitySchema.optional(),
  reserved_qty: RMStockBalanceQuantitySchema.optional(),
  available_qty: RMStockBalanceQuantitySchema.optional(),
});
export type ResponseStockTransferItemOptionDTO = z.infer<typeof ResponseStockTransferItemOptionSchema>;

// One outlet item option (S7f): RETURN quantity, Dipesan, and Tersedia of an FG item at the source outlet. The service lists rows with available_qty > 0.
export const ResponseStockTransferOutletItemOptionSchema = z.object({
  item_id: z.string(),
  sku: z.string(),
  name: z.string(),
  qty: RMStockBalanceQuantitySchema,
  reserved_qty: RMStockBalanceQuantitySchema,
  available_qty: RMStockBalanceQuantitySchema,
});
export type ResponseStockTransferOutletItemOptionDTO = z.infer<typeof ResponseStockTransferOutletItemOptionSchema>;

// Print data per kind (BR22). The API returns data; the web app writes the HTML. Every kind holds the lines.
const PrintTransferSchema = ResponseStockTransferSchema.required({ items: true });
const PrintBaseShape = { transfer: PrintTransferSchema, generated_at: zDate };

export const ResponseStockTransferPrintDataSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("PACKING_LIST"), ...PrintBaseShape }),
  z.object({ kind: z.literal("DELIVERY_NOTE"), ...PrintBaseShape }),
  z.object({ kind: z.literal("RECEIPT_PROOF"), ...PrintBaseShape, receipt: ResponseStockTransferReceiptSchema }),
  z.object({ kind: z.literal("DIFFERENCE_REPORT"), ...PrintBaseShape, resolutions: z.array(ResponseStockTransferResolutionSchema) }),
], { error: "Jenis cetak tidak valid" });
export type ResponseStockTransferPrintDataDTO = z.infer<typeof ResponseStockTransferPrintDataSchema>;
