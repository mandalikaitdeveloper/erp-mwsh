import { z } from "zod";
import { StockConditionEnumSchema } from "../../../enums.js";
import { zQueryNumber, withListWindow } from "../../../lib/boundary.js";
import { hasMaxDecimals } from "../../../lib/decimal.js";
import { zPaginated } from "../../../lib/paginated.js";
import { PeriodMonthSchema, periodMonthDiff } from "../../../lib/period-month.js";
import { ResponseTableReportSchema } from "../../../report/report.schema.js";

// Item stock contract (docs/modules/warehouse/item-stock/api.md). One schema file for the screens
// `/warehouse/item-stock/{fg,rm}`: Daftar, Ringkasan, the Warehouse lookup, adjust, and the reports.
// Each type has its own route, so the FG and RM adjust bodies differ only in the quantity rule (BR3).
// The tables have no link to the old stock (BR21): no response names fg_id, rm_id, or location_id.

// D05: the service maps each key to a column; no other sort value reaches SQL.
export const ITEM_STOCK_SORT_KEYS = ["sku", "name", "total_qty"] as const;
export const ITEM_STOCK_SUMMARY_SORT_KEYS = ["sku", "name"] as const;

// Ringkasan shows one column per month; the range is at most 12 months (api.md → Request rules).
export const ITEM_STOCK_SUMMARY_MAX_MONTHS = 12;
// BR14: an adjust posts in the current month or one of the 6 months before it. The service checks the window.
export const ITEM_STOCK_ADJUST_MAX_MONTHS_BACK = 6;
export const ITEM_STOCK_REASON_MAX_LENGTH = 500;
// FG pieces are whole numbers and RM has two decimals (BR3). Both stay far under Decimal(18,2).
export const ITEM_STOCK_QTY_MAX = 1_000_000_000;

// Report columns. Daftar adds one `location_<slug>` column per Warehouse of the view; Ringkasan adds
// `period_<YYYY-MM>_<field>` columns for the months of the range.
export const ITEM_STOCK_REPORT_COLUMN_KEYS = ["sku", "name", "good_qty", "hold_qty", "reject_qty", "total_qty"] as const;
export const ITEM_STOCK_SUMMARY_REPORT_COLUMN_KEYS = ["sku", "name"] as const;
export const ITEM_STOCK_SUMMARY_REPORT_FIELDS = ["total", "available", "good", "hold", "reject"] as const;

const LOCATION_COLUMN = /^location_[A-Za-z0-9._-]{1,255}$/;
const PERIOD_COLUMN = new RegExp(`^period_\\d{4}-(0[1-9]|1[0-2])_(${ITEM_STOCK_SUMMARY_REPORT_FIELDS.join("|")})$`);

const page = zQueryNumber.pipe(z.number().int("Halaman harus bilangan bulat").min(1, "Halaman minimal 1")).default(1);
const take = zQueryNumber
  .pipe(z.number().int("Jumlah per halaman harus bilangan bulat").min(1, "Jumlah per halaman minimal 1").max(100, "Jumlah per halaman maksimal 100"))
  .default(25);
const search = z
  .string()
  .trim()
  .max(100, "Pencarian maksimal 100 karakter")
  .transform((value) => value || undefined)
  .optional();
const locationSlug = z.string().trim().min(1, "Slug gudang tidak valid").max(255);
const sortOrder = z.enum(["asc", "desc"]);

// ─── Query: Daftar ────────────────────────────────────────────────────
// A filter on location_slug or stock_condition keeps only items with a balance above 0 that matches (AC63).
// period_month stays optional here: the service defaults it to the current Asia/Jakarta month.
export const QueryItemStockSchema = withListWindow(z.object({
  search,
  period_month: PeriodMonthSchema.optional(),
  location_slug: locationSlug.optional(),
  stock_condition: StockConditionEnumSchema.optional(),
  page,
  take,
  sortBy: z.enum(ITEM_STOCK_SORT_KEYS).default("sku"),
  sortOrder: sortOrder.default("asc"),
}));
export type QueryItemStockDTO = z.infer<typeof QueryItemStockSchema>;

// ─── Query: Ringkasan ─────────────────────────────────────────────────
const checkSummaryRange = (query: { period_month?: string | undefined; period_month_to?: string | undefined }, ctx: z.RefinementCtx): void => {
  if (query.period_month === undefined || query.period_month_to === undefined) return;
  const months = periodMonthDiff(query.period_month, query.period_month_to) + 1;
  if (months < 1) ctx.addIssue({ code: "custom", path: ["period_month_to"], message: "Bulan akhir tidak boleh sebelum bulan awal" });
  else if (months > ITEM_STOCK_SUMMARY_MAX_MONTHS) {
    ctx.addIssue({ code: "custom", path: ["period_month_to"], message: `Rentang bulan maksimal ${ITEM_STOCK_SUMMARY_MAX_MONTHS} bulan` });
  }
};

export const QueryItemStockSummarySchema = withListWindow(z.object({
  search,
  period_month: PeriodMonthSchema.optional(),
  period_month_to: PeriodMonthSchema.optional(),
  page,
  take,
  sortBy: z.enum(ITEM_STOCK_SUMMARY_SORT_KEYS).default("sku"),
  sortOrder: sortOrder.default("asc"),
}).superRefine(checkSummaryRange));
export type QueryItemStockSummaryDTO = z.infer<typeof QueryItemStockSummarySchema>;

// ─── Request: Adjust ──────────────────────────────────────────────────
// The body has no stock_condition: the server posts GOOD (BR2). The strict object refuses it (AB8).
export const ITEM_STOCK_ADJUST_MODE = ["IN", "OUT"] as const;

const FgAdjustQtySchema = z.number("Qty harus berupa angka").finite()
  .int("Qty FG harus bilangan bulat").positive("Qty harus > 0").max(ITEM_STOCK_QTY_MAX, "Qty melebihi batas maksimum");
const RmAdjustQtySchema = z.number("Qty harus berupa angka").finite()
  .min(0.01, "Qty harus > 0").max(ITEM_STOCK_QTY_MAX, "Qty melebihi batas maksimum")
  .refine(hasMaxDecimals(2), "Maksimal 2 angka desimal");

const adjustBody = <Qty extends z.ZodType<number>>(qty: Qty) => z.strictObject({
  item_id: z.guid("Item tidak valid"),
  location_slug: locationSlug,
  period_month: PeriodMonthSchema,
  mode: z.enum(ITEM_STOCK_ADJUST_MODE, { message: "Mode harus IN atau OUT" }),
  qty,
  reason: z.string().trim().min(1, "Alasan wajib diisi").max(ITEM_STOCK_REASON_MAX_LENGTH, `Alasan maksimal ${ITEM_STOCK_REASON_MAX_LENGTH} karakter`),
  idempotency_key: z.uuid("Idempotency key harus UUID"),
});

export const RequestAdjustItemStockFgSchema = adjustBody(FgAdjustQtySchema);
export type RequestAdjustItemStockFgDTO = z.input<typeof RequestAdjustItemStockFgSchema>;
export const RequestAdjustItemStockRmSchema = adjustBody(RmAdjustQtySchema);
export type RequestAdjustItemStockRmDTO = z.input<typeof RequestAdjustItemStockRmSchema>;

// ─── Responses ────────────────────────────────────────────────────────
// FG quantities are whole numbers and RM quantities have two decimals, so rows use `number`. FG has no
// HOLD condition: its hold_qty is 0.
const qty = z.number().finite().min(0);

const locationRef = z.object({ slug: z.string(), name: z.string() });

export const ResponseItemStockItemSchema = z.object({
  item_id: z.string(),
  sku: z.string(),
  name: z.string(),
  balances: z.array(z.object({
    location_slug: z.string(),
    good_qty: qty,
    hold_qty: qty,
    reject_qty: qty,
    total_qty: qty,
  })),
  good_qty: qty,
  hold_qty: qty,
  reject_qty: qty,
  total_qty: qty,
  // Set only when the selected month has no row for the item and an earlier month has a balance above 0
  // ("Belum SO bulan ini", BR8). Null otherwise.
  last_balance: z.object({ period_month: PeriodMonthSchema, total_qty: qty }).nullable(),
});
export type ResponseItemStockItemDTO = z.infer<typeof ResponseItemStockItemSchema>;

// `locations` are the Warehouses that have stock on the page, in name order.
export const ResponseItemStockSchema = zPaginated(ResponseItemStockItemSchema).extend({
  locations: z.array(locationRef),
  period_month: PeriodMonthSchema,
  take: z.number().int().min(1).max(100),
});
export type ResponseItemStockDTO = z.infer<typeof ResponseItemStockSchema>;

export const ResponseItemStockSummaryItemSchema = z.object({
  item_id: z.string(),
  sku: z.string(),
  name: z.string(),
  months: z.array(z.object({
    period_month: PeriodMonthSchema,
    total_qty: qty,
    available_qty: qty,
    good_qty: qty,
    hold_qty: qty,
    reject_qty: qty,
  })),
});
export type ResponseItemStockSummaryItemDTO = z.infer<typeof ResponseItemStockSummaryItemSchema>;

export const ResponseItemStockSummarySchema = zPaginated(ResponseItemStockSummaryItemSchema).extend({
  period_month: PeriodMonthSchema,
  period_month_to: PeriodMonthSchema,
  take: z.number().int().min(1).max(100),
});
export type ResponseItemStockSummaryDTO = z.infer<typeof ResponseItemStockSummarySchema>;

// Live STANDARD Warehouses for the filter, the panels, and the import page.
export const ResponseItemStockLocationsSchema = z.object({ locations: z.array(locationRef) });
export type ResponseItemStockLocationsDTO = z.infer<typeof ResponseItemStockLocationsSchema>;

export const ResponseAdjustItemStockSchema = z.object({
  movement: z.object({
    id: z.number().int(),
    item_id: z.string(),
    location_slug: z.string(),
    period_month: PeriodMonthSchema,
    movement_type: z.enum(ITEM_STOCK_ADJUST_MODE),
    qty: z.number().finite().positive(),
    qty_before: qty,
    qty_after: qty,
  }),
  replayed: z.boolean(),
});
export type ResponseAdjustItemStockDTO = z.infer<typeof ResponseAdjustItemStockSchema>;

// ─── Reports (BR36, AB13) ─────────────────────────────────────────────
// A report always covers every row of the view: no `scope`, no `selected_ids`. A strict body refuses
// unknown fields. The query holds the filters and the sort only: no page, take, or visibleColumns.
const reportColumns = <Column extends z.ZodType<string>>(column: Column) => z.array(column).min(1)
  .refine((values) => new Set(values).size === values.length, "Kolom harus unik")
  .optional();

const reportQuery = z.strictObject({
  search,
  period_month: PeriodMonthSchema.optional(),
  location_slug: locationSlug.optional(),
  stock_condition: StockConditionEnumSchema.optional(),
  sortBy: z.enum(ITEM_STOCK_SORT_KEYS).optional(),
  sortOrder: sortOrder.optional(),
});

const summaryReportQuery = z.strictObject({
  search,
  period_month: PeriodMonthSchema.optional(),
  period_month_to: PeriodMonthSchema.optional(),
  sortBy: z.enum(ITEM_STOCK_SUMMARY_SORT_KEYS).optional(),
  sortOrder: sortOrder.optional(),
}).superRefine(checkSummaryRange);

const dailyColumn = z.union([
  z.enum(ITEM_STOCK_REPORT_COLUMN_KEYS),
  z.string().regex(LOCATION_COLUMN, "Kolom laporan tidak dikenal"),
]);
const summaryColumn = z.union([
  z.enum(ITEM_STOCK_SUMMARY_REPORT_COLUMN_KEYS),
  z.string().regex(PERIOD_COLUMN, "Kolom laporan tidak dikenal"),
]);

export const RequestItemStockReportSchema = z.strictObject({ query: reportQuery.optional(), columns: reportColumns(dailyColumn) });
export type RequestItemStockReportDTO = z.input<typeof RequestItemStockReportSchema>;
export const RequestItemStockSummaryReportSchema = z.strictObject({ query: summaryReportQuery.optional(), columns: reportColumns(summaryColumn) });
export type RequestItemStockSummaryReportDTO = z.input<typeof RequestItemStockSummaryReportSchema>;

// The print window and the CSV share one table report shape for both tabs.
export const ResponseItemStockReportSchema = ResponseTableReportSchema;
export type ResponseItemStockReportDTO = z.infer<typeof ResponseItemStockReportSchema>;
