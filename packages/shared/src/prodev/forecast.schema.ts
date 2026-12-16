import { z } from "zod";
import { zDate } from "../lib/boundary.js";
import { ForecastModelEnumSchema, ForecastRunModelEnumSchema } from "../enums.js";
import { Decimal18x2Schema } from "../forecast/rm/rm-forecast.numeric.js";
import { prodevItemId, prodevItemRef, prodevMonth, prodevRole, prodevVersion, prodevYear } from "./prodev.fields.js";

// The run uses the MODEL engine only (BR4). Horizon and launch month come from the Projection.
export const RequestProdevRunSchema = z.object({
  model_used: ForecastRunModelEnumSchema.default("AUTO"),
}).strict();
export type RequestProdevRunDTO = z.input<typeof RequestProdevRunSchema>;

export const ResponseProdevRunSchema = z.object({
  member_count: z.number().int().nonnegative(),
  row_count: z.number().int().nonnegative(),
});
export type ResponseProdevRunDTO = z.infer<typeof ResponseProdevRunSchema>;

// Manual final forecast of one member and month. The server keeps base and safety (BR4, BR22).
export const RequestProdevForecastAdjustSchema = z.object({
  item_id: prodevItemId,
  month: prodevMonth,
  year: prodevYear,
  final_forecast: Decimal18x2Schema,
  version: prodevVersion,
}).strict();
export type RequestProdevForecastAdjustDTO = z.input<typeof RequestProdevForecastAdjustSchema>;

const ProdevForecastMonthSchema = z.object({
  year: z.number().int(),
  month: prodevMonth,
  base_forecast: z.number().finite(),
  final_forecast: z.number().finite().nonnegative(),
  safety_quantity: z.number().finite().nonnegative(),
  version: prodevVersion,
  is_adjusted: z.boolean(),
  adjusted_by: z.string().nullable(),
  adjusted_at: zDate.nullable(),
});

// A member without a run has no model and no months.
export const ResponseProdevForecastSchema = z.object({
  members: z.array(z.object({
    ...prodevItemRef,
    role: prodevRole,
    model_used: ForecastModelEnumSchema.nullable(),
    months: z.array(ProdevForecastMonthSchema).max(12),
  })),
});
export type ResponseProdevForecastDTO = z.infer<typeof ResponseProdevForecastSchema>;
