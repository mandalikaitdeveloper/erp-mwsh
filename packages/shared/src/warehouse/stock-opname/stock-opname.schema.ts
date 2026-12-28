import { z } from "zod";
import { zDate, zQueryBool, zQueryNumber, withListWindow, zListTake } from "../../lib/boundary.js";
import { zPaginated } from "../../lib/paginated.js";
import { hasMaxDecimals } from "../../lib/decimal.js";
import {
  ITEM_TYPE,
  MovementEntityTypeEnumSchema,
  StockDomainEnumSchema,
  StockOpnameDecisionTypeEnumSchema,
  StockOpnameStatusEnumSchema,
  WAREHOUSE_TYPE,
} from "../../enums.js";
import {
  FGStockNonnegativeQuantitySchema,
  RMStockBalanceQuantitySchema,
  RMStockNonnegativeQuantitySchema,
  StockBusinessDateSchema,
  StockReasonSchema,
  StockSlugSchema,
} from "../stock/stock-condition.schema.js";
import { WarehouseNextStepsSchema } from "../next-step.schema.js";

// Wire contract of the warehouse stock opname (docs/modules/warehouse/stock-opname/api.md).
// Every write body is strict: a field the server computes (status, tolerance_pct, system_qty) is a 422 (AB1, AB9).

// ─── Shared primitives ──────────────────────────────────────────────────
// A stock period or a count month: YYYY-MM.
export const StockOpnamePeriodSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Format periode YYYY-MM");
export type StockOpnamePeriodDTO = z.infer<typeof StockOpnamePeriodSchema>;

export const StockOpnameIdempotencyKeySchema = z.uuid("Idempotency key harus UUID");
export type StockOpnameIdempotencyKeyDTO = z.infer<typeof StockOpnameIdempotencyKeySchema>;
const accountId = z.string().trim().min(1, "Akun wajib diisi").max(36, "Akun tidak valid");
const stockOpnameNote = z.string().trim().min(1, "Catatan wajib diisi").max(500, "Catatan maksimal 500 karakter");
const searchText = (max: number) =>
  z.string().trim().max(max, `Pencarian maksimal ${max} karakter`).transform((value) => value || undefined).optional();

// ─── Request ────────────────────────────────────────────────────────────
// S7c2 (api.md rules 1, 2): every new opname is an ITEM opname. The request has no stock_domain and no stock_period.
export const RequestCreateStockOpnameSchema = z.strictObject({
  warehouse_slug: StockSlugSchema,
  scheduled_on: StockBusinessDateSchema,
  pic_account_id: accountId,
  idempotency_key: StockOpnameIdempotencyKeySchema,
});
export type RequestCreateStockOpnameDTO = z.infer<typeof RequestCreateStockOpnameSchema>;

// Edit of a planned ITEM opname (BR5). A LEGACY opname answers 409 STOCK_OPNAME_DOMAIN_INVALID.
export const RequestUpdateStockOpnameSchema = z
  .strictObject({
    scheduled_on: StockBusinessDateSchema.optional(),
    pic_account_id: accountId.optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), "Minimal satu field harus diubah");
export type RequestUpdateStockOpnameDTO = z.infer<typeof RequestUpdateStockOpnameSchema>;

// "Mulai hitung" and "Selesai hitung" carry no data; the strict body refuses any field.
export const RequestStartStockOpnameSchema = z.strictObject({});
export type RequestStartStockOpnameDTO = z.infer<typeof RequestStartStockOpnameSchema>;
export const RequestFinishStockOpnameSchema = z.strictObject({});
export type RequestFinishStockOpnameDTO = z.infer<typeof RequestFinishStockOpnameSchema>;

// The row names its entity type so the quantity rule is known: FG a whole number, RM two decimals (BR12).
// The service checks that item_id and entity_type match the item of the opname (BR11).
const countRow = <T extends "FG" | "RM">(entityType: T, counted: z.ZodType<number>) =>
  z.strictObject({ item_id: z.uuid("Item tidak valid"), entity_type: z.literal(entityType), counted_qty: counted });

// LEGACY branch: unchanged since before S7c2 (A30, no LEGACY contract change).
export const StockOpnameLegacyCountRowSchema = z.discriminatedUnion("entity_type", [
  countRow("FG", FGStockNonnegativeQuantitySchema),
  countRow("RM", RMStockNonnegativeQuantitySchema),
]);
export type StockOpnameLegacyCountRowDTO = z.infer<typeof StockOpnameLegacyCountRowSchema>;

// ITEM branch (S7c2, ARC decision 3): the line is named by `line_id`, the StockOpnameItem identity. The quantity has at
// most two decimals here; the service checks that an FG line gets a whole number, because the type comes from the line.
export const StockOpnameItemCountRowSchema = z.strictObject({
  line_id: z.uuid("Baris tidak valid"),
  counted_qty: RMStockNonnegativeQuantitySchema,
});
export type StockOpnameItemCountRowDTO = z.infer<typeof StockOpnameItemCountRowSchema>;

export const StockOpnameCountRowSchema = z.union([StockOpnameLegacyCountRowSchema, StockOpnameItemCountRowSchema]);
export type StockOpnameCountRowDTO = z.infer<typeof StockOpnameCountRowSchema>;

export const STOCK_OPNAME_COUNTS_MAX = 1000;
const countRows = <R extends z.ZodType>(row: R) =>
  z.array(row).min(1, "Minimal 1 item").max(STOCK_OPNAME_COUNTS_MAX, `Maksimal ${STOCK_OPNAME_COUNTS_MAX} item per simpan`);

export const RequestSaveStockOpnameLegacyCountsSchema = z.strictObject({
  items: countRows(StockOpnameLegacyCountRowSchema).refine(
    (rows) => new Set(rows.map((row) => row.item_id)).size === rows.length,
    "Item tidak boleh berulang",
  ),
});
export type RequestSaveStockOpnameLegacyCountsDTO = z.infer<typeof RequestSaveStockOpnameLegacyCountsSchema>;

// The reason is the shared reason of every changed line that already has an initial count. The service requires it
// (with the key) for such a line, and answers 422 `reason` when it is missing (api.md → Error cases).
export const RequestSaveStockOpnameItemCountsSchema = z.strictObject({
  items: countRows(StockOpnameItemCountRowSchema).refine(
    (rows) => new Set(rows.map((row) => row.line_id)).size === rows.length,
    "Baris tidak boleh berulang",
  ),
  reason: StockReasonSchema.optional(),
  idempotency_key: StockOpnameIdempotencyKeySchema.optional(),
});
export type RequestSaveStockOpnameItemCountsDTO = z.infer<typeof RequestSaveStockOpnameItemCountsSchema>;

// One body, two strict branches (ARC decision 3). A LEGACY save with `reason` or `idempotency_key` fits neither branch
// of a LEGACY opname: the service refuses it with 422 (ARC decision 5).
export const RequestSaveStockOpnameCountsSchema = z.union([RequestSaveStockOpnameLegacyCountsSchema, RequestSaveStockOpnameItemCountsSchema]);
export type RequestSaveStockOpnameCountsDTO = z.infer<typeof RequestSaveStockOpnameCountsSchema>;

// POST /:slug/items (S7c2): adds one active item as a line with a required count. FG whole and RM two decimals are
// checked by the service, which knows the item type (api.md → Request fields).
export const RequestAddStockOpnameItemSchema = z.strictObject({
  idempotency_key: StockOpnameIdempotencyKeySchema,
  item_id: z.guid("Item tidak valid"),
  counted_qty: RMStockNonnegativeQuantitySchema,
});
export type RequestAddStockOpnameItemDTO = z.infer<typeof RequestAddStockOpnameItemSchema>;

// POST /:slug/corrections (S7c2, BR59): corrects the counts of several lines with one reason and one key.
export const STOCK_OPNAME_CORRECTIONS_MAX = 500;
export const RequestStockOpnameCorrectionsSchema = z.strictObject({
  idempotency_key: StockOpnameIdempotencyKeySchema,
  reason: StockReasonSchema,
  items: z
    .array(StockOpnameItemCountRowSchema)
    .min(1, "Minimal 1 baris")
    .max(STOCK_OPNAME_CORRECTIONS_MAX, `Maksimal ${STOCK_OPNAME_CORRECTIONS_MAX} baris per koreksi`)
    .refine((rows) => new Set(rows.map((row) => row.line_id)).size === rows.length, "Baris tidak boleh berulang"),
});
export type RequestStockOpnameCorrectionsDTO = z.infer<typeof RequestStockOpnameCorrectionsSchema>;

// Post and approve: one key per dialog open (S11).
export const RequestPostStockOpnameSchema = z.strictObject({ idempotency_key: StockOpnameIdempotencyKeySchema });
export type RequestPostStockOpnameDTO = z.infer<typeof RequestPostStockOpnameSchema>;
// `extreme_confirmed_count` (BR32, 2026-12-28): the number of extreme items the approver confirmed. Optional in the
// lock (L212); the server treats a missing value as 0 and answers 422 when it differs from its own count.
export const RequestApproveStockOpnameSchema = z.strictObject({
  idempotency_key: StockOpnameIdempotencyKeySchema,
  extreme_confirmed_count: z.number("Jumlah item ekstrem harus angka").int("Jumlah item ekstrem harus bilangan bulat").min(0, "Jumlah item ekstrem minimal 0").optional(),
});
export type RequestApproveStockOpnameDTO = z.infer<typeof RequestApproveStockOpnameSchema>;

export const RequestReturnStockOpnameSchema = z.strictObject({ note: stockOpnameNote });
export type RequestReturnStockOpnameDTO = z.infer<typeof RequestReturnStockOpnameSchema>;

export const RequestCancelStockOpnameSchema = z.strictObject({ reason: StockReasonSchema });
export type RequestCancelStockOpnameDTO = z.infer<typeof RequestCancelStockOpnameSchema>;

// PUT /api/app/warehouse/:slug/opname-tolerance (BR24).
export const RequestStockOpnameToleranceSchema = z.strictObject({
  opname_tolerance_pct: z
    .number("Toleransi harus angka")
    .finite()
    .min(0, "Toleransi minimal 0")
    .max(100, "Toleransi maksimal 100")
    .refine(hasMaxDecimals(2), "Maksimal 2 angka desimal"),
});
export type RequestStockOpnameToleranceDTO = z.infer<typeof RequestStockOpnameToleranceSchema>;

// ─── Query / Param ──────────────────────────────────────────────────────
export const STOCK_OPNAME_SORT_KEYS = ["document_number", "scheduled_on", "stock_period", "status", "updated_at"] as const;

// Slice 2 (ux-flow BR20, C6): `my_tasks` = the opnames with a next step the actor can take now; `active` =
// COUNTING, COUNTED, or WAITING_APPROVAL. No default: a request without `view` keeps its meaning.
export const STOCK_OPNAME_LIST_VIEWS = ["my_tasks", "active"] as const;
export const StockOpnameListViewEnumSchema = z.enum(STOCK_OPNAME_LIST_VIEWS, { error: "Tampilan daftar tidak valid" });
export type StockOpnameListViewEnumDTO = z.infer<typeof StockOpnameListViewEnumSchema>;

export const QueryStockOpnameSchema = withListWindow(z.object({
  search: searchText(50),
  warehouse: StockSlugSchema.optional(),
  status: StockOpnameStatusEnumSchema.optional(),
  view: StockOpnameListViewEnumSchema.optional(),
  stock_period: StockOpnamePeriodSchema.optional(),
  page: zQueryNumber.pipe(z.number().int().min(1, "Halaman minimal 1")).default(1),
  take: zListTake,
  sortBy: z.enum(STOCK_OPNAME_SORT_KEYS).default("updated_at"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
}));
export type QueryStockOpnameDTO = z.infer<typeof QueryStockOpnameSchema>;

export const QueryStockOpnamePicOptionSchema = z.object({
  warehouse: StockSlugSchema,
  search: searchText(100),
});
export type QueryStockOpnamePicOptionDTO = z.infer<typeof QueryStockOpnamePicOptionSchema>;

// `code` is the LEGACY order; `group` and `sku` serve ITEM lines (S7c2, api.md → Request fields).
// `abs_difference` (2026-12-28) sorts by the absolute difference; it works only after the first finish.
export const STOCK_OPNAME_ITEM_SORT_KEYS = ["code", "name", "difference_pct", "group", "sku", "abs_difference"] as const;

// `sortBy` has no schema default: the schema cannot know the domain, and the default depends on it. The service uses
// `group` for an ITEM opname and `code` for a LEGACY opname (ARC decision 4).
export const QueryStockOpnameItemSchema = withListWindow(z.object({
  search: searchText(100),
  uncounted_only: zQueryBool.default(false),
  outside_only: zQueryBool.default(false),
  // 2026-12-28 (BR32): only the extreme items; ignored while the result is hidden, like `outside_only`.
  extreme_only: zQueryBool.default(false),
  page: zQueryNumber.pipe(z.number().int().min(1, "Halaman minimal 1")).default(1),
  take: zQueryNumber.pipe(z.number().int().min(1, "Jumlah per halaman minimal 1").max(100, "Jumlah per halaman maksimal 100")).default(100),
  sortBy: z.enum(STOCK_OPNAME_ITEM_SORT_KEYS).optional(),
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
}));
export type QueryStockOpnameItemDTO = z.infer<typeof QueryStockOpnameItemSchema>;

// GET /:slug/item-options (S7c2): active items that are not yet a line. No paging: the list is a search box.
export const QueryStockOpnameItemOptionSchema = z.object({
  search: searchText(100),
  take: zQueryNumber.pipe(z.number().int().min(1, "Jumlah minimal 1").max(100, "Jumlah maksimal 100")).default(25),
});
export type QueryStockOpnameItemOptionDTO = z.infer<typeof QueryStockOpnameItemOptionSchema>;

// GET /:slug/corrections (S7c2): the paged history, newest first.
export const QueryStockOpnameCorrectionSchema = withListWindow(z.object({
  page: zQueryNumber.pipe(z.number().int().min(1, "Halaman minimal 1")).default(1),
  take: zListTake,
}));
export type QueryStockOpnameCorrectionDTO = z.infer<typeof QueryStockOpnameCorrectionSchema>;

export const ParamStockOpnameSchema = z.object({ slug: StockSlugSchema });
export type ParamStockOpnameDTO = z.infer<typeof ParamStockOpnameSchema>;

// ─── Response ───────────────────────────────────────────────────────────
const accountRef = z.object({ id: z.string(), name: z.string() });

// Header fields of the list row and the detail.
const stockOpnameFields = {
  slug: z.string(),
  document_number: z.string(),
  // LEGACY = made before S7c2 (the web shows "Stok lama"); ITEM = item stock. Optional in the lock (L212).
  stock_domain: StockDomainEnumSchema.optional(),
  status: StockOpnameStatusEnumSchema,
  warehouse: z.object({ slug: z.string(), name: z.string(), type: z.array(z.enum(WAREHOUSE_TYPE)) }),
  scheduled_on: StockBusinessDateSchema,
  // Null for an ITEM opname: item stock has no month key (ADR 0023).
  stock_period: StockOpnamePeriodSchema.nullable(),
  count_month: StockOpnamePeriodSchema.nullable(),
  count_round: z.number().int().min(1),
  tolerance_pct: z.number().min(0).max(100),
  pic: accountRef,
  created_by: z.string(),
  started_at: zDate.nullable(),
  finished_at: zDate.nullable(),
  posted_at: zDate.nullable(),
  cancelled_at: zDate.nullable(),
  cancel_reason: z.string().nullable(),
  updated_at: zDate,
  // Slice 2 (ux-flow C6, C7): a list row holds the steps the actor can take now; the detail holds every open step.
  next_steps: WarehouseNextStepsSchema.optional(),
};

// Share of items without a difference, two decimals (BR16). Null while the result is hidden or the plan is PLANNED (BR10).
const accuracyPctField = z.number().min(0).max(100).nullable();

export const ResponseStockOpnameListItemSchema = z.object({ ...stockOpnameFields, accuracy_pct: accuracyPctField });
export type ResponseStockOpnameListItemDTO = z.infer<typeof ResponseStockOpnameListItemSchema>;

// GET /: the page, the query, and (slice 2, C6) the total of `view=my_tasks` for the other filters.
export const ResponseStockOpnameListSchema = zPaginated(ResponseStockOpnameListItemSchema, QueryStockOpnameSchema).extend({
  view_counts: z.object({ my_tasks: z.number().int().nonnegative().optional() }).optional(),
});
export type ResponseStockOpnameListDTO = z.infer<typeof ResponseStockOpnameListSchema>;

export const StockOpnameDecisionSchema = z.object({
  type: StockOpnameDecisionTypeEnumSchema,
  note: z.string().nullable(),
  round: z.number().int().min(1),
  decided_by: accountRef,
  decided_at: zDate,
});
export type StockOpnameDecisionDTO = z.infer<typeof StockOpnameDecisionSchema>;

// outside_count and accuracy_pct are null while the result is hidden: COUNTING in round 1 (BR10).
export const StockOpnameSummarySchema = z.object({
  item_count: z.number().int().min(0),
  counted_count: z.number().int().min(0),
  outside_count: z.number().int().min(0).nullable(),
  accuracy_pct: accuracyPctField,
  // 2026-12-28 (BR29, BR32): number of extreme items; null while the result is hidden. Optional in the lock (L212).
  extreme_count: z.number().int().min(0).nullable().optional(),
});
export type StockOpnameSummaryDTO = z.infer<typeof StockOpnameSummarySchema>;

export const ResponseStockOpnameSchema = z.object({
  ...stockOpnameFields,
  summary: StockOpnameSummarySchema,
  decisions: z.array(StockOpnameDecisionSchema),
});
export type ResponseStockOpnameDTO = z.infer<typeof ResponseStockOpnameSchema>;

// Post and approve answer the detail; a replay of the same key answers the first result with replayed true (S11).
export const ResponsePostStockOpnameSchema = ResponseStockOpnameSchema.extend({ replayed: z.boolean() });
export type ResponsePostStockOpnameDTO = z.infer<typeof ResponsePostStockOpnameSchema>;

// system_qty, difference, difference_pct, within_tolerance, and initial_counted_qty are null while the result is hidden (BR10).
// `id` is the line identity (StockOpnameItem). A LEGACY line has entity_type and code; an ITEM line has item_id,
// item_type, and sku (S7c2). Both identity families are optional in the lock (L212).
export const ResponseStockOpnameItemSchema = z.object({
  id: z.uuid(),
  entity_type: MovementEntityTypeEnumSchema.optional(),
  code: z.string().optional(),
  item_id: z.string().optional(),
  item_type: z.enum(ITEM_TYPE).optional(),
  sku: z.string().optional(),
  name: z.string(),
  counted_qty: RMStockBalanceQuantitySchema.nullable(),
  counted_at: zDate.nullable(),
  system_qty: RMStockBalanceQuantitySchema.nullable(),
  difference: z.number().finite().nullable(),
  difference_pct: z.number().finite().nullable(),
  within_tolerance: z.boolean().nullable(),
  // Set once at the first finish (BR59); null until then, while hidden, and on a LEGACY line.
  initial_counted_qty: RMStockBalanceQuantitySchema.nullable().optional(),
  // 2026-12-28 (BR29): the extreme mark; null while the result is hidden. Optional in the lock (L212).
  is_extreme: z.boolean().nullable().optional(),
});
export type ResponseStockOpnameItemDTO = z.infer<typeof ResponseStockOpnameItemSchema>;

// Counts preview: writes nothing. A LEGACY valid row carries entity_type so the save body is built from it. An ITEM
// valid row carries `line_id` and `sku` (S7c2, api.md → Response fields).
// 2026-12-28 (BR28, BR31): `line` and `name` always; `system_qty`, `difference`, and `is_extreme` only when the result
// is visible (absent in COUNTING round 1, BR10). All optional in the lock (L212). `difference` may be negative.
const previewReviewFields = {
  line: z.number().int().min(1).optional(),
  name: z.string().optional(),
  system_qty: RMStockBalanceQuantitySchema.optional(),
  difference: z.number().finite().optional(),
  is_extreme: z.boolean().optional(),
};
const legacyPreviewValidRow = z.object({
  item_id: z.uuid(),
  entity_type: MovementEntityTypeEnumSchema,
  code: z.string(),
  counted_qty: RMStockNonnegativeQuantitySchema,
  ...previewReviewFields,
});
const itemPreviewValidRow = z.object({
  line_id: z.uuid(),
  sku: z.string(),
  counted_qty: RMStockNonnegativeQuantitySchema,
  ...previewReviewFields,
});
const legacyPreviewRejectedRow = z.object({ line: z.number().int().min(1), code: z.string(), reason: z.string() });
const itemPreviewRejectedRow = z.object({ line: z.number().int().min(1), sku: z.string(), reason: z.string() });

export const ResponseStockOpnameCountsPreviewSchema = z.object({
  valid: z.array(z.union([legacyPreviewValidRow, itemPreviewValidRow])),
  valid_count: z.number().int().min(0),
  rejected: z.array(z.union([legacyPreviewRejectedRow, itemPreviewRejectedRow])),
});
export type ResponseStockOpnameCountsPreviewDTO = z.infer<typeof ResponseStockOpnameCountsPreviewSchema>;

// GET /:slug/item-options (S7c2): an active item that is not yet a line. `cutoff_good_qty` is the GOOD on hand now; it
// is null while the result is hidden (L414).
export const ResponseStockOpnameItemOptionSchema = z.object({
  id: z.string(),
  sku: z.string(),
  name: z.string(),
  item_type: z.enum(ITEM_TYPE),
  cutoff_good_qty: RMStockBalanceQuantitySchema.nullable(),
});
export type ResponseStockOpnameItemOptionDTO = z.infer<typeof ResponseStockOpnameItemOptionSchema>;

// POST /:slug/items (S7c2): the new line, the status after the add, and the replay flag (S11).
export const ResponseAddStockOpnameItemSchema = z.object({
  item: ResponseStockOpnameItemSchema,
  status: StockOpnameStatusEnumSchema,
  replayed: z.boolean(),
});
export type ResponseAddStockOpnameItemDTO = z.infer<typeof ResponseAddStockOpnameItemSchema>;

// One correction row (BR59). `actor.name` comes from the stored actor snapshot, so no account lookup runs per row (D09).
export const ResponseStockOpnameCorrectionSchema = z.object({
  id: z.uuid(),
  line_id: z.uuid(),
  sku: z.string(),
  name: z.string(),
  before_qty: RMStockBalanceQuantitySchema,
  corrected_qty: RMStockBalanceQuantitySchema,
  reason: z.string(),
  actor: accountRef,
  created_at: zDate,
});
export type ResponseStockOpnameCorrectionDTO = z.infer<typeof ResponseStockOpnameCorrectionSchema>;

// POST /:slug/corrections: the rows of this request, empty while the result is hidden (L414).
export const ResponseStockOpnameCorrectionsSchema = z.object({
  status: StockOpnameStatusEnumSchema,
  corrections: z.array(ResponseStockOpnameCorrectionSchema),
  replayed: z.boolean(),
});
export type ResponseStockOpnameCorrectionsDTO = z.infer<typeof ResponseStockOpnameCorrectionsSchema>;

// GET /:slug/corrections: the paged history, newest first. An empty page while the result is hidden.
export const ResponseStockOpnameCorrectionListSchema = zPaginated(ResponseStockOpnameCorrectionSchema, QueryStockOpnameCorrectionSchema);
export type ResponseStockOpnameCorrectionListDTO = z.infer<typeof ResponseStockOpnameCorrectionListSchema>;

export const ResponseStockOpnamePicOptionSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
});
export type ResponseStockOpnamePicOptionDTO = z.infer<typeof ResponseStockOpnamePicOptionSchema>;
