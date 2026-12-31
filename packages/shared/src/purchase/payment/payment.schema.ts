import { z } from "zod";
import {
  PurchaseOrderCategoryEnumSchema,
  PurchaseOrderPaymentRecordStatusEnumSchema,
  SupplierCurrencyEnumSchema,
} from "../../enums.js";
import { zDate, zQueryNumber, withListWindow } from "../../lib/boundary.js";
import { zPaginated } from "../../lib/paginated.js";
import { PurchasePaymentTermStatusEnumSchema } from "./payment-term-status.js";

/** Purchase Payment reads (docs/modules/purchase/payment/api.md). All five reads are GET with a strict query. */

export const PURCHASE_PAYMENT_PAGE_TAKE_DEFAULT = 50;
export const PURCHASE_PAYMENT_PAGE_TAKE_MAX = 100;
export const PURCHASE_PAYMENT_SUPPLIER_TAKE_DEFAULT = 20;
export const PURCHASE_PAYMENT_SUPPLIER_TAKE_MAX = 50;

const SET_VALUES = ["open", "all"] as const;
const INVOICE_VALUES = ["all", "missing", "present"] as const;

const isCalendarDay = (value: string): boolean => {
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

/** A calendar day `YYYY-MM-DD` (Asia/Jakarta business day, never a timestamp). */
export const zPaymentDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal harus berformat YYYY-MM-DD").refine(isCalendarDay, "Tanggal tidak valid");

/** A month `YYYY-MM`. The forecast rule "not before the current month" needs today's date: the service checks it (D3). */
export const zPaymentMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Bulan harus berformat YYYY-MM");

/** A month filter (BR25, BR28), in the year range of `po_year` (2000-2100). */
export const zPaymentMonthFilter = zPaymentMonth.refine((value) => value >= "2000-01" && value <= "2100-12", "Tahun harus antara 2000 dan 2100");

const zTake = (defaultTake: number, maxTake: number) => zQueryNumber
  .pipe(z.number().int("Jumlah per halaman harus bilangan bulat").min(1, "Jumlah per halaman minimal 1").max(maxTake, `Jumlah per halaman maksimal ${maxTake}`))
  .default(defaultTake);

const zPage = zQueryNumber.pipe(z.number().int().min(1, "Halaman minimal 1")).default(1);

const zSearch = z.string().trim().max(100, "Pencarian maksimal 100 karakter");

const sharedFilterShape = {
  search: zSearch.optional(),
  category: PurchaseOrderCategoryEnumSchema.optional(),
  currency: SupplierCurrencyEnumSchema.optional(),
};

const poFilterShape = {
  ...sharedFilterShape,
  supplier_slug: z.string().trim().min(1).max(255).optional(),
  set: z.enum(SET_VALUES).default("open"),
};

export const QueryPurchasePaymentSummarySchema = z.object({
  ...poFilterShape,
  /** Only the terms with a due date in this month (BR25, BR26). */
  due_month: zPaymentMonthFilter.optional(),
}).strict();
export type QueryPurchasePaymentSummaryDTO = z.input<typeof QueryPurchasePaymentSummarySchema>;

export const QueryPurchasePaymentTermFieldsSchema = z.object({
  ...poFilterShape,
  status: PurchasePaymentTermStatusEnumSchema.optional(),
  invoice: z.enum(INVOICE_VALUES).optional(),
  due_from: zPaymentDay.optional(),
  due_to: zPaymentDay.optional(),
  due_month: zPaymentMonthFilter.optional(),
  page: zPage,
  take: zTake(PURCHASE_PAYMENT_PAGE_TAKE_DEFAULT, PURCHASE_PAYMENT_PAGE_TAKE_MAX),
}).strict();
export type QueryPurchasePaymentTermFieldsDTO = z.input<typeof QueryPurchasePaymentTermFieldsSchema>;
export const QueryPurchasePaymentTermSchema = withListWindow(QueryPurchasePaymentTermFieldsSchema, {
  defaultTake: PURCHASE_PAYMENT_PAGE_TAKE_DEFAULT,
}).refine((query) => !query.due_from || !query.due_to || query.due_from <= query.due_to, {
  path: ["due_from"],
  message: "Tanggal mulai tidak boleh setelah tanggal akhir",
});
export type QueryPurchasePaymentTermDTO = z.input<typeof QueryPurchasePaymentTermSchema>;

export const QueryPurchasePaymentPaymentFieldsSchema = z.object({
  ...poFilterShape,
  /** Only the payments with `paid_on` in this month (BR28). */
  paid_month: zPaymentMonthFilter.optional(),
  page: zPage,
  take: zTake(PURCHASE_PAYMENT_PAGE_TAKE_DEFAULT, PURCHASE_PAYMENT_PAGE_TAKE_MAX),
}).strict();
export type QueryPurchasePaymentPaymentFieldsDTO = z.input<typeof QueryPurchasePaymentPaymentFieldsSchema>;
export const QueryPurchasePaymentPaymentSchema = withListWindow(QueryPurchasePaymentPaymentFieldsSchema, {
  defaultTake: PURCHASE_PAYMENT_PAGE_TAKE_DEFAULT,
});
export type QueryPurchasePaymentPaymentDTO = z.input<typeof QueryPurchasePaymentPaymentSchema>;

export const QueryPurchasePaymentForecastSchema = z.object({
  ...sharedFilterShape,
  supplier_slug: z.string().trim().min(1).max(255).optional(),
  month: zPaymentMonth.optional(),
}).strict();
export type QueryPurchasePaymentForecastDTO = z.input<typeof QueryPurchasePaymentForecastSchema>;

export const QueryPurchasePaymentSupplierSchema = z.object({
  ...sharedFilterShape,
  take: zTake(PURCHASE_PAYMENT_SUPPLIER_TAKE_DEFAULT, PURCHASE_PAYMENT_SUPPLIER_TAKE_MAX),
}).strict();
export type QueryPurchasePaymentSupplierDTO = z.input<typeof QueryPurchasePaymentSupplierSchema>;

/** Money per currency; currencies are never added (BR6). `amount_idr` adds the stored IDR values. */
const money = z.number().finite();
export const PurchasePaymentCurrencyLineSchema = z.object({
  currency: SupplierCurrencyEnumSchema,
  amount: money,
});
export type PurchasePaymentCurrencyLineDTO = z.infer<typeof PurchasePaymentCurrencyLineSchema>;

export const PurchasePaymentAmountSchema = z.object({
  lines: z.array(PurchasePaymentCurrencyLineSchema),
  amount_idr: money,
});
export type PurchasePaymentAmountDTO = z.infer<typeof PurchasePaymentAmountSchema>;

export const PurchasePaymentTermAmountSchema = PurchasePaymentAmountSchema.extend({
  term_count: z.number().int().min(0),
});
export type PurchasePaymentTermAmountDTO = z.infer<typeof PurchasePaymentTermAmountSchema>;

export const ResponsePurchasePaymentSummarySchema = z.object({
  total_value: PurchasePaymentAmountSchema,
  total_paid: PurchasePaymentAmountSchema,
  outstanding: PurchasePaymentAmountSchema,
  due_today: PurchasePaymentTermAmountSchema,
  upcoming: PurchasePaymentTermAmountSchema,
  overdue: PurchasePaymentTermAmountSchema,
  as_of: zPaymentDay,
});
export type ResponsePurchasePaymentSummaryDTO = z.infer<typeof ResponsePurchasePaymentSummarySchema>;

const PoRefSchema = z.object({ slug: z.string(), po_number: z.string().nullable() });
const SupplierRefSchema = z.object({ slug: z.string(), name: z.string() });

export const PurchasePaymentInvoiceSchema = z.object({
  slug: z.string(),
  invoice_number: z.string().nullable(),
  invoice_date: zPaymentDay.nullable(),
  title: z.string(),
});
export type PurchasePaymentInvoiceDTO = z.infer<typeof PurchasePaymentInvoiceSchema>;

/** Not strict: later fields are additive (H06). */
export const ResponsePurchasePaymentTermSchema = z.object({
  po: PoRefSchema,
  supplier: SupplierRefSchema,
  category: PurchaseOrderCategoryEnumSchema,
  currency: SupplierCurrencyEnumSchema,
  po_remaining_amount: money,
  term_slug: z.string().nullable(),
  term_number: z.number().int().min(1).nullable(),
  term_count: z.number().int().min(0),
  due_date: zPaymentDay.nullable(),
  days_to_due: z.number().int().nullable(),
  amount: money,
  paid_amount: money,
  remaining_amount: money,
  remaining_amount_idr: money,
  status: PurchasePaymentTermStatusEnumSchema,
  flags: z.object({ partially_paid: z.boolean(), missing_invoice: z.boolean() }),
  invoices: z.array(PurchasePaymentInvoiceSchema),
});
export type ResponsePurchasePaymentTermDTO = z.infer<typeof ResponsePurchasePaymentTermSchema>;

export const ResponsePurchasePaymentTermListSchema = zPaginated(ResponsePurchasePaymentTermSchema);
export type ResponsePurchasePaymentTermListDTO = z.infer<typeof ResponsePurchasePaymentTermListSchema>;

export const ResponsePurchasePaymentPaymentSchema = z.object({
  slug: z.string(),
  paid_on: zPaymentDay,
  po: PoRefSchema,
  supplier: SupplierRefSchema,
  category: PurchaseOrderCategoryEnumSchema,
  currency: SupplierCurrencyEnumSchema,
  amount: money,
  amount_idr: money,
  status: PurchaseOrderPaymentRecordStatusEnumSchema,
  note: z.string().nullable(),
  cancel_note: z.string().nullable(),
  created_at: zDate,
});
export type ResponsePurchasePaymentPaymentDTO = z.infer<typeof ResponsePurchasePaymentPaymentSchema>;

export const ResponsePurchasePaymentPaymentListSchema = zPaginated(ResponsePurchasePaymentPaymentSchema);
export type ResponsePurchasePaymentPaymentListDTO = z.infer<typeof ResponsePurchasePaymentPaymentListSchema>;

export const PurchasePaymentForecastPeriodSchema = PurchasePaymentTermAmountSchema.extend({
  start_day: z.number().int().min(1).max(31),
  end_day: z.number().int().min(7).max(31),
  from: zPaymentDay,
  to: zPaymentDay,
});
export type PurchasePaymentForecastPeriodDTO = z.infer<typeof PurchasePaymentForecastPeriodSchema>;

export const ResponsePurchasePaymentForecastSchema = z.object({
  month: zPaymentMonth,
  overdue: PurchasePaymentTermAmountSchema.nullable(),
  periods: z.array(PurchasePaymentForecastPeriodSchema).length(4),
  total: PurchasePaymentTermAmountSchema,
});
export type ResponsePurchasePaymentForecastDTO = z.infer<typeof ResponsePurchasePaymentForecastSchema>;

export const ResponsePurchasePaymentSupplierSchema = z.object({
  slug: z.string(),
  code: z.string(),
  name: z.string(),
});
export type ResponsePurchasePaymentSupplierDTO = z.infer<typeof ResponsePurchasePaymentSupplierSchema>;

export const ResponsePurchasePaymentSupplierListSchema = z.object({
  items: z.array(ResponsePurchasePaymentSupplierSchema),
});
export type ResponsePurchasePaymentSupplierListDTO = z.infer<typeof ResponsePurchasePaymentSupplierListSchema>;
