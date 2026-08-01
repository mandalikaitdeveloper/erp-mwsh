import { z } from "zod";

export const ResponseForecastPercentageSchema = z.object({
  year: z.number().int().min(2000).max(2100),
  month: z.number().int().min(1).max(12),
  value: z.number().min(-100).max(999.99).nullable(),
  updated_by: z.string().nullable(),
  updated_at: z.coerce.date().nullable(),
});
export type ResponseForecastPercentageDTO = z.infer<typeof ResponseForecastPercentageSchema>;

const valueSchema = z.object({ month: z.coerce.number().int().min(1).max(12), value: z.coerce.number().min(-100).max(999.99).nullable() });
export const RequestForecastPercentageSchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
  values: z.array(valueSchema).superRefine((values, ctx) => {
    if (new Set(values.map((value) => value.month)).size !== values.length) ctx.addIssue({ code: "custom", message: "Months must be unique" });
  }),
  reason: z.string().trim().max(500).optional(),
});
export type RequestForecastPercentageDTO = z.input<typeof RequestForecastPercentageSchema>;

export const QueryForecastPercentageSchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
});
export type QueryForecastPercentageDTO = z.input<typeof QueryForecastPercentageSchema>;
