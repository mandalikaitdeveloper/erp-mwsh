import { z } from "zod";
import { createReportRequestSchema, ResponseTableReportSchema } from "../../report/report.schema.js";
import {
  ITEM_ISSUANCE_REKAP_SORT_KEYS, ITEM_ISSUANCE_SORT_KEYS, ITEM_ISSUANCE_YEAR_MAX, ITEM_ISSUANCE_YEAR_MIN,
} from "./issuance.schema.js";

// Report contract of item issuance (api.md: report/print and report/csv, both tabs, FG and RM).
// Column keys: `sku`, `name`, ..., `period_<year>_<month>` (period tab), `channel_<code>`. The default
// CSV columns are `sku` plus one `channel_<code>` per active channel (BR11), so the file imports again.

export const ITEM_ISSUANCE_FG_REPORT_COLUMN_KEYS = ["sku", "name", "unit", "size", "total_qty", "locked", "updated_at"] as const;
export const ITEM_ISSUANCE_RM_REPORT_COLUMN_KEYS = ["sku", "name", "unit", "total_qty", "locked", "updated_at"] as const;
export const ITEM_ISSUANCE_FG_REKAP_REPORT_COLUMN_KEYS = ["sku", "name", "unit", "size", "total_qty", "locked"] as const;
export const ITEM_ISSUANCE_RM_REKAP_REPORT_COLUMN_KEYS = ["sku", "name", "unit", "total_qty", "locked"] as const;

const year = z.number().int().min(ITEM_ISSUANCE_YEAR_MIN).max(ITEM_ISSUANCE_YEAR_MAX);
const month = z.number().int().min(1).max(12);
const channelCode = z.string().trim().min(1).max(40);
const reportPeriod = z.object({ year, month }).strict();
const reportChannel = z.object({ code: channelCode, name: z.string() }).strict();
const PERIOD_KEY = /^period_20[2-9][0-9]_([1-9]|1[0-2])$/;

const channelColumn = z.templateLiteral(["channel_", z.string().min(1).max(40)]);
const periodColumn = z.templateLiteral(["period_", z.number().int(), "_", z.number().int()])
  .refine((key) => PERIOD_KEY.test(key), "Invalid report period key");

// Filters of the period tab. No page, take, or visibleColumns: the strict object refuses them.
const periodQuery = z.object({
  start_year: year.optional(),
  start_month: month.optional(),
  end_year: year.optional(),
  end_month: month.optional(),
  channel_code: channelCode.optional(),
  search: z.string().trim().max(100).optional(),
  sortBy: z.enum(ITEM_ISSUANCE_SORT_KEYS).optional(),
  sortOrder: z.enum(["asc", "desc"]).optional(),
}).strict().superRefine((query, ctx) => {
  const { start_year, start_month, end_year, end_month } = query;
  if (start_year === undefined || start_month === undefined || end_year === undefined || end_month === undefined) return;
  if (start_year * 12 + start_month > end_year * 12 + end_month) {
    ctx.addIssue({ code: "custom", path: ["end_year"], message: "End period must not precede start period" });
  }
});

const rekapQuery = z.object({
  year,
  month,
  search: z.string().trim().max(100).optional(),
  sortBy: z.enum(ITEM_ISSUANCE_REKAP_SORT_KEYS).optional(),
  sortOrder: z.enum(["asc", "desc"]).optional(),
}).strict();

const columnKeyOf = (fixed: readonly [string, ...string[]], withPeriods: boolean) =>
  z.union([z.enum(fixed), channelColumn, ...(withPeriods ? [periodColumn] : [])]);

function periodReport<Fixed extends readonly [string, ...string[]]>(fixed: Fixed) {
  const column = columnKeyOf(fixed, true);
  const request = createReportRequestSchema(z.guid(), periodQuery, column);
  const response = ResponseTableReportSchema.safeExtend({
    columns: z.array(z.object({ key: column, label: z.string().min(1).max(150) }).strict()).min(1),
    periods: z.array(reportPeriod).max(960),
    channels: z.array(reportChannel),
  }).superRefine((report, ctx) => {
    const periodKeys = report.periods.map((period) => `period_${period.year}_${period.month}`);
    const channelKeys = report.channels.map((channel) => `channel_${channel.code}`);
    const allowed = new Set<string>([...fixed, ...periodKeys, ...channelKeys]);
    if (new Set(periodKeys).size !== periodKeys.length) ctx.addIssue({ code: "custom", path: ["periods"], message: "Periods must be unique" });
    if (new Set(channelKeys).size !== channelKeys.length) ctx.addIssue({ code: "custom", path: ["channels"], message: "Channels must be unique" });
    report.columns.forEach((entry, index) => {
      if (!allowed.has(entry.key)) ctx.addIssue({ code: "custom", path: ["columns", index, "key"], message: "Unknown issuance report column" });
    });
  });
  return { request, response };
}

function rekapReport<Fixed extends readonly [string, ...string[]]>(fixed: Fixed) {
  const column = columnKeyOf(fixed, false);
  const request = createReportRequestSchema(z.guid(), rekapQuery, column).superRefine((body, ctx) => {
    if (!body.query) ctx.addIssue({ code: "custom", path: ["query"], message: "Rekap requires an explicit year and month" });
  });
  const response = ResponseTableReportSchema.safeExtend({
    columns: z.array(z.object({ key: column, label: z.string().min(1).max(150) }).strict()).min(1),
    year,
    month,
    channels: z.array(reportChannel),
  }).superRefine((report, ctx) => {
    const channelKeys = report.channels.map((channel) => `channel_${channel.code}`);
    const allowed = new Set<string>([...fixed, ...channelKeys]);
    if (new Set(channelKeys).size !== channelKeys.length) ctx.addIssue({ code: "custom", path: ["channels"], message: "Channels must be unique" });
    report.columns.forEach((entry, index) => {
      if (!allowed.has(entry.key)) ctx.addIssue({ code: "custom", path: ["columns", index, "key"], message: "Unknown rekap report column" });
    });
  });
  return { request, response };
}

const fgPeriod = periodReport(ITEM_ISSUANCE_FG_REPORT_COLUMN_KEYS);
const rmPeriod = periodReport(ITEM_ISSUANCE_RM_REPORT_COLUMN_KEYS);
const fgRekap = rekapReport(ITEM_ISSUANCE_FG_REKAP_REPORT_COLUMN_KEYS);
const rmRekap = rekapReport(ITEM_ISSUANCE_RM_REKAP_REPORT_COLUMN_KEYS);

export const RequestItemIssuanceReportFgSchema = fgPeriod.request;
export type RequestItemIssuanceReportFgDTO = z.input<typeof RequestItemIssuanceReportFgSchema>;
export const ResponseItemIssuanceReportFgSchema = fgPeriod.response;
export type ResponseItemIssuanceReportFgDTO = z.infer<typeof ResponseItemIssuanceReportFgSchema>;
export const RequestItemIssuanceReportRmSchema = rmPeriod.request;
export type RequestItemIssuanceReportRmDTO = z.input<typeof RequestItemIssuanceReportRmSchema>;
export const ResponseItemIssuanceReportRmSchema = rmPeriod.response;
export type ResponseItemIssuanceReportRmDTO = z.infer<typeof ResponseItemIssuanceReportRmSchema>;

export const RequestItemIssuanceRekapReportFgSchema = fgRekap.request;
export type RequestItemIssuanceRekapReportFgDTO = z.input<typeof RequestItemIssuanceRekapReportFgSchema>;
export const ResponseItemIssuanceRekapReportFgSchema = fgRekap.response;
export type ResponseItemIssuanceRekapReportFgDTO = z.infer<typeof ResponseItemIssuanceRekapReportFgSchema>;
export const RequestItemIssuanceRekapReportRmSchema = rmRekap.request;
export type RequestItemIssuanceRekapReportRmDTO = z.input<typeof RequestItemIssuanceRekapReportRmSchema>;
export const ResponseItemIssuanceRekapReportRmSchema = rmRekap.response;
export type ResponseItemIssuanceRekapReportRmDTO = z.infer<typeof ResponseItemIssuanceRekapReportRmSchema>;
