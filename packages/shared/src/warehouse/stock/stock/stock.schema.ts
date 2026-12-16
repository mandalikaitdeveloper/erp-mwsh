import { z } from "zod";
import { StockConditionEnumSchema } from "../../../enums.js";
import { LIST_TAKE_MAX, zDate, zListTake, zQueryNumber, withListWindow } from "../../../lib/boundary.js";
import { hasMaxDecimals } from "../../../lib/decimal.js";
import { zPaginated } from "../../../lib/paginated.js";
import { PeriodMonthSchema, currentPeriodMonth, periodMonthDiff } from "../../../lib/period-month.js";
import { ResponseTableReportSchema } from "../../../report/report.schema.js";

// Item stock contract (docs/modules/warehouse/item-stock/api.md). One schema file for the screens
// `/warehouse/stock/{fg,rm}`: Daftar, Ringkasan, Kartu Stok, the Warehouse lookup, adjust, and the reports.
// Live balance (docs/modules/warehouse/item-stock-live/api.md): no write or Daftar request takes a month or a date
// (BR4, BR19). The month range of Ringkasan and Kartu Stok is a read filter only.
// Each type has its own route, so the FG and RM adjust bodies differ only in the quantity rule (BR3).
// The tables have no link to the old stock (BR21): no response names fg_id, rm_id, or location_id.

// D05: the service maps each key to a column; no other sort value reaches SQL.
// `group` orders the ROWS like the Forecast FG list and is the default (S7c1 decision k): FG by item name, then the
// Forecast category rank and the size; RM by category name, then item name.
export const ITEM_STOCK_SORT_KEYS = ["group", "sku", "name", "total_qty"] as const;
export const ITEM_STOCK_SUMMARY_SORT_KEYS = ["group", "sku", "name"] as const;

// Ringkasan and Kartu Stok read a month range of at most 12 months (api.md → Request rules).
export const ITEM_STOCK_SUMMARY_MAX_MONTHS = 12;
export const ITEM_STOCK_REASON_MAX_LENGTH = 500;
// FG pieces are whole numbers and RM has two decimals (BR3). Both stay far under Decimal(18,2).
export const ITEM_STOCK_QTY_MAX = 1_000_000_000;

// Report columns. Daftar adds one `location_<slug>` column per Warehouse of the view. Ringkasan has fixed columns.
// S7c1 (BR55): Good Dipesan, Good Tersedia, and Good Kurang follow the Good column. Ringkasan keeps its own columns.
export const ITEM_STOCK_REPORT_COLUMN_KEYS = [
  "sku", "name", "good_qty", "good_reserved_qty", "good_available_qty", "good_shortage_qty", "hold_qty", "reject_qty", "reject_reserved_qty", "return_qty", "return_reserved_qty", "total_qty",
] as const;
export const ITEM_STOCK_SUMMARY_REPORT_COLUMN_KEYS = ["sku", "name", "opening", "in", "out", "closing", "available"] as const;

const LOCATION_COLUMN = /^location_[A-Za-z0-9._-]{1,255}$/;

const page = zQueryNumber.pipe(z.number().int("Halaman harus bilangan bulat").min(1, "Halaman minimal 1")).default(1);
// Kartu Stok keeps 1–100: it is a movement list outside the lists of ADR 0026 §2 and decision n.
const cardTake = zQueryNumber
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
// The Daftar reads the live balance, so the query has no month (README BR1). A query ignores an unknown key,
// so an old link with period_month still loads.
export const QueryItemStockSchema = withListWindow(z.object({
  search,
  location_slug: locationSlug.optional(),
  stock_condition: StockConditionEnumSchema.optional(),
  page,
  take: zListTake,
  sortBy: z.enum(ITEM_STOCK_SORT_KEYS).default("group"),
  sortOrder: sortOrder.default("asc"),
}));
export type QueryItemStockDTO = z.infer<typeof QueryItemStockSchema>;

// ─── Query: Ringkasan and Kartu Stok ──────────────────────────────────
// Both months default to the current Asia/Jakarta month. The range is 1 to 12 months, and no month is after the
// current month: the report has no future balance (api.md → Request rules).
// No month is before 2000-01: Postgres refuses a year such as 0000 with 22008 (security review F1).
// The check stays here, not in the shared PeriodMonthSchema that other modules use.
export const ITEM_STOCK_MIN_PERIOD_MONTH = "2000-01";
const itemStockMonth = PeriodMonthSchema.refine(
  (month) => month >= ITEM_STOCK_MIN_PERIOD_MONTH,
  `Bulan tidak boleh sebelum ${ITEM_STOCK_MIN_PERIOD_MONTH}`,
);
const periodMonthDefault = itemStockMonth.default(() => currentPeriodMonth());

// A missing month counts as the current month, so one month alone still meets the range rules.
export const checkMonthRange = (query: { period_month?: string | undefined; period_month_to?: string | undefined }, ctx: z.RefinementCtx): void => {
  const current = currentPeriodMonth();
  for (const key of ["period_month", "period_month_to"] as const) {
    const month = query[key];
    if (month !== undefined && periodMonthDiff(current, month) > 0) {
      ctx.addIssue({ code: "custom", path: [key], message: "Bulan tidak boleh melewati bulan ini" });
    }
  }
  const months = periodMonthDiff(query.period_month ?? current, query.period_month_to ?? current) + 1;
  if (months < 1) ctx.addIssue({ code: "custom", path: ["period_month_to"], message: "Bulan akhir tidak boleh sebelum bulan awal" });
  else if (months > ITEM_STOCK_SUMMARY_MAX_MONTHS) {
    ctx.addIssue({ code: "custom", path: ["period_month_to"], message: `Rentang bulan maksimal ${ITEM_STOCK_SUMMARY_MAX_MONTHS} bulan` });
  }
};

export const QueryItemStockSummarySchema = withListWindow(z.object({
  search,
  period_month: periodMonthDefault,
  period_month_to: periodMonthDefault,
  page,
  take: zListTake,
  sortBy: z.enum(ITEM_STOCK_SUMMARY_SORT_KEYS).default("group"),
  sortOrder: sortOrder.default("asc"),
}).superRefine(checkMonthRange));
export type QueryItemStockSummaryDTO = z.infer<typeof QueryItemStockSummarySchema>;

// Kartu Stok of one item (README BR16, BR17). Without location_slug the service picks the default Warehouse.
export const ParamItemStockCardSchema = z.object({
  itemId: z.guid("Item tidak valid"),
});
export type ParamItemStockCardDTO = z.infer<typeof ParamItemStockCardSchema>;

// The base is exported without the refines (L397). S7f builds the outlet card query from it.
export const QueryItemStockCardFieldsSchema = z.object({
  location_slug: locationSlug.optional(),
  stock_condition: StockConditionEnumSchema.default("GOOD"),
  period_month: periodMonthDefault,
  period_month_to: periodMonthDefault,
  page,
  take: cardTake,
});
export type QueryItemStockCardFieldsDTO = z.infer<typeof QueryItemStockCardFieldsSchema>;
export const QueryItemStockCardSchema = withListWindow(QueryItemStockCardFieldsSchema.superRefine(checkMonthRange));
export type QueryItemStockCardDTO = z.infer<typeof QueryItemStockCardSchema>;

// ─── Request: Adjust ──────────────────────────────────────────────────
// The body has no stock_condition: the server posts GOOD (BR2). The body has no period_month: the movement time is the
// posting time on the server (BR4). The strict object refuses both (AB8, AC4).
export const ITEM_STOCK_ADJUST_MODE = ["IN", "OUT"] as const;

const FgAdjustQtySchema = z.number("Qty harus berupa angka").finite()
  .int("Qty FG harus bilangan bulat").positive("Qty harus > 0").max(ITEM_STOCK_QTY_MAX, "Qty melebihi batas maksimum");
const RmAdjustQtySchema = z.number("Qty harus berupa angka").finite()
  .min(0.01, "Qty harus > 0").max(ITEM_STOCK_QTY_MAX, "Qty melebihi batas maksimum")
  .refine(hasMaxDecimals(2), "Maksimal 2 angka desimal");

const adjustBody = <Qty extends z.ZodType<number>>(qty: Qty) => z.strictObject({
  item_id: z.guid("Item tidak valid"),
  location_slug: locationSlug,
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

// S7c1 (BR51, BR55, item-stock data.md → Quantity terms): Dipesan, Tersedia, and Kurang of GOOD stock. A row adds the
// per-Warehouse values of the listed STANDARD Warehouses. The fields are optional in the lock (L212); a later task makes them required.
const ItemStockReservationFields = {
  good_reserved_qty: qty.optional(),
  good_available_qty: qty.optional(),
  good_shortage_qty: qty.optional(),
};

// S7e (ADR 0027): Return stock and the reserved and available values of REJECT and RETURN. Optional in the lock (L212).
const ItemStockReturnFields = {
  return_qty: qty.optional(),
  reject_reserved_qty: qty.optional(),
  reject_available_qty: qty.optional(),
  return_reserved_qty: qty.optional(),
  return_available_qty: qty.optional(),
};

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
    ...ItemStockReservationFields,
    ...ItemStockReturnFields,
  })),
  good_qty: qty,
  hold_qty: qty,
  reject_qty: qty,
  total_qty: qty,
  ...ItemStockReservationFields,
  ...ItemStockReturnFields,
});
export type ResponseItemStockItemDTO = z.infer<typeof ResponseItemStockItemSchema>;

// `locations` are the Warehouses that have stock on the page, in name order.
export const ResponseItemStockSchema = zPaginated(ResponseItemStockItemSchema).extend({
  locations: z.array(locationRef),
  take: z.number().int().min(1).max(LIST_TAKE_MAX),
});
export type ResponseItemStockDTO = z.infer<typeof ResponseItemStockSchema>;

export const ResponseItemStockSummaryItemSchema = z.object({
  item_id: z.string(),
  sku: z.string(),
  name: z.string(),
  // Saldo Awal + Masuk − Keluar = Saldo Akhir (README BR7). Tersedia is GOOD at live STANDARD Warehouses.
  // S7c1: Tersedia is the current Tersedia when the range ends in the current month, and null when it ends earlier
  // (the reservation history is not stored, ADR 0025). The field stays required: a service that sends a number still fits.
  opening_qty: qty,
  in_qty: qty,
  out_qty: qty,
  closing_qty: qty,
  available_qty: qty.nullable(),
});
export type ResponseItemStockSummaryItemDTO = z.infer<typeof ResponseItemStockSummaryItemSchema>;

export const ResponseItemStockSummarySchema = zPaginated(ResponseItemStockSummaryItemSchema).extend({
  period_month: PeriodMonthSchema,
  period_month_to: PeriodMonthSchema,
  take: z.number().int().min(1).max(LIST_TAKE_MAX),
});
export type ResponseItemStockSummaryDTO = z.infer<typeof ResponseItemStockSummarySchema>;

// ─── Response: Kartu Stok (README BR16) ───────────────────────────────
// `location` is null only when the item has no balance row at any live Warehouse; `items` is then empty and
// `summary` holds zeros. `summary.opening_qty` is Saldo awal, shown on every page. `balance_qty` is the running
// balance (qty_after). `actor` is the email of the account that posted.
export const ResponseItemStockCardMovementSchema = z.object({
  id: z.number().int(),
  created_at: zDate,
  movement_type: z.enum(ITEM_STOCK_ADJUST_MODE),
  reason: z.string(),
  actor: z.string(),
  in_qty: qty,
  out_qty: qty,
  balance_qty: qty,
});
export type ResponseItemStockCardMovementDTO = z.infer<typeof ResponseItemStockCardMovementSchema>;

export const ResponseItemStockCardSchema = zPaginated(ResponseItemStockCardMovementSchema).extend({
  item: z.object({ id: z.string(), sku: z.string(), name: z.string() }),
  locations: z.array(locationRef),
  location: locationRef.nullable(),
  stock_condition: StockConditionEnumSchema,
  period_month: PeriodMonthSchema,
  period_month_to: PeriodMonthSchema,
  summary: z.object({ opening_qty: qty, in_qty: qty, out_qty: qty, closing_qty: qty }),
  take: z.number().int().min(1).max(100),
});
export type ResponseItemStockCardDTO = z.infer<typeof ResponseItemStockCardSchema>;

// S4-2c (plan N3, po-qc-items api.md → Disposal Warehouse picker): purpose=disposal adds the live QC Warehouse; only the
// disposal form sends it. Without it the list stays STANDARD only (BR50).
export const ITEM_STOCK_LOCATION_PURPOSES = ["disposal"] as const;
export const QueryItemStockLocationsSchema = z.object({
  purpose: z.enum(ITEM_STOCK_LOCATION_PURPOSES).optional(),
});
export type QueryItemStockLocationsDTO = z.infer<typeof QueryItemStockLocationsSchema>;

// Live STANDARD Warehouses for the filter, the panels, and the import page (and the QC Warehouse for purpose=disposal).
export const ResponseItemStockLocationsSchema = z.object({ locations: z.array(locationRef) });
export type ResponseItemStockLocationsDTO = z.infer<typeof ResponseItemStockLocationsSchema>;

export const ResponseAdjustItemStockSchema = z.object({
  movement: z.object({
    id: z.number().int(),
    item_id: z.string(),
    location_slug: z.string(),
    created_at: zDate,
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
  location_slug: locationSlug.optional(),
  stock_condition: StockConditionEnumSchema.optional(),
  sortBy: z.enum(ITEM_STOCK_SORT_KEYS).optional(),
  sortOrder: sortOrder.optional(),
});

// The months stay optional here: the service defaults them to the current Asia/Jakarta month.
const summaryReportQuery = z.strictObject({
  search,
  period_month: itemStockMonth.optional(),
  period_month_to: itemStockMonth.optional(),
  sortBy: z.enum(ITEM_STOCK_SUMMARY_SORT_KEYS).optional(),
  sortOrder: sortOrder.optional(),
}).superRefine(checkMonthRange);

const dailyColumn = z.union([
  z.enum(ITEM_STOCK_REPORT_COLUMN_KEYS),
  z.string().regex(LOCATION_COLUMN, "Kolom laporan tidak dikenal"),
]);
const summaryColumn = z.enum(ITEM_STOCK_SUMMARY_REPORT_COLUMN_KEYS);

export const RequestItemStockReportSchema = z.strictObject({ query: reportQuery.optional(), columns: reportColumns(dailyColumn) });
export type RequestItemStockReportDTO = z.input<typeof RequestItemStockReportSchema>;
export const RequestItemStockSummaryReportSchema = z.strictObject({ query: summaryReportQuery.optional(), columns: reportColumns(summaryColumn) });
export type RequestItemStockSummaryReportDTO = z.input<typeof RequestItemStockSummaryReportSchema>;

// The print window and the CSV share one table report shape for both tabs.
export const ResponseItemStockReportSchema = ResponseTableReportSchema;
export type ResponseItemStockReportDTO = z.infer<typeof ResponseItemStockReportSchema>;
