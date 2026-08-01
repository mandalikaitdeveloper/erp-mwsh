import { z } from "zod";
import { ForecastHistoryActionEnumSchema, ForecastHistoryEntityEnumSchema } from "../../enums.js";

export const ResponseForecastHistorySchema = z.object({
  id: z.string().min(1),
  entity_type: ForecastHistoryEntityEnumSchema,
  entity_id: z.string().nullable(),
  action: ForecastHistoryActionEnumSchema,
  before: z.record(z.string(), z.json()).nullable(),
  after: z.record(z.string(), z.json()).nullable(),
  group_id: z.string().nullable(),
  actor_email: z.string(),
  reason: z.string().nullable(),
  created_at: z.coerce.date(),
});
export type ResponseForecastHistoryDTO = z.infer<typeof ResponseForecastHistorySchema>;
export const QueryForecastSettingsHistorySchema = z.object({
  search: z.string().trim().max(100).transform((value) => value || undefined).optional(),
  entity_type: ForecastHistoryEntityEnumSchema.optional(),
  action: ForecastHistoryActionEnumSchema.optional(),
  group_id: z.string().trim().min(1).optional(),
  actor: z.string().trim().max(150).optional(),
  start_date: z.coerce.date().optional(),
  end_date: z.coerce.date().optional(),
  page: z.coerce.number().int().min(1).default(1),
  take: z.coerce.number().int().min(1).max(100).default(25),
});
export type QueryForecastSettingsHistoryDTO = z.input<typeof QueryForecastSettingsHistorySchema>;
