import { createReportRequestSchema, ResponseTableReportSchema } from "../../report/report.schema.js";
import { z } from "zod";
import {
  ForecastMethodEnumSchema,
  ForecastAutoMetricEnumSchema,
  ForecastRoleEnumSchema,
  ForecastHistoryActionEnumSchema,
  ForecastHistoryEntityEnumSchema,
} from "../../enums.js";
import { zDate, zQueryNumber } from "../../lib/boundary.js";

const calendarDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal harus format YYYY-MM-DD")
  .refine((value) => {
    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(Date.UTC(year!, month! - 1, day!));
    return date.getUTCFullYear() === year && date.getUTCMonth() + 1 === month && date.getUTCDate() === day;
  }, "Tanggal kalender tidak valid");

const settingsSnapshotSchema = z.object({
  kind: z.literal("SETTINGS"),
  forecast_method: ForecastMethodEnumSchema,
  use_lead_time: z.boolean(),
  sales_history_months: z.number().int().min(1).max(12),
  safety_window_months: z.number().int().min(1).max(12),
  fg_forecast_active: z.boolean(),
  auto_selection_metric: ForecastAutoMetricEnumSchema,
  auto_mape_threshold: z.number().min(0).max(999.99).nullable(),
});

const groupMemberSnapshotSchema = z.object({
  fg_slug: z.string().min(1).max(150),
  fg_code: z.string().min(1).max(100).nullable().optional(),
  fg_name: z.string().min(1).max(200).nullable().optional(),
  role: ForecastRoleEnumSchema.nullable(),
  mirror_source_fg_slug: z.string().min(1).max(150).nullable(),
  reference_distribution_percentage: z.number().min(0).max(200).nullable(),
  distribution_percentage: z.number().min(0).max(200),
  safety_percentage: z.number().min(0).max(200).optional().transform((value) => value ?? 0),
});

const groupSnapshotSchema = z.object({
  kind: z.literal("GROUP"),
  name: z.string().min(1).max(100),
  version: z.number().int().positive(),
  members: z.array(groupMemberSnapshotSchema),
});

const percentageEntrySchema = z.object({
  year: z.number().int().min(2000).max(2100),
  month: z.number().int().min(1).max(12),
  value: z.number().min(-100).max(999.99).nullable(),
});

const percentageSnapshotSchema = z.object({
  kind: z.literal("PERCENTAGE"),
  entries: z.array(percentageEntrySchema),
});

const bootstrapGroupSchema = z.object({
  name: z.string().min(1).max(100),
  members: z.array(groupMemberSnapshotSchema),
});

const bootstrapSnapshotSchema = z.object({
  kind: z.literal("BOOTSTRAP"),
  groups: z.array(bootstrapGroupSchema),
});

export const ForecastConfigSnapshotSchema = z.discriminatedUnion("kind", [
  settingsSnapshotSchema,
  groupSnapshotSchema,
  percentageSnapshotSchema,
  bootstrapSnapshotSchema,
]);
export type ForecastConfigSnapshotDTO = z.infer<typeof ForecastConfigSnapshotSchema>;

export const ResponseForecastHistorySchema = z.object({
  id: z.number().int().positive(),
  entity_type: ForecastHistoryEntityEnumSchema,
  entity_id: z.string().nullable(),
  action: ForecastHistoryActionEnumSchema,
  before: ForecastConfigSnapshotSchema.nullable(),
  after: ForecastConfigSnapshotSchema.nullable(),
  group_id: z.guid().nullable(),
  actor_email: z.string(),
  reason: z.string().nullable(),
  created_at: zDate,
});
export type ResponseForecastHistoryDTO = z.infer<typeof ResponseForecastHistorySchema>;

export const QueryForecastHistorySchema = z
  .object({
    entity_type: ForecastHistoryEntityEnumSchema.optional(),
    action: ForecastHistoryActionEnumSchema.optional(),
    group_id: z.guid().optional(),
    actor: z.string().trim().max(150).optional(),
    start_date: calendarDateSchema.optional(),
    end_date: calendarDateSchema.optional(),
    page: zQueryNumber.pipe(z.number().int().min(1)).default(1),
    take: zQueryNumber.pipe(z.number().int().min(1).max(100)).default(25),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.start_date && value.end_date && value.start_date > value.end_date) {
      ctx.addIssue({ code: "custom", message: "start_date tidak boleh setelah end_date" });
    }
  });
export type QueryForecastHistoryDTO = z.infer<typeof QueryForecastHistorySchema>;

export const RequestForecastHistoryClearSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("olderThan"), days: z.number().int().min(1, "days minimal 1") }),
  z.object({ mode: z.literal("all") }),
]);
export type RequestForecastHistoryClearDTO = z.input<typeof RequestForecastHistoryClearSchema>;

export const FORECAST_HISTORY_REPORT_COLUMN_KEYS = ["entity_type", "action", "actor_email", "reason", "created_at", "summary"] as const;
const historyReportColumn = z.enum(FORECAST_HISTORY_REPORT_COLUMN_KEYS);
const historyReportQuery = z.object({
  entity_type: QueryForecastHistorySchema.shape.entity_type,
  action: QueryForecastHistorySchema.shape.action,
  group_id: QueryForecastHistorySchema.shape.group_id,
  actor: QueryForecastHistorySchema.shape.actor,
  start_date: calendarDateSchema.optional(),
  end_date: calendarDateSchema.optional(),
}).strict().superRefine((query, context) => {
  if (query.start_date && query.end_date && query.start_date > query.end_date) context.addIssue({ code: "custom", path: ["end_date"], message: "start_date tidak boleh setelah end_date" });
});
export const RequestForecastHistoryReportSchema = createReportRequestSchema(z.number().int().positive(), historyReportQuery, historyReportColumn);
export type RequestForecastHistoryReportDTO = z.input<typeof RequestForecastHistoryReportSchema>;
export const ResponseForecastHistoryReportSchema = ResponseTableReportSchema.safeExtend({
  columns: z.array(z.object({ key: historyReportColumn, label: z.string().min(1).max(150) }).strict()).min(1),
});
export type ResponseForecastHistoryReportDTO = z.infer<typeof ResponseForecastHistoryReportSchema>;
