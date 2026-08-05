import { z } from "zod";
import {
  RequestForecastGroupMemberSchema,
  ResponseForecastGroupSchema,
  ResponseForecastDiagnosticSchema,
} from "./group.schema.js";

export const RequestForecastBootstrapCandidateSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    is_others: z.boolean(),
    members: z.array(RequestForecastGroupMemberSchema),
  })
  .strict();
export type RequestForecastBootstrapCandidateDTO = z.input<
  typeof RequestForecastBootstrapCandidateSchema
>;

const ResponseForecastBootstrapMemberSchema = RequestForecastGroupMemberSchema.extend({
  fg_code: z.string().nullable(),
  fg_name: z.string(),
});

const ResponseForecastBootstrapCandidateSchema = z.object({
  name: z.string(),
  is_others: z.boolean(),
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
