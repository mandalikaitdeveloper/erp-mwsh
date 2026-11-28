import { z } from "zod";
import { zDate, zQueryNumber, withListWindow } from "../../lib/boundary.js";
import {
  MovementEntityTypeEnumSchema,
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

// Warehouse transfer contract (docs/modules/warehouse/transfer/api.md). Lines are identified by
// `item_slug` + `stock_condition` at create, and by `line_id` after that. The server computes every
// counter, status, and actor: a body key that is not listed here is refused (AB7).

// BR4: a line moves GOOD or REJECT stock. HOLD is refused (AC5).
export const STOCK_TRANSFER_CONDITIONS = ["GOOD", "REJECT"] as const;
export const StockTransferConditionEnumSchema = z.enum(STOCK_TRANSFER_CONDITIONS, {
  error: "Kondisi stok transfer harus GOOD atau REJECT",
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
// Draft line (create, edit). RM quantities have 2 decimals; the service refuses a fraction on an FG line.
export const StockTransferLineInputSchema = z.strictObject({
  item_slug: StockSlugSchema,
  stock_condition: StockTransferConditionEnumSchema,
  qty: RMStockQuantitySchema,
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
  items?: ReadonlyArray<{ line_id?: string | undefined; item_slug?: string | undefined; stock_condition?: string | undefined }> | undefined;
};

// Cross-field rule: a line appears once. Zod refuses .pick()/.partial() on a refined object, so the
// bases stay unrefined and the route applies this check with .superRefine(validateStockTransferLines).
export function validateStockTransferLines(value: StockTransferLineRules, ctx: z.RefinementCtx): void {
  const seen = new Set<string>();
  value.items?.forEach((item, index) => {
    const key = item.line_id ?? `${item.item_slug ?? ""}|${item.stock_condition ?? ""}`;
    if (seen.has(key)) ctx.addIssue({ code: "custom", path: ["items", index], message: "Baris tidak boleh duplikat" });
    seen.add(key);
  });
}

// ─── Request: draft (create POST /, edit PUT /:slug) ─────────────────────────
// Create takes no expected_version; edit requires it. The server sets the document number, status, and actors.
export const RequestStockTransferSchema = z.strictObject({
  entity_type: MovementEntityTypeEnumSchema.optional(),
  source_warehouse_slug: StockSlugSchema.optional(),
  destination_warehouse_slug: StockSlugSchema.optional(),
  notes: StockNotesSchema.optional(),
  items: z.array(StockTransferLineInputSchema).min(1, "Minimal 1 baris").max(MAX_LINES, `Maksimal ${MAX_LINES} baris`).optional(),
  expected_version: StockTransferVersionSchema.optional(),
  idempotency_key: StockTransferIdempotencyKeySchema,
});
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

// Counters are stored sums (data.md → Normalization). free_qty is sent − received − returned − lost − pending.
export const ResponseStockTransferItemSchema = z.object({
  id: z.uuid(),
  item: z.object({ slug: z.string(), code: z.string().nullable(), name: z.string() }),
  stock_condition: StockTransferConditionEnumSchema,
  requested_qty: RMStockBalanceQuantitySchema,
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

// One history row of stock_transfer_events. The actor is the snapshot of the event.
export const ResponseStockTransferEventSchema = z.object({
  action: z.string(),
  status_before: StockTransferStatusEnumSchema.nullable(),
  status_after: StockTransferStatusEnumSchema.nullable(),
  reason: z.string().nullable(),
  actor: StockTransferActorSchema,
  created_at: zDate,
});
export type ResponseStockTransferEventDTO = z.infer<typeof ResponseStockTransferEventSchema>;

// One projection for list and detail. Detail adds items, receipts, resolutions, and timeline.
export const ResponseStockTransferSchema = z.object({
  slug: z.string(),
  document_number: z.string(),
  entity_type: MovementEntityTypeEnumSchema,
  status: StockTransferStatusEnumSchema,
  version: StockTransferVersionSchema,
  source_warehouse: StockTransferWarehouseReferenceSchema,
  destination_warehouse: StockTransferWarehouseReferenceSchema,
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
  page: zQueryNumber.pipe(z.number().int().min(1, "Halaman minimal 1")).default(1),
  take: zQueryNumber.pipe(z.number().int().min(1, "Jumlah per halaman minimal 1").max(500, "Jumlah per halaman maksimal 500")).default(20),
  sortBy: z.enum(STOCK_TRANSFER_SORT_KEYS).default("created_at"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
}));
export type QueryStockTransferDTO = z.infer<typeof QueryStockTransferSchema>;

// GET /item-options: items with their GOOD and REJECT stock at the source Warehouse.
export const QueryStockTransferItemOptionSchema = z.object({
  source_warehouse: StockSlugSchema,
  entity_type: MovementEntityTypeEnumSchema,
  search: z.string().trim().max(100, "Pencarian maksimal 100 karakter").transform((value) => value || undefined).optional(),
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
export const ResponseStockTransferListSchema = z.object({
  items: z.array(ResponseStockTransferSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  take: z.number().int().positive(),
  query: QueryStockTransferSchema,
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
});
export type ResponseStockTransferWarehouseOptionDTO = z.infer<typeof ResponseStockTransferWarehouseOptionSchema>;

export const ResponseStockTransferItemOptionSchema = z.object({
  slug: z.string(),
  code: z.string().nullable(),
  name: z.string(),
  good_qty: RMStockBalanceQuantitySchema,
  reject_qty: RMStockBalanceQuantitySchema,
});
export type ResponseStockTransferItemOptionDTO = z.infer<typeof ResponseStockTransferItemOptionSchema>;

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
