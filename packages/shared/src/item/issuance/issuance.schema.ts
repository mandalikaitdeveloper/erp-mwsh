import { z } from "zod";
import { withListWindow, zDate, zQueryNumber } from "../../lib/boundary.js";
import { RMIssuanceQtySchema } from "../../inventory/issuance/rm/quantity.schema.js";

// Item issuance wire contract (docs/modules/item/issuance/api.md). One shape for FG and RM; only the
// quantity rule differs by type (BR5). The item is `item_id` (UUID), never a slug, code, or barcode.

export const ITEM_ISSUANCE_YEAR_MIN = 2020;
export const ITEM_ISSUANCE_YEAR_MAX = 2099;
// Column limits: FG as the current `fg_issuances.qty` Int; RM keeps Decimal(18,2) from overflowing.
export const ITEM_ISSUANCE_FG_QTY_MAX = 2_147_483_647;
export const ITEM_ISSUANCE_RM_QTY_MAX = 1_000_000_000_000_000;
export const ITEM_ISSUANCE_SORT_KEYS = ["sku", "name", "total_qty", "updated_at"] as const;
export const ITEM_ISSUANCE_REKAP_SORT_KEYS = ["sku", "name", "total_qty"] as const;
export const ITEM_ISSUANCE_LOCK_ACTION = ["lock", "unlock"] as const;

export const ItemIssuanceFgQtySchema = z.number().finite()
  .int("Qty harus bilangan bulat").min(0, "Qty tidak boleh negatif").max(ITEM_ISSUANCE_FG_QTY_MAX, "Qty melebihi batas maksimum");
export const ItemIssuanceRmQtySchema = RMIssuanceQtySchema.max(ITEM_ISSUANCE_RM_QTY_MAX, "Qty melebihi batas maksimum");

export type ItemIssuanceFgQtyDTO = z.infer<typeof ItemIssuanceFgQtySchema>;
export type ItemIssuanceRmQtyDTO = z.infer<typeof ItemIssuanceRmQtySchema>;

const itemId = z.guid("Item tidak valid");
const year = z.number().int("Tahun harus bilangan bulat").min(ITEM_ISSUANCE_YEAR_MIN, "Tahun minimal 2020").max(ITEM_ISSUANCE_YEAR_MAX, "Tahun maksimal 2099");
const month = z.number().int("Bulan harus bilangan bulat").min(1, "Bulan minimal 1").max(12, "Bulan maksimal 12");
const channelCode = z.string().trim().min(1, "Kode channel wajib diisi").max(40, "Maksimal 40 karakter");
const search = z.string().trim().max(100, "Pencarian maksimal 100 karakter");
const queryYear = zQueryNumber.pipe(z.number().int().min(ITEM_ISSUANCE_YEAR_MIN).max(ITEM_ISSUANCE_YEAR_MAX));
const queryMonth = zQueryNumber.pipe(z.number().int().min(1).max(12));
const queryPage = zQueryNumber.pipe(z.number().int().positive());
const sortOrder = z.enum(["asc", "desc"]);

// ---- Save (PUT) ----------------------------------------------------------------------------

const saveBody = <Qty extends z.ZodType<number>>(qty: Qty) => z.object({
  item_id: itemId,
  year,
  month,
  channels: z.array(z.object({ channel_code: channelCode, qty }).strict())
    .min(1, "Minimal 1 channel pengeluaran").max(100, "Maksimal 100 channel"),
}).strict();

// A duplicate channel_code passes here; the service answers 400 DUPLICATE_CHANNEL_IN_BULK.
export const RequestSaveItemIssuanceFgSchema = saveBody(ItemIssuanceFgQtySchema);
export type RequestSaveItemIssuanceFgDTO = z.input<typeof RequestSaveItemIssuanceFgSchema>;
export const RequestSaveItemIssuanceRmSchema = saveBody(ItemIssuanceRmQtySchema);
export type RequestSaveItemIssuanceRmDTO = z.input<typeof RequestSaveItemIssuanceRmSchema>;

// ---- Entry (Catat page) and save response --------------------------------------------------

const entryResponse = <Qty extends z.ZodType<number>>(qty: Qty) => z.object({
  item_id: itemId,
  sku: z.string(),
  name: z.string(),
  year,
  month,
  channels: z.array(z.object({
    channel_code: z.string(),
    channel_name: z.string(),
    is_active: z.boolean(),
    qty: qty.nullable(),
    locked_at: zDate.nullable(),
  })),
});

export const ResponseItemIssuanceEntryFgSchema = entryResponse(ItemIssuanceFgQtySchema);
export type ResponseItemIssuanceEntryFgDTO = z.infer<typeof ResponseItemIssuanceEntryFgSchema>;
export const ResponseItemIssuanceEntryRmSchema = entryResponse(ItemIssuanceRmQtySchema);
export type ResponseItemIssuanceEntryRmDTO = z.infer<typeof ResponseItemIssuanceEntryRmSchema>;

const updatedCount = z.number().int().min(0);
export const ResponseSaveItemIssuanceFgSchema = ResponseItemIssuanceEntryFgSchema.extend({ updated: updatedCount });
export type ResponseSaveItemIssuanceFgDTO = z.infer<typeof ResponseSaveItemIssuanceFgSchema>;
export const ResponseSaveItemIssuanceRmSchema = ResponseItemIssuanceEntryRmSchema.extend({ updated: updatedCount });
export type ResponseSaveItemIssuanceRmDTO = z.infer<typeof ResponseSaveItemIssuanceRmSchema>;

export const QueryItemIssuanceEntrySchema = z.object({ item_id: itemId, year: queryYear, month: queryMonth }).strict();
export type QueryItemIssuanceEntryDTO = z.infer<typeof QueryItemIssuanceEntrySchema>;

// ---- Eligible item lookup ------------------------------------------------------------------

export const QueryItemIssuanceItemsSchema = z.object({
  search: search.optional(),
  take: zQueryNumber.pipe(z.number().int().min(1).max(50)).default(25),
}).strict();
export type QueryItemIssuanceItemsDTO = z.infer<typeof QueryItemIssuanceItemsSchema>;

export const ResponseItemIssuanceLookupSchema = z.object({
  item_id: itemId, sku: z.string(), name: z.string(), unit: z.string(),
});
export type ResponseItemIssuanceLookupDTO = z.infer<typeof ResponseItemIssuanceLookupSchema>;

// ---- List: tab "Per Periode" ---------------------------------------------------------------

export const QueryItemIssuanceSchema = withListWindow(z.object({
  start_year: queryYear.optional(),
  start_month: queryMonth.optional(),
  end_year: queryYear.optional(),
  end_month: queryMonth.optional(),
  channel_code: channelCode.optional(),
  search: search.optional(),
  page: queryPage.default(1),
  take: zQueryNumber.pipe(z.number().int().min(1).max(100)).default(25),
  sortBy: z.enum(ITEM_ISSUANCE_SORT_KEYS).default("total_qty"),
  sortOrder: sortOrder.default("desc"),
}).strict().superRefine((query, ctx) => {
  const { start_year, start_month, end_year, end_month } = query;
  if (start_year === undefined || start_month === undefined || end_year === undefined || end_month === undefined) return;
  if (start_year * 12 + start_month > end_year * 12 + end_month) {
    ctx.addIssue({ code: "custom", path: ["end_year"], message: "Periode akhir tidak boleh sebelum periode awal" });
  }
}));
export type QueryItemIssuanceDTO = z.infer<typeof QueryItemIssuanceSchema>;

const listQty = z.number().finite().min(0);

export const ResponseItemIssuanceItemSchema = z.object({
  item_id: itemId,
  sku: z.string(),
  name: z.string(),
  unit: z.string(),
  size: z.number().nullable(),
  period_qtys: z.array(z.object({ year: z.number().int(), month: z.number().int(), qty: listQty })),
  channels: z.array(z.object({ code: z.string(), name: z.string() })),
  total_qty: listQty,
  locked_at: zDate.nullable(),
  locked_by: z.string().nullable(),
  updated_at: zDate,
}).strict();
export type ResponseItemIssuanceItemDTO = z.infer<typeof ResponseItemIssuanceItemSchema>;

const pageInfo = { total: z.number().int().min(0), page: z.number().int().min(1), take: z.number().int().min(1) };

export const ResponseItemIssuanceSchema = z.object({
  items: z.array(ResponseItemIssuanceItemSchema),
  ...pageInfo,
}).strict();
export type ResponseItemIssuanceDTO = z.infer<typeof ResponseItemIssuanceSchema>;

// ---- Rekap: tab "Rekap Bulanan" ------------------------------------------------------------

export const QueryItemIssuanceRekapSchema = withListWindow(z.object({
  year: queryYear,
  month: queryMonth,
  search: search.optional(),
  page: queryPage.default(1),
  take: zQueryNumber.pipe(z.number().int().min(1).max(100)).default(25),
  sortBy: z.enum(ITEM_ISSUANCE_REKAP_SORT_KEYS).default("total_qty"),
  sortOrder: sortOrder.default("desc"),
}).strict());
export type QueryItemIssuanceRekapDTO = z.infer<typeof QueryItemIssuanceRekapSchema>;

export const ResponseItemIssuanceRekapItemSchema = z.object({
  item_id: itemId,
  sku: z.string(),
  name: z.string(),
  unit: z.string(),
  channels: z.array(z.object({ channel_code: z.string(), channel_name: z.string(), qty: listQty })),
  total_qty: listQty,
  locked_at: zDate.nullable(),
  locked_by: z.string().nullable(),
}).strict();
export type ResponseItemIssuanceRekapItemDTO = z.infer<typeof ResponseItemIssuanceRekapItemSchema>;

export const ResponseItemIssuanceRekapSchema = z.object({
  items: z.array(ResponseItemIssuanceRekapItemSchema),
  ...pageInfo,
  year,
  month,
}).strict();
export type ResponseItemIssuanceRekapDTO = z.infer<typeof ResponseItemIssuanceRekapSchema>;

// ---- Lock ----------------------------------------------------------------------------------

export const RequestItemIssuanceLockSchema = z.object({
  item_id: itemId,
  year,
  month,
  channel_code: channelCode.optional(),
  action: z.enum(ITEM_ISSUANCE_LOCK_ACTION),
}).strict();
export type RequestItemIssuanceLockDTO = z.input<typeof RequestItemIssuanceLockSchema>;

export const ResponseItemIssuanceLockSchema = z.object({ affected: z.number().int().min(0) }).strict();
export type ResponseItemIssuanceLockDTO = z.infer<typeof ResponseItemIssuanceLockSchema>;
