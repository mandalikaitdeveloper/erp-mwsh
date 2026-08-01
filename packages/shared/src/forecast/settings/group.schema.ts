import { z } from "zod";
import { ForecastRoleEnumSchema, ForecastDiagnosticCodeEnumSchema, ForecastDiagnosticSeverityEnumSchema } from "../../enums.js";

const memberSchema = z.object({
  fg_slug: z.string().trim().min(1).max(150),
  role: ForecastRoleEnumSchema.nullable(),
  mirror_source_fg_slug: z.string().trim().min(1).max(150).nullable(),
  reference_distribution_percentage: z.coerce.number().min(0).max(100).nullable(),
  distribution_percentage: z.coerce.number().min(0).max(100),
});
export const RequestForecastGroupSchema = z.object({
  name: z.string().trim().min(1).max(150),
  is_others: z.boolean(),
  version: z.number().int().positive().optional(),
  members: z.array(memberSchema),
  reason: z.string().trim().max(500).optional(),
});
export type RequestForecastGroupDTO = z.input<typeof RequestForecastGroupSchema>;

export const ResponseForecastDiagnosticSchema = z.object({
  code: ForecastDiagnosticCodeEnumSchema,
  severity: ForecastDiagnosticSeverityEnumSchema,
  fg_slug: z.string().nullable(),
  field: z.string().nullable(),
  details: z.string(),
});
export type ResponseForecastDiagnosticDTO = z.infer<typeof ResponseForecastDiagnosticSchema>;

export const ResponseForecastGroupSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  is_others: z.boolean(),
  version: z.number().int().positive(),
  members: z.array(memberSchema.extend({
    fg_code: z.string(),
    fg_name: z.string(),
    is_forecast_eligible: z.boolean(),
  })),
  diagnostics: z.array(ResponseForecastDiagnosticSchema),
  totals: z.object({ edar: z.number(), acuan: z.number() }),
  created_at: z.coerce.date(),
  updated_at: z.coerce.date(),
});
export type ResponseForecastGroupDTO = z.infer<typeof ResponseForecastGroupSchema>;

export const QueryForecastGroupsSchema = z.object({
  search: z.string().trim().max(100).transform((value) => value || undefined).optional(),
  page: z.coerce.number().int().min(1).default(1),
  take: z.coerce.number().int().min(1).max(100).default(25),
});
export type QueryForecastGroupsDTO = z.input<typeof QueryForecastGroupsSchema>;

export const ParamForecastGroupSchema = z.object({ id: z.string().trim().min(1) });
export type ParamForecastGroupDTO = z.input<typeof ParamForecastGroupSchema>;

export const RequestForecastBootstrapSchema = z.object({ search: z.string().trim().max(100).optional() });
export type RequestForecastBootstrapDTO = z.input<typeof RequestForecastBootstrapSchema>;
export const ResponseForecastBootstrapSchema = z.object({ groups: z.array(ResponseForecastGroupSchema), diagnostics: z.array(ResponseForecastDiagnosticSchema) });
export type ResponseForecastBootstrapDTO = z.infer<typeof ResponseForecastBootstrapSchema>;
