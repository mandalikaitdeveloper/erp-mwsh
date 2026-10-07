import { z } from "zod";
import {
  ForecastAutoMetricEnumSchema,
  ForecastMethodEnumSchema,
} from "../../enums.js";
import { zDate } from "../../lib/boundary.js";

/**
 * Leaf archive scope/state/source types. This file must not import any existing
 * FG/RM response schema so that `forecast.schema.ts` / `rm-forecast.schema.ts`
 * can embed the history metadata without creating a runtime import cycle.
 */

export const ForecastArchiveScopeSchema = z.enum(["FG_GENERAL", "FG_OTHERS", "RM"]);
export type ForecastArchiveScopeDTO = z.infer<typeof ForecastArchiveScopeSchema>;

export const ForecastHistoryStateSchema = z.enum(["LIVE", "COMPLETE", "LEGACY_INCOMPLETE"]);
export type ForecastHistoryStateDTO = z.infer<typeof ForecastHistoryStateSchema>;

export const ForecastHistorySourceSchema = z.enum([
  "FG_MODEL",
  "FG_PERCENTAGE",
  "FG_MIXED",
  "FG_BOM",
  "RM_ENGINE",
]);
export type ForecastHistorySourceDTO = z.infer<typeof ForecastHistorySourceSchema>;

export const ForecastHistoryClassificationBasisSchema = z.enum([
  "CURRENT_MASTER_AT_MIGRATION",
]);
export type ForecastHistoryClassificationBasisDTO = z.infer<
  typeof ForecastHistoryClassificationBasisSchema
>;

export const ForecastHistoryPeriodSchema = z.object({
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2000).max(2100),
});
export type ForecastHistoryPeriodDTO = z.infer<typeof ForecastHistoryPeriodSchema>;

export const ForecastHistoryCapturedSettingsSchema = z.object({
  forecast_method: ForecastMethodEnumSchema.nullable(),
  use_lead_time: z.boolean().nullable(),
  sales_history_months: z.number().int().min(1).max(24).nullable(),
  safety_window_months: z.number().int().min(1).max(24).nullable(),
  auto_selection_metric: ForecastAutoMetricEnumSchema.nullable(),
  auto_mape_threshold: z.number().finite().nullable(),
  use_size_calc_default: z.boolean().nullable(),
  fg_forecast_active: z.boolean().nullable(),
});
export type ForecastHistoryCapturedSettingsDTO = z.infer<
  typeof ForecastHistoryCapturedSettingsSchema
>;

export const ForecastHistoryGrowthSchema = ForecastHistoryPeriodSchema.extend({
  value: z.number().finite(),
});
export type ForecastHistoryGrowthDTO = z.infer<typeof ForecastHistoryGrowthSchema>;

const periodAnchor = {
  scope: ForecastArchiveScopeSchema,
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2000).max(2100),
};

export const ForecastHistoryLiveContextSchema = z.object({
  state: z.literal("LIVE"),
  ...periodAnchor,
});
export type ForecastHistoryLiveContextDTO = z.infer<typeof ForecastHistoryLiveContextSchema>;

export const ForecastHistoryCompleteContextSchema = z.object({
  state: z.literal("COMPLETE"),
  ...periodAnchor,
  archive_id: z.guid(),
  horizon: z.number().int().min(1).max(12),
  po_months: z.number().int().min(1).max(12).nullable(),
  source: ForecastHistorySourceSchema,
  captured_settings: ForecastHistoryCapturedSettingsSchema,
  growth: z.array(ForecastHistoryGrowthSchema).max(12),
  finalized_at: zDate,
  finalized_by: z.string().min(1).max(100),
  schema_version: z.number().int().min(1),
  calculation_version: z.string().min(1).max(50),
});
export type ForecastHistoryCompleteContextDTO = z.infer<
  typeof ForecastHistoryCompleteContextSchema
>;

export const ForecastHistoryLegacyContextSchema = z.object({
  state: z.literal("LEGACY_INCOMPLETE"),
  ...periodAnchor,
  archive_id: z.guid(),
  horizon: z.null(),
  po_months: z.null(),
  source: z.null(),
  captured_settings: z.null(),
  growth: z.null(),
  finalized_at: z.null(),
  finalized_by: z.null(),
  schema_version: z.literal(0),
  calculation_version: z.null(),
  classification_basis: ForecastHistoryClassificationBasisSchema,
});
export type ForecastHistoryLegacyContextDTO = z.infer<
  typeof ForecastHistoryLegacyContextSchema
>;

export const ForecastHistoryContextSchema = z.discriminatedUnion("state", [
  ForecastHistoryLiveContextSchema,
  ForecastHistoryCompleteContextSchema,
  ForecastHistoryLegacyContextSchema,
]);
export type ForecastHistoryContextDTO = z.infer<typeof ForecastHistoryContextSchema>;

/** Optional `history` metadata embedded in existing FG/RM list/detail responses. */
export const ForecastHistoryMetadataSchema = ForecastHistoryContextSchema;
export type ForecastHistoryMetadataDTO = ForecastHistoryContextDTO;
