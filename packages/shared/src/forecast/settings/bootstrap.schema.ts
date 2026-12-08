import { z } from "zod";
import {
  FORECAST_GROUP_MEMBERS_MAX,
  RequestForecastGroupMemberSchema,
  ResponseForecastGroupSchema,
  ResponseForecastDiagnosticSchema,
} from "./group.schema.js";

export const RequestForecastBootstrapCandidateSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    members: z
      .array(RequestForecastGroupMemberSchema)
      .max(FORECAST_GROUP_MEMBERS_MAX, `Maksimal ${FORECAST_GROUP_MEMBERS_MAX} anggota per grup forecast`),
  })
  .strict();
export type RequestForecastBootstrapCandidateDTO = z.input<
  typeof RequestForecastBootstrapCandidateSchema
>;

export const RequestForecastBootstrapConfirmSchema = z.object({
  groups: z.array(RequestForecastBootstrapCandidateSchema).min(1),
  reason: z.string().trim().max(500).optional(),
});
export type RequestForecastBootstrapConfirmDTO = z.input<
  typeof RequestForecastBootstrapConfirmSchema
>;

const ResponseForecastBootstrapMemberSchema = RequestForecastGroupMemberSchema.extend({
  sku: z.string().min(1),
  name: z.string(),
});

const ResponseForecastBootstrapCandidateSchema = z.object({
  name: z.string(),
  members: z.array(ResponseForecastBootstrapMemberSchema),
});

export const RequestForecastBootstrapSchema = z.object({
  search: z
    .string()
    .trim()
    .max(100)
    .transform((value) => value || undefined)
    .optional(),
});
export type RequestForecastBootstrapDTO = z.input<
  typeof RequestForecastBootstrapSchema
>;

export const ResponseForecastBootstrapSchema = z.object({
  groups: z.array(ResponseForecastBootstrapCandidateSchema),
  diagnostics: z.array(ResponseForecastDiagnosticSchema),
});
export type ResponseForecastBootstrapDTO = z.infer<
  typeof ResponseForecastBootstrapSchema
>;

export const ResponseForecastBootstrapConfirmSchema = z.object({
  groups: z.array(ResponseForecastGroupSchema),
  diagnostics: z.array(ResponseForecastDiagnosticSchema),
});
export type ResponseForecastBootstrapConfirmDTO = z.infer<
  typeof ResponseForecastBootstrapConfirmSchema
>;
