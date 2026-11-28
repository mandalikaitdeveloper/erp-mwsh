import { z } from "zod";
import { zDate, zQueryBool, zQueryNumber, withListWindow } from "../../lib/boundary.js";
import { hasMaxDecimals } from "../../lib/decimal.js";
import {
  MovementEntityTypeEnumSchema,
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
} from "../../inventory/stock-condition/stock-condition.schema.js";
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

const monthIndex = (yearMonth: string): number => {
  const [year, month] = yearMonth.split("-").map(Number);
  return (year ?? 0) * 12 + (month ?? 0);
};

// BR3: the stock period is the month of the scheduled date or the next month.
export function validateStockOpnamePeriod(
  value: { scheduled_on?: string; stock_period?: string },
  ctx: z.RefinementCtx,
): void {
  if (value.scheduled_on === undefined || value.stock_period === undefined) return;
  const gap = monthIndex(value.stock_period) - monthIndex(value.scheduled_on.slice(0, 7));
  if (gap !== 0 && gap !== 1) {
    ctx.addIssue({ code: "custom", path: ["stock_period"], message: "Periode stok harus bulan jadwal atau bulan berikutnya" });
  }
}

// ─── Request ────────────────────────────────────────────────────────────
export const RequestCreateStockOpnameSchema = z
  .strictObject({
    warehouse_slug: StockSlugSchema,
    scheduled_on: StockBusinessDateSchema,
    stock_period: StockOpnamePeriodSchema,
    pj_account_id: accountId,
    idempotency_key: StockOpnameIdempotencyKeySchema,
  })
  .superRefine(validateStockOpnamePeriod);
export type RequestCreateStockOpnameDTO = z.infer<typeof RequestCreateStockOpnameSchema>;

// Edit of a planned opname (BR5). A change of only one of the two fields is checked by the service against the stored value.
export const RequestUpdateStockOpnameSchema = z
  .strictObject({
    scheduled_on: StockBusinessDateSchema.optional(),
    stock_period: StockOpnamePeriodSchema.optional(),
    pj_account_id: accountId.optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), "Minimal satu field harus diubah")
  .superRefine(validateStockOpnamePeriod);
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

export const StockOpnameCountRowSchema = z.discriminatedUnion("entity_type", [
  countRow("FG", FGStockNonnegativeQuantitySchema),
  countRow("RM", RMStockNonnegativeQuantitySchema),
]);
export type StockOpnameCountRowDTO = z.infer<typeof StockOpnameCountRowSchema>;

export const STOCK_OPNAME_COUNTS_MAX = 1000;
export const RequestSaveStockOpnameCountsSchema = z.strictObject({
  items: z
    .array(StockOpnameCountRowSchema)
    .min(1, "Minimal 1 item")
    .max(STOCK_OPNAME_COUNTS_MAX, `Maksimal ${STOCK_OPNAME_COUNTS_MAX} item per simpan`)
    .refine((rows) => new Set(rows.map((row) => row.item_id)).size === rows.length, "Item tidak boleh berulang"),
});
export type RequestSaveStockOpnameCountsDTO = z.infer<typeof RequestSaveStockOpnameCountsSchema>;

// Post and approve: one key per dialog open (S11).
export const RequestPostStockOpnameSchema = z.strictObject({ idempotency_key: StockOpnameIdempotencyKeySchema });
export type RequestPostStockOpnameDTO = z.infer<typeof RequestPostStockOpnameSchema>;
export const RequestApproveStockOpnameSchema = z.strictObject({ idempotency_key: StockOpnameIdempotencyKeySchema });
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
  take: zQueryNumber.pipe(z.number().int().min(1, "Jumlah per halaman minimal 1").max(100, "Jumlah per halaman maksimal 100")).default(25),
  sortBy: z.enum(STOCK_OPNAME_SORT_KEYS).default("updated_at"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
}));
export type QueryStockOpnameDTO = z.infer<typeof QueryStockOpnameSchema>;

export const QueryStockOpnamePjOptionSchema = z.object({
  warehouse: StockSlugSchema,
  search: searchText(100),
});
export type QueryStockOpnamePjOptionDTO = z.infer<typeof QueryStockOpnamePjOptionSchema>;

export const STOCK_OPNAME_ITEM_SORT_KEYS = ["code", "name", "difference_pct"] as const;

export const QueryStockOpnameItemSchema = withListWindow(z.object({
  search: searchText(100),
  uncounted_only: zQueryBool.default(false),
  outside_only: zQueryBool.default(false),
  page: zQueryNumber.pipe(z.number().int().min(1, "Halaman minimal 1")).default(1),
  take: zQueryNumber.pipe(z.number().int().min(1, "Jumlah per halaman minimal 1").max(100, "Jumlah per halaman maksimal 100")).default(100),
  sortBy: z.enum(STOCK_OPNAME_ITEM_SORT_KEYS).default("code"),
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
}));
export type QueryStockOpnameItemDTO = z.infer<typeof QueryStockOpnameItemSchema>;

export const ParamStockOpnameSchema = z.object({ slug: StockSlugSchema });
export type ParamStockOpnameDTO = z.infer<typeof ParamStockOpnameSchema>;

// ─── Response ───────────────────────────────────────────────────────────
const accountRef = z.object({ id: z.string(), name: z.string() });

// Header fields of the list row and the detail.
const stockOpnameFields = {
  slug: z.string(),
  document_number: z.string(),
  status: StockOpnameStatusEnumSchema,
  warehouse: z.object({ slug: z.string(), name: z.string(), type: z.array(z.enum(WAREHOUSE_TYPE)) }),
  scheduled_on: StockBusinessDateSchema,
  stock_period: StockOpnamePeriodSchema,
  count_month: StockOpnamePeriodSchema.nullable(),
  count_round: z.number().int().min(1),
  tolerance_pct: z.number().min(0).max(100),
  pj: accountRef,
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
export const ResponseStockOpnameListSchema = z.object({
  items: z.array(ResponseStockOpnameListItemSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  take: z.number().int().positive(),
  query: QueryStockOpnameSchema,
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

// system_qty, difference, difference_pct, and within_tolerance are null while the result is hidden (BR10).
export const ResponseStockOpnameItemSchema = z.object({
  id: z.uuid(),
  entity_type: MovementEntityTypeEnumSchema,
  code: z.string(),
  name: z.string(),
  counted_qty: RMStockBalanceQuantitySchema.nullable(),
  counted_at: zDate.nullable(),
  system_qty: RMStockBalanceQuantitySchema.nullable(),
  difference: z.number().finite().nullable(),
  difference_pct: z.number().finite().nullable(),
  within_tolerance: z.boolean().nullable(),
});
export type ResponseStockOpnameItemDTO = z.infer<typeof ResponseStockOpnameItemSchema>;

// Counts preview: writes nothing. valid rows carry entity_type so the save body is built from them.
export const ResponseStockOpnameCountsPreviewSchema = z.object({
  valid: z.array(
    z.object({
      item_id: z.uuid(),
      entity_type: MovementEntityTypeEnumSchema,
      code: z.string(),
      counted_qty: RMStockNonnegativeQuantitySchema,
    }),
  ),
  valid_count: z.number().int().min(0),
  rejected: z.array(z.object({ line: z.number().int().min(1), code: z.string(), reason: z.string() })),
});
export type ResponseStockOpnameCountsPreviewDTO = z.infer<typeof ResponseStockOpnameCountsPreviewSchema>;

export const ResponseStockOpnamePjOptionSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
});
export type ResponseStockOpnamePjOptionDTO = z.infer<typeof ResponseStockOpnamePjOptionSchema>;
