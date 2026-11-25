import { createReportRequestSchema, ResponseTableReportSchema } from "../../../report/report.schema.js";
import { z } from "zod";
import { zDate, zQueryNumber, withListWindow } from "../../../lib/boundary.js";
import { RMIssuanceQtySchema } from "./quantity.schema.js";
export * from "./import/import.schema.js";
export * from "./quantity.schema.js";

const RMIssuanceChannelSchema = z.object({
  channel_code: z.string().trim().min(1, "Kode channel wajib diisi").max(40, "Maksimal 40 karakter"),
  qty: RMIssuanceQtySchema,
}).strict();

export const RequestRMIssuanceSchema = z.object({
  rm_slug: z.string().trim().min(1, "Raw material wajib dipilih"),
  year: z.number().int("Tahun harus bilangan bulat").min(2020).max(2099),
  month: z.number().int("Bulan harus bilangan bulat").min(1).max(12),
  channels: z.array(RMIssuanceChannelSchema).min(1, "Minimal 1 channel pengeluaran").max(100, "Maksimal 100 channel"),
}).strict();
export type RequestRMIssuanceDTO = z.input<typeof RequestRMIssuanceSchema>;

const RMPeriodQtySchema = z.object({ year: z.number(), month: z.number(), qty: z.number().finite().nonnegative() });
const RMIssuanceChannelInfoSchema = z.object({ code: z.string(), name: z.string() });

export const ResponseRMIssuanceSchema = z.object({
  rm_slug: z.string(),
  rm_barcode: z.string(),
  rm_name: z.string(),
  rm_unit: z.string().nullable(),
  period_qtys: z.array(RMPeriodQtySchema),
  channels: z.array(RMIssuanceChannelInfoSchema),
  total_qty: z.number().finite().nonnegative(),
  locked_at: zDate.nullable(),
  locked_by: z.string().nullable(),
  updated_at: zDate,
});
export type ResponseRMIssuanceDTO = z.infer<typeof ResponseRMIssuanceSchema>;

export const QueryRMIssuanceSchema = withListWindow(z.object({
  start_month: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
  start_year: zQueryNumber.pipe(z.number().int().min(2020).max(2099)).optional(),
  end_month: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
  end_year: zQueryNumber.pipe(z.number().int().min(2020).max(2099)).optional(),
  rm_slug: z.string().optional(),
  channel_code: z.string().optional(),
  search: z.string().optional(),
  page: zQueryNumber.pipe(z.number().int().positive()).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().positive().max(500)).default(10).optional(),
  sortBy: z.enum(["rm_barcode", "rm_name", "total_qty", "updated_at"]).default("total_qty").optional(),
  sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
}).strict());
export type QueryRMIssuanceDTO = z.infer<typeof QueryRMIssuanceSchema>;

export const ParamRMIssuanceSchema = z.object({
  rm_slug: z.string().trim().min(1, "Raw material wajib dipilih"),
}).strict();
export type ParamRMIssuanceDTO = z.infer<typeof ParamRMIssuanceSchema>;

export const QueryRMIssuanceRekapSchema = withListWindow(z.object({
  year: zQueryNumber.pipe(z.number().int().min(2020).max(2099)),
  month: zQueryNumber.pipe(z.number().int().min(1).max(12)),
  rm_slug: z.string().optional(),
  search: z.string().optional(),
  page: zQueryNumber.pipe(z.number().int().positive()).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().positive().max(500)).default(25).optional(),
  sortBy: z.enum(["rm_barcode", "rm_name", "total_qty"]).default("total_qty").optional(),
  sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
}).strict());
export type QueryRMIssuanceRekapDTO = z.infer<typeof QueryRMIssuanceRekapSchema>;

export const ResponseRMIssuanceRekapSchema = z.object({
  rm_slug: z.string(),
  rm_barcode: z.string(),
  rm_name: z.string(),
  rm_unit: z.string().nullable(),
  channels: z.array(z.object({ channel_code: z.string(), channel_name: z.string(), qty: z.number().finite().nonnegative() })),
  total_qty: z.number().finite().nonnegative(),
  locked_at: zDate.nullable(),
  locked_by: z.string().nullable(),
});
export type ResponseRMIssuanceRekapDTO = z.infer<typeof ResponseRMIssuanceRekapSchema>;

export const RequestRMIssuanceLockSchema = z.object({
  rm_slug: z.string().trim().min(1, "Raw material wajib dipilih"),
  year: z.number().int().min(2020).max(2099),
  month: z.number().int().min(1).max(12),
  channel_code: z.string().trim().min(1).max(40).optional(),
  action: z.enum(["lock", "unlock"]),
}).strict();
export type RequestRMIssuanceLockDTO = z.input<typeof RequestRMIssuanceLockSchema>;

export const ResponseRMIssuanceLockSchema = z.object({ affected: z.number().int().nonnegative() });
export type ResponseRMIssuanceLockDTO = z.infer<typeof ResponseRMIssuanceLockSchema>;

// Dynamic column IDs are those used by the period and rekap tables.
export const RM_ISSUANCE_REPORT_COLUMN_KEYS = ["rm_barcode", "rm_name", "rm_unit", "total_qty", "locked", "updated_at"] as const;
const reportPeriod = z.object({ year: z.number().int().min(2020).max(2099), month: z.number().int().min(1).max(12) }).strict();
const reportChannel = z.object({ code: z.string().trim().min(1).max(40), name: z.string() }).strict();
const issuanceReportColumn = z.union([
  z.enum(RM_ISSUANCE_REPORT_COLUMN_KEYS),
  z.templateLiteral(["period_", z.number().int().min(2020).max(2099), "_", z.number().int().min(1).max(12)]).refine(key => /^period_20[2-9][0-9]_([1-9]|1[0-2])$/.test(key), "Invalid report period key"),
  z.templateLiteral(["channel_", z.string().min(1).max(40)]),
]);
const issuanceReportQuery = z.object({
  start_month: z.number().and(QueryRMIssuanceSchema.shape.start_month).optional(),
  start_year: z.number().and(QueryRMIssuanceSchema.shape.start_year).optional(),
  end_month: z.number().and(QueryRMIssuanceSchema.shape.end_month).optional(),
  end_year: z.number().and(QueryRMIssuanceSchema.shape.end_year).optional(),
  rm_slug: QueryRMIssuanceSchema.shape.rm_slug,
  channel_code: QueryRMIssuanceSchema.shape.channel_code,
  search: QueryRMIssuanceSchema.shape.search,
  sortBy: QueryRMIssuanceSchema.shape.sortBy,
  sortOrder: QueryRMIssuanceSchema.shape.sortOrder,
}).strict().superRefine((query, context) => {
  const now = new Date();
  const endDefault = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const startDefault = new Date(endDefault.getFullYear(), endDefault.getMonth() - 6, 1);
  const start = (query.start_year ?? startDefault.getFullYear()) * 12 + (query.start_month ?? (query.start_year ? 1 : startDefault.getMonth() + 1));
  const end = (query.end_year ?? endDefault.getFullYear()) * 12 + (query.end_month ?? (query.end_year ? 12 : endDefault.getMonth() + 1));
  if (start > end) context.addIssue({ code: "custom", path: ["end_year"], message: "End period must not precede start period" });
});
export const RequestRMIssuanceReportSchema = createReportRequestSchema(z.string().trim().min(1), issuanceReportQuery, issuanceReportColumn);
export type RequestRMIssuanceReportDTO = z.input<typeof RequestRMIssuanceReportSchema>;
export const ResponseRMIssuanceReportSchema = ResponseTableReportSchema.safeExtend({
  columns: z.array(z.object({ key: issuanceReportColumn, label: z.string().min(1).max(150) }).strict()).min(1),
  periods: z.array(reportPeriod).max(960),
  channels: z.array(reportChannel),
}).superRefine((report, context) => {
  const periodKeys = report.periods.map(period => `period_${period.year}_${period.month}`);
  const channelKeys = report.channels.map(channel => `channel_${channel.code}`);
  const allowed = new Set<string>([...RM_ISSUANCE_REPORT_COLUMN_KEYS, ...periodKeys, ...channelKeys]);
  if (new Set(periodKeys).size !== periodKeys.length) context.addIssue({ code: "custom", path: ["periods"], message: "Periods must be unique" });
  if (new Set(channelKeys).size !== channelKeys.length) context.addIssue({ code: "custom", path: ["channels"], message: "Channels must be unique" });
  report.columns.forEach((column, index) => {
    if (!allowed.has(column.key)) context.addIssue({ code: "custom", path: ["columns", index, "key"], message: "Unknown issuance report column" });
  });
});
export type ResponseRMIssuanceReportDTO = z.infer<typeof ResponseRMIssuanceReportSchema>;

export const RM_ISSUANCE_REKAP_REPORT_COLUMN_KEYS = ["rm_barcode", "rm_name", "rm_unit", "total_qty", "locked"] as const;
const rekapReportColumn = z.union([z.enum(RM_ISSUANCE_REKAP_REPORT_COLUMN_KEYS), z.templateLiteral(["channel_", z.string().min(1).max(40)])]);
const rekapReportQuery = z.object({
  year: z.number().and(QueryRMIssuanceRekapSchema.shape.year),
  month: z.number().and(QueryRMIssuanceRekapSchema.shape.month),
  rm_slug: QueryRMIssuanceRekapSchema.shape.rm_slug,
  search: QueryRMIssuanceRekapSchema.shape.search,
  sortBy: QueryRMIssuanceRekapSchema.shape.sortBy,
  sortOrder: QueryRMIssuanceRekapSchema.shape.sortOrder,
}).strict();
export const RequestRMIssuanceRekapReportSchema = createReportRequestSchema(z.string().trim().min(1), rekapReportQuery, rekapReportColumn).superRefine((request, context) => {
  if (!request.query) context.addIssue({ code: "custom", path: ["query"], message: "Rekap requires an explicit year and month" });
});
export type RequestRMIssuanceRekapReportDTO = z.input<typeof RequestRMIssuanceRekapReportSchema>;
export const ResponseRMIssuanceRekapReportSchema = ResponseTableReportSchema.safeExtend({
  columns: z.array(z.object({ key: rekapReportColumn, label: z.string().min(1).max(150) }).strict()).min(1),
  year: z.number().int().min(2020).max(2099), month: z.number().int().min(1).max(12), channels: z.array(reportChannel),
}).superRefine((report, context) => {
  const channelKeys = report.channels.map(channel => `channel_${channel.code}`);
  const allowed = new Set<string>([...RM_ISSUANCE_REKAP_REPORT_COLUMN_KEYS, ...channelKeys]);
  if (new Set(channelKeys).size !== channelKeys.length) context.addIssue({ code: "custom", path: ["channels"], message: "Channels must be unique" });
  report.columns.forEach((column, index) => {
    if (!allowed.has(column.key)) context.addIssue({ code: "custom", path: ["columns", index, "key"], message: "Unknown rekap report column" });
  });
});
export type ResponseRMIssuanceRekapReportDTO = z.infer<typeof ResponseRMIssuanceRekapReportSchema>;
