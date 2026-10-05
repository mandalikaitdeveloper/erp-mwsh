import { z } from "zod";
import { zDate, zQueryNumber } from "../../lib/boundary.js";

// Single source for the year bounds enforced by the percentage schemas and
// consumed by the frontend year navigation guard.
export const FORECAST_PERCENTAGE_YEAR_MIN = 2000;
export const FORECAST_PERCENTAGE_YEAR_MAX = 2100;

export const ResponseForecastPercentageSchema = z.object({
  year: z.number().int().min(FORECAST_PERCENTAGE_YEAR_MIN).max(FORECAST_PERCENTAGE_YEAR_MAX),
  month: z.number().int().min(1).max(12),
  value: z.number().min(-100).max(999.99).nullable(),
  updated_by: z.string().nullable(),
  updated_at: zDate.nullable(),
});
export type ResponseForecastPercentageDTO = z.infer<typeof ResponseForecastPercentageSchema>;

const valueSchema = z.object({
  month: z.number().int().min(1).max(12),
  value: z.number().finite().min(-100).max(999.99)
    .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-8, {
      message: "Growth maksimal 2 angka desimal",
    }).nullable(),
});
export const RequestForecastPercentageSchema = z.object({
  year: z.number().int().min(FORECAST_PERCENTAGE_YEAR_MIN).max(FORECAST_PERCENTAGE_YEAR_MAX),
  values: z.array(valueSchema).superRefine((values, ctx) => {
    if (new Set(values.map((value) => value.month)).size !== values.length) ctx.addIssue({ code: "custom", message: "Bulan tidak boleh duplikat" });
  }),
  reason: z.string().trim().max(500).optional(),
});
export type RequestForecastPercentageDTO = z.input<typeof RequestForecastPercentageSchema>;

export const QueryForecastPercentageSchema = z.object({
  year: zQueryNumber.pipe(z.number().int().min(FORECAST_PERCENTAGE_YEAR_MIN).max(FORECAST_PERCENTAGE_YEAR_MAX)),
});
export type QueryForecastPercentageDTO = z.infer<typeof QueryForecastPercentageSchema>;
