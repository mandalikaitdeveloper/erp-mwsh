import { z } from "zod";
import {
  ForecastMethodEnumSchema,
  ForecastAutoMetricEnumSchema,
  ForecastRoleEnumSchema,
  ForecastHistoryActionEnumSchema,
  ForecastHistoryEntityEnumSchema,
} from "../../enums.js";
import { zDate, zQueryNumber, withListWindow, zListTake } from "../../lib/boundary.js";
import { WarehouseSafetySchema } from "./settings.schema.js";
import { ForecastMemberPercentageSchema } from "./group.schema.js";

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
  // Optional: snapshots written before the Outlet service level existed.
  outlet_service_level: z.number().optional(),
  // Optional: snapshots written before Safety Stock Gudang existed read as 0.
  warehouse_safety_stock_percentage: z.number().optional(),
  // Optional: snapshots written before the warehouse safety scopes existed.
  warehouse_safety: WarehouseSafetySchema.optional(),
  auto_selection_metric: ForecastAutoMetricEnumSchema,
  auto_mape_threshold: z.number().min(0).max(999.99).nullable(),
  // Optional: snapshots written before the auto switch margin existed (AC26).
  auto_switch_margin: z.number().min(0).max(100).optional(),
});

const groupMemberSnapshotValues = {
  role: ForecastRoleEnumSchema.nullable(),
  reference_distribution_percentage: ForecastMemberPercentageSchema.nullable(),
  distribution_percentage: ForecastMemberPercentageSchema,
  safety_percentage: ForecastMemberPercentageSchema.optional().transform((value) => value ?? 0),
};

// New snapshots name the FG item (S8). Snapshots written before S8 keep the old FG shape and still parse (api.md → Settings).
const itemMemberSnapshotSchema = z.object({
  item_id: z.guid(),
  sku: z.string().min(1).max(100),
  name: z.string().min(1).max(255),
  ...groupMemberSnapshotValues,
});
const legacyFgMemberSnapshotSchema = z.object({
  fg_slug: z.string().min(1).max(150),
  fg_code: z.string().min(1).max(100).nullable().optional(),
  fg_name: z.string().min(1).max(200).nullable().optional(),
  ...groupMemberSnapshotValues,
});
const groupMemberSnapshotSchema = z.union([itemMemberSnapshotSchema, legacyFgMemberSnapshotSchema]);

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

export const QueryForecastHistorySchema = withListWindow(
  z
    .object({
      entity_type: ForecastHistoryEntityEnumSchema.optional(),
      action: ForecastHistoryActionEnumSchema.optional(),
      group_id: z.guid().optional(),
      actor: z.string().trim().max(150).optional(),
      start_date: calendarDateSchema.optional(),
      end_date: calendarDateSchema.optional(),
      page: zQueryNumber.pipe(z.number().int().min(1)).default(1),
      take: zListTake,
    })
    .strict()
    .superRefine((value, ctx) => {
      if (value.start_date && value.end_date && value.start_date > value.end_date) {
        ctx.addIssue({ code: "custom", message: "start_date tidak boleh setelah end_date" });
      }
    })
);
export type QueryForecastHistoryDTO = z.infer<typeof QueryForecastHistorySchema>;

export const RequestForecastHistoryClearSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("olderThan"), days: z.number().int().min(1, "days minimal 1") }),
  z.object({ mode: z.literal("all") }),
]);
export type RequestForecastHistoryClearDTO = z.input<typeof RequestForecastHistoryClearSchema>;
