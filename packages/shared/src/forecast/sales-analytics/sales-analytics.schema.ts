import { z } from "zod";
import { zQueryNumber, withListWindow } from "../../lib/boundary.js";
import { periodMonthDiff } from "../../lib/period-month.js";
import { createReportRequestSchema, ReportCellSchema, ResponseTableReportSchema } from "../../report/report.schema.js";

// "End <= latest closed period" needs the clock, so the service checks it (plan N2).

export const SALES_ANALYTICS_TABS = ["all", "hampers"] as const;
export const SALES_ANALYTICS_TRENDS = ["UP", "DOWN", "STABLE"] as const;
export const SALES_ANALYTICS_SORT_KEYS = ["total_quantity", "fg_name", "fg_code"] as const;
export const SALES_ANALYTICS_MAX_MONTHS = 24;
export const SALES_ANALYTICS_MAX_CHANNEL_CODES = 100;

const MIN_YEAR = 2020;
const MAX_YEAR = 2099;

const tab = z.enum(SALES_ANALYTICS_TABS, "Tab tidak valid").default("all");
const sortBy = z.enum(SALES_ANALYTICS_SORT_KEYS, "Kolom urutan tidak valid").default("total_quantity");
const sortOrder = z.enum(["asc", "desc"], "Arah urutan tidak valid").default("desc");
const search = z.string().trim().min(1, "Pencarian tidak boleh kosong").max(100, "Pencarian maksimal 100 karakter").optional();

const bodyYear = z.number("Tahun harus berupa angka").int("Tahun harus bilangan bulat").min(MIN_YEAR, `Tahun minimal ${MIN_YEAR}`).max(MAX_YEAR, `Tahun maksimal ${MAX_YEAR}`);
const bodyMonth = z.number("Bulan harus berupa angka").int("Bulan harus bilangan bulat").min(1, "Bulan minimal 1").max(12, "Bulan maksimal 12");

const channelCode = z.string().trim().min(1, "Kode channel wajib diisi").max(40, "Kode channel maksimal 40 karakter");
const channelCodes = z
  .string("Kode channel harus berupa teks")
  .trim()
  .min(1, "Kode channel wajib diisi")
  // 100 codes x 40 characters + 99 commas fit; the cap stops the split of a huge JSON body string (S22).
  .max(SALES_ANALYTICS_MAX_CHANNEL_CODES * 41, "Daftar kode channel terlalu panjang")
  .transform((value) => value.split(",").map((code) => code.trim()))
  .pipe(
    z
      .array(channelCode)
      .min(1, "Pilih minimal 1 channel")
      .max(SALES_ANALYTICS_MAX_CHANNEL_CODES, `Maksimal ${SALES_ANALYTICS_MAX_CHANNEL_CODES} channel`)
      .refine((codes) => new Set(codes).size === codes.length, "Kode channel tidak boleh duplikat"),
  )
  .optional();

type PeriodFields = { start_year?: number; start_month?: number; end_year?: number; end_month?: number };
type PeriodIssue = { path: string[]; message: string };

// All four fields or none; start <= end; at most 24 months (BR5).
const periodIssues = (query: PeriodFields): PeriodIssue[] => {
  const { start_year, start_month, end_year, end_month } = query;
  const given = [start_year, start_month, end_year, end_month].filter((value) => value !== undefined).length;
  if (given === 0) return [];
  if (given !== 4) {
    return [{ path: ["start_year"], message: "Periode harus diisi lengkap: tahun dan bulan awal, tahun dan bulan akhir" }];
  }
  const pad = (month: number) => String(month).padStart(2, "0");
  const span = periodMonthDiff(`${start_year}-${pad(start_month as number)}`, `${end_year}-${pad(end_month as number)}`) + 1;
  if (span < 1) return [{ path: ["end_year"], message: "Periode akhir tidak boleh sebelum periode awal" }];
  if (span > SALES_ANALYTICS_MAX_MONTHS) {
    return [{ path: ["end_year"], message: `Rentang periode maksimal ${SALES_ANALYTICS_MAX_MONTHS} bulan` }];
  }
  return [];
};

const refinePeriod = (query: PeriodFields, context: z.RefinementCtx) => {
  for (const issue of periodIssues(query)) context.addIssue({ code: "custom", path: issue.path, message: issue.message });
};

const queryYear = zQueryNumber.pipe(bodyYear);
const queryMonth = zQueryNumber.pipe(bodyMonth);

export const QuerySalesAnalyticsSchema = withListWindow(
  z
    .object({
      tab,
      start_year: queryYear.optional(),
      start_month: queryMonth.optional(),
      end_year: queryYear.optional(),
      end_month: queryMonth.optional(),
      channel_codes: channelCodes,
      search,
      sort_by: sortBy,
      sort_order: sortOrder,
      page: zQueryNumber.pipe(z.number().int("Halaman harus bilangan bulat").min(1, "Halaman minimal 1")).default(1),
      take: zQueryNumber
        .pipe(z.number().int("Jumlah baris harus bilangan bulat").min(1, "Jumlah baris minimal 1").max(100, "Jumlah baris maksimal 100"))
        .default(25),
    })
    .strict()
    .superRefine(refinePeriod)
);
export type QuerySalesAnalyticsDTO = z.infer<typeof QuerySalesAnalyticsSchema>;
export type QuerySalesAnalyticsInput = z.input<typeof QuerySalesAnalyticsSchema>;

// The summary has no search, sort, or paging (BR8).
export const QuerySalesAnalyticsSummarySchema = z
  .object({
    tab,
    start_year: queryYear.optional(),
    start_month: queryMonth.optional(),
    end_year: queryYear.optional(),
    end_month: queryMonth.optional(),
    channel_codes: channelCodes,
  })
  .strict()
  .superRefine(refinePeriod);
export type QuerySalesAnalyticsSummaryDTO = z.infer<typeof QuerySalesAnalyticsSummarySchema>;
export type QuerySalesAnalyticsSummaryInput = z.input<typeof QuerySalesAnalyticsSummarySchema>;

// Responses

const periodItem = z.object({ year: bodyYear, month: bodyMonth }).strict();
export const ResponseSalesAnalyticsPeriodSchema = periodItem;
export type ResponseSalesAnalyticsPeriodDTO = z.infer<typeof ResponseSalesAnalyticsPeriodSchema>;

const trend = z.enum(SALES_ANALYTICS_TRENDS);
const percentage = z.number().finite().nullable();

export const ResponseSalesAnalyticsMonthSchema = z
  .object({
    year: bodyYear,
    month: bodyMonth,
    quantity: z.number().int().nonnegative(),
    percentage,
    trend,
  })
  .strict();
export type ResponseSalesAnalyticsMonthDTO = z.infer<typeof ResponseSalesAnalyticsMonthSchema>;

export const ResponseSalesAnalyticsSchema = z
  .object({
    fg_slug: z.string(),
    fg_code: z.string(),
    fg_name: z.string(),
    category_name: z.string().nullable(),
    fg_size: z.number().nullable(),
    unit_name: z.string().nullable(),
    months: z.array(ResponseSalesAnalyticsMonthSchema),
    total_quantity: z.number().int().nonnegative(),
  })
  .strict();
export type ResponseSalesAnalyticsDTO = z.infer<typeof ResponseSalesAnalyticsSchema>;

// The echoed query holds the resolved filter: channel_codes is an array here, a comma string on the wire in.
const ResponseSalesAnalyticsQuerySchema = z
  .object({
    tab,
    start_year: bodyYear.optional(),
    start_month: bodyMonth.optional(),
    end_year: bodyYear.optional(),
    end_month: bodyMonth.optional(),
    channel_codes: z.array(channelCode).optional(),
    search,
    sort_by: sortBy,
    sort_order: sortOrder,
  })
  .strict();

export const ResponseSalesAnalyticsListSchema = z
  .object({
    items: z.array(ResponseSalesAnalyticsSchema),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    take: z.number().int().positive(),
    query: ResponseSalesAnalyticsQuerySchema,
    periods: z.array(periodItem).max(SALES_ANALYTICS_MAX_MONTHS),
  })
  .strict();
export type ResponseSalesAnalyticsListDTO = z.infer<typeof ResponseSalesAnalyticsListSchema>;

export const ResponseSalesAnalyticsSummaryItemSchema = z
  .object({
    year: bodyYear,
    month: bodyMonth,
    quantity: z.number().int().nonnegative(),
    previous_quantity: z.number().int().nonnegative(),
    difference: z.number().int(),
    percentage,
    trend,
  })
  .strict();
export type ResponseSalesAnalyticsSummaryItemDTO = z.infer<typeof ResponseSalesAnalyticsSummaryItemSchema>;

export const ResponseSalesAnalyticsSummarySchema = z
  .object({
    periods: z.array(periodItem).max(SALES_ANALYTICS_MAX_MONTHS),
    summary: z.array(ResponseSalesAnalyticsSummaryItemSchema),
  })
  .strict();
export type ResponseSalesAnalyticsSummaryDTO = z.infer<typeof ResponseSalesAnalyticsSummarySchema>;

export const ResponseSalesAnalyticsChannelSchema = z
  .object({ code: z.string(), name: z.string(), is_active: z.boolean() })
  .strict();
export type ResponseSalesAnalyticsChannelDTO = z.infer<typeof ResponseSalesAnalyticsChannelSchema>;
export const ResponseSalesAnalyticsChannelListSchema = z.array(ResponseSalesAnalyticsChannelSchema);
export type ResponseSalesAnalyticsChannelListDTO = z.infer<typeof ResponseSalesAnalyticsChannelListSchema>;

// Table report (export-csv, print-report). Default display order is the order of the keys below with
// the period columns between unit_name and total_quantity.
export const SALES_ANALYTICS_REPORT_COLUMN_KEYS = [
  "fg_code",
  "fg_name",
  "category_name",
  "fg_size",
  "unit_name",
  "total_quantity",
] as const;

const PERIOD_COLUMN_KEY = /^(qty|mom)_20[2-9][0-9]_(0[1-9]|1[0-2])$/;
const periodColumnKey = (prefix: "qty" | "mom") =>
  z
    .templateLiteral([prefix, "_", z.number().int().min(MIN_YEAR).max(MAX_YEAR), "_", z.number().int().min(1).max(12)])
    .refine((key) => PERIOD_COLUMN_KEY.test(key), "Kunci kolom periode tidak valid");

export const SalesAnalyticsReportColumnSchema = z.union([
  z.enum(SALES_ANALYTICS_REPORT_COLUMN_KEYS),
  periodColumnKey("qty"),
  periodColumnKey("mom"),
]);
export type SalesAnalyticsReportColumnDTO = z.infer<typeof SalesAnalyticsReportColumnSchema>;

// Filter and sort only, with JSON numbers for the period fields. No page and no take.
export const QuerySalesAnalyticsReportSchema = z
  .object({
    tab,
    start_year: bodyYear.optional(),
    start_month: bodyMonth.optional(),
    end_year: bodyYear.optional(),
    end_month: bodyMonth.optional(),
    channel_codes: channelCodes,
    search,
    sort_by: sortBy,
    sort_order: sortOrder,
  })
  .strict()
  .superRefine(refinePeriod);
export type QuerySalesAnalyticsReportDTO = z.infer<typeof QuerySalesAnalyticsReportSchema>;

// SELECTED ids are fg_slug values.
export const RequestSalesAnalyticsReportSchema = createReportRequestSchema(
  z.string().trim().min(1, "Produk FG wajib dipilih").max(150, "Slug FG maksimal 150 karakter"),
  QuerySalesAnalyticsReportSchema,
  SalesAnalyticsReportColumnSchema,
);
export type RequestSalesAnalyticsReportDTO = z.input<typeof RequestSalesAnalyticsReportSchema>;

const pad = (month: number) => String(month).padStart(2, "0");

export const ResponseSalesAnalyticsReportSchema = ResponseTableReportSchema.safeExtend({
  columns: z.array(z.object({ key: SalesAnalyticsReportColumnSchema, label: z.string().min(1).max(150) }).strict()).min(1),
  periods: z.array(periodItem).max(SALES_ANALYTICS_MAX_MONTHS),
  total_row: z.record(z.string(), ReportCellSchema),
}).superRefine((report, context) => {
  const periodKeys = report.periods.map((period) => `${period.year}-${pad(period.month)}`);
  if (new Set(periodKeys).size !== periodKeys.length) {
    context.addIssue({ code: "custom", path: ["periods"], message: "Periode harus unik" });
  }
  const allowed = new Set<string>(SALES_ANALYTICS_REPORT_COLUMN_KEYS);
  for (const period of report.periods) {
    allowed.add(`qty_${period.year}_${pad(period.month)}`);
    allowed.add(`mom_${period.year}_${pad(period.month)}`);
  }
  report.columns.forEach((column, index) => {
    if (!allowed.has(column.key)) {
      context.addIssue({ code: "custom", path: ["columns", index, "key"], message: "Kolom laporan tidak dikenal" });
    }
  });
  const columnKeys = new Set(report.columns.map((column) => column.key));
  const totalKeys = Object.keys(report.total_row);
  if (totalKeys.length !== columnKeys.size || totalKeys.some((key) => !columnKeys.has(key as never))) {
    context.addIssue({ code: "custom", path: ["total_row"], message: "Kunci baris total harus sama dengan kolom" });
  }
});
export type ResponseSalesAnalyticsReportDTO = z.infer<typeof ResponseSalesAnalyticsReportSchema>;
