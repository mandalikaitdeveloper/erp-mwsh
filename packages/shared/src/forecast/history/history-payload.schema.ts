import { z } from "zod";
import {
  ForecastModelEnumSchema,
  ForecastStatusEnumSchema,
  ForecastTrendEnumSchema,
} from "../../enums.js";
import { zDate } from "../../lib/boundary.js";
import { ResponseForecastSchema } from "../forecast.schema.js";
import { ResponseForecastRmOpenPoSchema, ResponseForecastRmSchema, RMWorkOrderStatusSchema } from "../rm/rm-forecast.schema.js";
import {
  ForecastHistoryCapturedSettingsSchema,
  ForecastHistoryClassificationBasisSchema,
  ForecastHistorySourceSchema,
} from "./history-meta.schema.js";

/**
 * Typed stored FG/RM payload plus calculation provenance. Complete payloads
 * reuse the live response schemas; legacy payloads carry only provable
 * persisted facts with explicit nulls for unknown context.
 */

export const ForecastArchiveRawForecastSchema = z.object({
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2000).max(2100),
  base_forecast: z.number().finite(),
  final_forecast: z.number().finite(),
  need_produce: z.number().finite(),
  system_ratio: z.number().finite().nullable(),
  additional_ratio: z.number().finite().nullable(),
  trend: ForecastTrendEnumSchema,
  model_used: ForecastModelEnumSchema,
  status: ForecastStatusEnumSchema,
  is_actionable: z.boolean(),
});
export type ForecastArchiveRawForecastDTO = z.infer<typeof ForecastArchiveRawForecastSchema>;

export const ForecastArchiveStockSnapshotSchema = z.object({
  current_stock: z.number().finite(),
  net_stock: z.number().finite().nullable(),
  available_stock: z.number().finite().nullable(),
  open_po_quantity: z.number().finite().nonnegative().nullable(),
});
export type ForecastArchiveStockSnapshotDTO = z.infer<typeof ForecastArchiveStockSnapshotSchema>;

export const ForecastArchiveSalesPeriodSchema = z.object({
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2000).max(2100),
  actual_sales: z.number().finite(),
});
export type ForecastArchiveSalesPeriodDTO = z.infer<typeof ForecastArchiveSalesPeriodSchema>;

export const ForecastArchiveRecipeLineSchema = z.object({
  fg_id: z.string().min(1).max(36).optional(),
  fg_slug: z.string().min(1).max(255).nullable().optional(),
  use_size_calc: z.boolean().optional(),
  monthly: z.array(z.object({
    month: z.number().int().min(1).max(12),
    year: z.number().int().min(2000).max(2100),
    net_quantity: z.number().finite(),
    rm_need: z.number().finite(),
  })).max(12).optional(),
  safety_stock: z.number().finite().nonnegative().optional(),
  rm_id: z.string().min(1).max(36),
  rm_slug: z.string().min(1).max(255).nullable(),
  rm_code: z.string().max(100).nullable(),
  rm_name: z.string().max(255).nullable(),
  quantity: z.number().finite().nonnegative(),
  size_factor: z.number().finite().nullable(),
});
export type ForecastArchiveRecipeLineDTO = z.infer<typeof ForecastArchiveRecipeLineSchema>;

export const ForecastArchiveRmContributionSchema = z.object({
  month: z.number().int().min(1).max(12).optional(),
  year: z.number().int().min(2000).max(2100).optional(),
  safety_stock: z.number().finite().nonnegative().optional(),
  fg_id: z.string().min(1).max(36),
  fg_slug: z.string().min(1).max(255).nullable(),
  fg_name: z.string().max(255).nullable(),
  net_quantity: z.number().finite(),
  rm_need: z.number().finite(),
});
export type ForecastArchiveRmContributionDTO = z.infer<
  typeof ForecastArchiveRmContributionSchema
>;

export const ForecastArchiveWorkOrderSchema = z.object({
  status: RMWorkOrderStatusSchema,
  quantity: z.number().finite().nonnegative(),
  hidden: z.boolean(),
});
export type ForecastArchiveWorkOrderDTO = z.infer<typeof ForecastArchiveWorkOrderSchema>;

export const ForecastArchiveRowParametersSchema = z.object({
  z_value: z.number().finite().nullable(),
  total_need_horizon: z.number().int().min(1).max(12).nullable(),
  safety_percentage: z.number().finite().nonnegative().nullable(),
  lead_time: z.number().int().nonnegative().nullable(),
  moq: z.number().finite().nonnegative().nullable(),
});
export type ForecastArchiveRowParametersDTO = z.infer<
  typeof ForecastArchiveRowParametersSchema
>;

export const ForecastArchiveProvenanceSchema = z.object({
  legacy: z.boolean().optional(),
  classification_basis: ForecastHistoryClassificationBasisSchema.optional(),
  unavailable: z.array(z.string().max(50)).max(20).optional(),
  source: ForecastHistorySourceSchema.optional(),
  captured_at: zDate.optional(),
  settings: ForecastHistoryCapturedSettingsSchema.optional(),
  raw_forecast: ForecastArchiveRawForecastSchema.optional(),
  stock: ForecastArchiveStockSnapshotSchema.optional(),
  sales_history: z.array(ForecastArchiveSalesPeriodSchema).max(24).optional(),
  recipe_lines: z.array(ForecastArchiveRecipeLineSchema).max(1000).optional(),
  rm_contributions: z.array(ForecastArchiveRmContributionSchema).max(1000).optional(),
  po_details: z.array(ResponseForecastRmOpenPoSchema.extend({
    original_ordered_qty: z.number().finite().nonnegative().optional(),
    cancelled_qty: z.number().finite().nonnegative().optional(),
    net_missing_qty: z.number().finite().optional(),
  })).max(1000).optional(),
  work_order: ForecastArchiveWorkOrderSchema.nullable().optional(),
  row_parameters: ForecastArchiveRowParametersSchema.optional(),
});
export type ForecastArchiveProvenanceDTO = z.infer<typeof ForecastArchiveProvenanceSchema>;

const legacyFgFields = {
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2000).max(2100),
  base_forecast: z.number().finite(),
  final_forecast: z.number().finite(),
  need_produce: z.number().finite(),
  system_ratio: z.number().finite().nullable(),
  additional_ratio: z.number().finite().nullable(),
  trend: ForecastTrendEnumSchema,
  model_used: ForecastModelEnumSchema,
  is_actionable: z.boolean(),
  safety_stock_quantity: z.number().finite().nullable(),
  safety_stock_ratio: z.number().finite().nullable(),
  mean_absolute_error: z.number().finite().nullable(),
};

export const ForecastArchiveLegacyFgPayloadSchema = z.object({
  kind: z.literal("LEGACY_FG"),
  ...legacyFgFields,
  safety_percentage_snapshot: z.number().finite().nullable(),
  distribution_percentage_snapshot: z.number().finite().nullable(),
  reference_distribution_percentage_snapshot: z.number().finite().nullable(),
});
export type ForecastArchiveLegacyFgPayloadDTO = z.infer<
  typeof ForecastArchiveLegacyFgPayloadSchema
>;

export const ForecastArchiveLegacyRmPayloadSchema = z.object({
  kind: z.literal("LEGACY_RM"),
  ...legacyFgFields,
});
export type ForecastArchiveLegacyRmPayloadDTO = z.infer<
  typeof ForecastArchiveLegacyRmPayloadSchema
>;

export const ForecastArchiveFgPayloadSchema = z.object({
  kind: z.literal("FG"),
  forecast: ResponseForecastSchema,
});
export type ForecastArchiveFgPayloadDTO = z.infer<typeof ForecastArchiveFgPayloadSchema>;

export const ForecastArchiveRmPayloadSchema = z.object({
  kind: z.literal("RM"),
  forecast: ResponseForecastRmSchema,
});
export type ForecastArchiveRmPayloadDTO = z.infer<typeof ForecastArchiveRmPayloadSchema>;

export const ForecastArchivePayloadSchema = z.discriminatedUnion("kind", [
  ForecastArchiveFgPayloadSchema,
  ForecastArchiveRmPayloadSchema,
  ForecastArchiveLegacyFgPayloadSchema,
  ForecastArchiveLegacyRmPayloadSchema,
]);
export type ForecastArchivePayloadDTO = z.infer<typeof ForecastArchivePayloadSchema>;

export const FORECAST_ARCHIVE_PAYLOAD_SCOPE = {
  FG: ["FG_GENERAL", "FG_OTHERS"],
  LEGACY_FG: ["FG_GENERAL", "FG_OTHERS"],
  RM: ["RM"],
  LEGACY_RM: ["RM"],
} as const satisfies Record<
  ForecastArchivePayloadDTO["kind"],
  readonly ("FG_GENERAL" | "FG_OTHERS" | "RM")[]
>;

/** True when a stored payload kind is allowed for the owning archive scope. */
export const isForecastArchivePayloadCompatible = (
  kind: ForecastArchivePayloadDTO["kind"],
  scope: (typeof FORECAST_ARCHIVE_PAYLOAD_SCOPE)[keyof typeof FORECAST_ARCHIVE_PAYLOAD_SCOPE][number],
): boolean => (FORECAST_ARCHIVE_PAYLOAD_SCOPE[kind] as readonly string[]).includes(scope);
