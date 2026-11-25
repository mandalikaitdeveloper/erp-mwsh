import { createReportRequestSchema, ResponseTableReportSchema } from "../../../report/report.schema.js";
import { z } from "zod";
import { zDate, zQueryNumber, withListWindow } from "../../../lib/boundary.js";
export * from "./import/import.schema.js";

const FGIssuanceChannelSchema = z.object({
  channel_code: z.string().trim().min(1, "Kode channel wajib diisi").max(40, "Maksimal 40 karakter"),
  qty: z.number().int("Qty harus bilangan bulat").nonnegative("Qty tidak boleh negatif"),
}).strict();

export const RequestFGIssuanceSchema = z.object({
  fg_slug: z.string().trim().min(1, "Produk FG wajib dipilih"),
  year: z.number().int("Tahun harus bilangan bulat").min(2020, "Tahun minimal 2020").max(2099, "Tahun maksimal 2099"),
  month: z.number().int("Bulan harus bilangan bulat").min(1, "Bulan minimal 1").max(12, "Bulan maksimal 12"),
  channels: z.array(FGIssuanceChannelSchema).min(1, "Minimal 1 channel pengeluaran").max(100, "Maksimal 100 channel"),
}).strict();
export type RequestFGIssuanceDTO = z.input<typeof RequestFGIssuanceSchema>;

const FGPeriodQtySchema = z.object({ year: z.number(), month: z.number(), qty: z.number().int().nonnegative() });
const FGIssuanceChannelInfoSchema = z.object({ code: z.string(), name: z.string() });

export const ResponseFGIssuanceSchema = z.object({
  fg_slug: z.string(),
  fg_code: z.string(),
  fg_name: z.string(),
  fg_size: z.number().nullable(),
  period_qtys: z.array(FGPeriodQtySchema),
  channels: z.array(FGIssuanceChannelInfoSchema),
  total_qty: z.number().int().nonnegative(),
  locked_at: zDate.nullable(),
  locked_by: z.string().nullable(),
  updated_at: zDate,
});
export type ResponseFGIssuanceDTO = z.infer<typeof ResponseFGIssuanceSchema>;

export const QueryFGIssuanceSchema = withListWindow(z.object({
  start_month: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
  start_year: zQueryNumber.pipe(z.number().int().min(2020).max(2099)).optional(),
  end_month: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
  end_year: zQueryNumber.pipe(z.number().int().min(2020).max(2099)).optional(),
  fg_slug: z.string().optional(),
  channel_code: z.string().optional(),
  search: z.string().optional(),
  page: zQueryNumber.pipe(z.number().int().positive()).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().positive().max(500)).default(10).optional(),
  sortBy: z.enum(["fg_code", "fg_name", "total_qty", "updated_at"]).default("total_qty").optional(),
  sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
}).strict());
export type QueryFGIssuanceDTO = z.infer<typeof QueryFGIssuanceSchema>;

export const ParamFGIssuanceSchema = z.object({
  fg_slug: z.string().trim().min(1, "Produk FG wajib dipilih"),
}).strict();
export type ParamFGIssuanceDTO = z.infer<typeof ParamFGIssuanceSchema>;

export const QueryFGIssuanceRekapSchema = withListWindow(z.object({
  year: zQueryNumber.pipe(z.number().int().min(2020).max(2099)),
  month: zQueryNumber.pipe(z.number().int().min(1).max(12)),
  fg_slug: z.string().optional(),
  search: z.string().optional(),
  page: zQueryNumber.pipe(z.number().int().positive()).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().positive().max(500)).default(25).optional(),
  sortBy: z.enum(["fg_code", "fg_name", "total_qty"]).default("total_qty").optional(),
  sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
}).strict());
export type QueryFGIssuanceRekapDTO = z.infer<typeof QueryFGIssuanceRekapSchema>;

export const ResponseFGIssuanceRekapSchema = z.object({
  fg_slug: z.string(),
  fg_code: z.string(),
  fg_name: z.string(),
  fg_size: z.number().nullable(),
  channels: z.array(z.object({ channel_code: z.string(), channel_name: z.string(), qty: z.number().int().nonnegative() })),
  total_qty: z.number().int().nonnegative(),
  locked_at: zDate.nullable(),
  locked_by: z.string().nullable(),
});
export type ResponseFGIssuanceRekapDTO = z.infer<typeof ResponseFGIssuanceRekapSchema>;

export const RequestFGIssuanceLockSchema = z.object({
  fg_slug: z.string().trim().min(1, "Produk FG wajib dipilih"),
  year: z.number().int().min(2020).max(2099),
  month: z.number().int().min(1).max(12),
  channel_code: z.string().trim().min(1).max(40).optional(),
  action: z.enum(["lock", "unlock"]),
}).strict();
export type RequestFGIssuanceLockDTO = z.input<typeof RequestFGIssuanceLockSchema>;

export const ResponseFGIssuanceLockSchema = z.object({ affected: z.number().int().nonnegative() });
export type ResponseFGIssuanceLockDTO = z.infer<typeof ResponseFGIssuanceLockSchema>;

// Dynamic column IDs are those used by the period and rekap tables.
export const FG_ISSUANCE_REPORT_COLUMN_KEYS = ["fg_code", "fg_name", "total_qty", "locked", "updated_at"] as const;
const reportPeriod = z.object({ year: z.number().int().min(2020).max(2099), month: z.number().int().min(1).max(12) }).strict();
const reportChannel = z.object({ code: z.string().trim().min(1).max(40), name: z.string() }).strict();
const issuanceReportColumn = z.union([
  z.enum(FG_ISSUANCE_REPORT_COLUMN_KEYS),
  z.templateLiteral(["period_", z.number().int().min(2020).max(2099), "_", z.number().int().min(1).max(12)]).refine(key => /^period_20[2-9][0-9]_([1-9]|1[0-2])$/.test(key), "Invalid report period key"),
  z.templateLiteral(["channel_", z.string().min(1).max(40)]),
]);
const issuanceReportQuery = z.object({
  start_month: z.number().and(QueryFGIssuanceSchema.shape.start_month).optional(),
  start_year: z.number().and(QueryFGIssuanceSchema.shape.start_year).optional(),
  end_month: z.number().and(QueryFGIssuanceSchema.shape.end_month).optional(),
  end_year: z.number().and(QueryFGIssuanceSchema.shape.end_year).optional(),
  fg_slug: QueryFGIssuanceSchema.shape.fg_slug,
  channel_code: QueryFGIssuanceSchema.shape.channel_code,
  search: QueryFGIssuanceSchema.shape.search,
  sortBy: QueryFGIssuanceSchema.shape.sortBy,
  sortOrder: QueryFGIssuanceSchema.shape.sortOrder,
}).strict().superRefine((query, context) => {
  const now = new Date();
  const endDefault = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const startDefault = new Date(endDefault.getFullYear(), endDefault.getMonth() - 6, 1);
  const start = (query.start_year ?? startDefault.getFullYear()) * 12 + (query.start_month ?? (query.start_year ? 1 : startDefault.getMonth() + 1));
  const end = (query.end_year ?? endDefault.getFullYear()) * 12 + (query.end_month ?? (query.end_year ? 12 : endDefault.getMonth() + 1));
  if (start > end) context.addIssue({ code: "custom", path: ["end_year"], message: "End period must not precede start period" });
});
export const RequestFGIssuanceReportSchema = createReportRequestSchema(z.string().trim().min(1), issuanceReportQuery, issuanceReportColumn);
export type RequestFGIssuanceReportDTO = z.input<typeof RequestFGIssuanceReportSchema>;
export const ResponseFGIssuanceReportSchema = ResponseTableReportSchema.safeExtend({
  columns: z.array(z.object({ key: issuanceReportColumn, label: z.string().min(1).max(150) }).strict()).min(1),
  periods: z.array(reportPeriod).max(960),
  channels: z.array(reportChannel),
}).superRefine((report, context) => {
  const periodKeys = report.periods.map(period => `period_${period.year}_${period.month}`);
  const channelKeys = report.channels.map(channel => `channel_${channel.code}`);
  const allowed = new Set<string>([...FG_ISSUANCE_REPORT_COLUMN_KEYS, ...periodKeys, ...channelKeys]);
  if (new Set(periodKeys).size !== periodKeys.length) context.addIssue({ code: "custom", path: ["periods"], message: "Periods must be unique" });
  if (new Set(channelKeys).size !== channelKeys.length) context.addIssue({ code: "custom", path: ["channels"], message: "Channels must be unique" });
  report.columns.forEach((column, index) => {
    if (!allowed.has(column.key)) context.addIssue({ code: "custom", path: ["columns", index, "key"], message: "Unknown issuance report column" });
  });
});
export type ResponseFGIssuanceReportDTO = z.infer<typeof ResponseFGIssuanceReportSchema>;

export const FG_ISSUANCE_REKAP_REPORT_COLUMN_KEYS = ["fg_code", "fg_name", "total_qty", "locked"] as const;
const rekapReportColumn = z.union([z.enum(FG_ISSUANCE_REKAP_REPORT_COLUMN_KEYS), z.templateLiteral(["channel_", z.string().min(1).max(40)])]);
const rekapReportQuery = z.object({
  year: z.number().and(QueryFGIssuanceRekapSchema.shape.year),
  month: z.number().and(QueryFGIssuanceRekapSchema.shape.month),
  fg_slug: QueryFGIssuanceRekapSchema.shape.fg_slug,
  search: QueryFGIssuanceRekapSchema.shape.search,
  sortBy: QueryFGIssuanceRekapSchema.shape.sortBy,
  sortOrder: QueryFGIssuanceRekapSchema.shape.sortOrder,
}).strict();
export const RequestFGIssuanceRekapReportSchema = createReportRequestSchema(z.string().trim().min(1), rekapReportQuery, rekapReportColumn).superRefine((request, context) => {
  if (!request.query) context.addIssue({ code: "custom", path: ["query"], message: "Rekap requires an explicit year and month" });
});
export type RequestFGIssuanceRekapReportDTO = z.input<typeof RequestFGIssuanceRekapReportSchema>;
export const ResponseFGIssuanceRekapReportSchema = ResponseTableReportSchema.safeExtend({
  columns: z.array(z.object({ key: rekapReportColumn, label: z.string().min(1).max(150) }).strict()).min(1),
  year: z.number().int().min(2020).max(2099), month: z.number().int().min(1).max(12), channels: z.array(reportChannel),
}).superRefine((report, context) => {
  const channelKeys = report.channels.map(channel => `channel_${channel.code}`);
  const allowed = new Set<string>([...FG_ISSUANCE_REKAP_REPORT_COLUMN_KEYS, ...channelKeys]);
  if (new Set(channelKeys).size !== channelKeys.length) context.addIssue({ code: "custom", path: ["channels"], message: "Channels must be unique" });
  report.columns.forEach((column, index) => {
    if (!allowed.has(column.key)) context.addIssue({ code: "custom", path: ["columns", index, "key"], message: "Unknown rekap report column" });
  });
});
export type ResponseFGIssuanceRekapReportDTO = z.infer<typeof ResponseFGIssuanceRekapReportSchema>;
