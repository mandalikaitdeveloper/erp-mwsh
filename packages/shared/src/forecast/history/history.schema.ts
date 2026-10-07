import { z } from "zod";
import { ForecastExportModeEnumSchema } from "../../enums.js";
import { zDate, zQueryNumber } from "../../lib/boundary.js";
import { RmPlanningGroupSchema, RmPlanningVisibilitySchema } from "../rm/rm-planning.schema.js";
import {
  ForecastArchiveScopeSchema,
  ForecastHistoryContextSchema,
  ForecastHistorySourceSchema,
  ForecastHistoryStateSchema,
  type ForecastHistoryContextDTO,
} from "./history-meta.schema.js";
import {
  ForecastArchivePayloadSchema,
  ForecastArchiveProvenanceSchema,
  isForecastArchivePayloadCompatible,
} from "./history-payload.schema.js";

// Single shared entry point: re-export the leaf metadata and payload contracts
// so consumers (BE re-export, FE services) import one module.
export * from "./history-meta.schema.js";
export * from "./history-payload.schema.js";

// RequestForecastHistorySchema/DTO: finalize capture request. Scope is bound by
// each finalize route; the client cannot escalate scope through the body.
export const RequestForecastHistorySchema = z.object({
  scope: ForecastArchiveScopeSchema,
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2000).max(2100),
  horizon: z.number().int().min(1).max(12),
  po_months: z.number().int().min(1).max(12).optional(),
});
export type RequestForecastHistoryDTO = z.input<typeof RequestForecastHistorySchema>;

export const QueryForecastHistorySchema = z.object({
  scope: ForecastArchiveScopeSchema.optional(),
  year: zQueryNumber.pipe(z.number().int().min(2000).max(2100)).optional(),
  month: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
  search: z
    .string()
    .trim()
    .max(100)
    .transform((value) => value || undefined)
    .optional(),
  group: RmPlanningGroupSchema.optional(),
  visibility: RmPlanningVisibilitySchema.optional(),
  sortBy: z.enum(["code", "need_produce"]).optional(),
  sortOrder: z.enum(["asc", "desc"]).optional(),
  page: zQueryNumber.pipe(z.number().int().positive()).optional(),
  take: zQueryNumber.pipe(z.number().int().positive().max(500)).optional(),
  export_mode: ForecastExportModeEnumSchema.optional(),
  export_columns: z.string().max(2000).optional(),
});
export type QueryForecastHistoryDTO = z.infer<typeof QueryForecastHistorySchema>;

export const ParamForecastHistorySchema = z.object({
  archive_id: z.guid(),
  entity_key: z.guid().optional(),
});
export type ParamForecastHistoryDTO = z.infer<typeof ParamForecastHistorySchema>;

export const ResponseForecastHistorySchema = ForecastHistoryContextSchema;
export type ResponseForecastHistoryDTO = ForecastHistoryContextDTO;

export const ForecastHistoryIndexItemSchema = z.object({
  archive_id: z.guid(),
  scope: ForecastArchiveScopeSchema,
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2000).max(2100),
  state: ForecastHistoryStateSchema,
  completeness: z.enum(["COMPLETE", "LEGACY_INCOMPLETE"]),
  horizon: z.number().int().min(1).max(12).nullable(),
  po_months: z.number().int().min(1).max(12).nullable(),
  source: ForecastHistorySourceSchema.nullable(),
  finalized_at: zDate.nullable(),
  finalized_by: z.string().max(100).nullable(),
  row_count: z.number().int().nonnegative(),
  total_need: z.number().finite().nullable(),
});
export type ForecastHistoryIndexItemDTO = z.infer<typeof ForecastHistoryIndexItemSchema>;

export const ForecastHistoryStoredRowSchema = z
  .object({
    scope: ForecastArchiveScopeSchema,
    entity_key: z.string().min(1).max(36),
    slug: z.string().max(255).nullable(),
    code: z.string().max(100).nullable(),
    name: z.string().max(255).nullable(),
    supplier_group: RmPlanningGroupSchema.nullable(),
    hidden: z.boolean(),
    ordinal: z.number().int().nonnegative(),
    need_quantity: z.number().finite().nullable(),
    payload: ForecastArchivePayloadSchema,
    provenance: ForecastArchiveProvenanceSchema,
  })
  .superRefine((row, ctx) => {
    if (!isForecastArchivePayloadCompatible(row.payload.kind, row.scope)) {
      ctx.addIssue({
        code: "custom",
        path: ["payload", "kind"],
        message: "Jenis payload tidak sesuai scope arsip",
      });
    }
  });
export type ForecastHistoryStoredRowDTO = z.infer<typeof ForecastHistoryStoredRowSchema>;

const paginatedFields = {
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  take: z.number().int().positive(),
};

export const ResponseForecastHistoryListSchema = z.object({
  items: z.array(ForecastHistoryIndexItemSchema),
  ...paginatedFields,
  query: QueryForecastHistorySchema,
});
export type ResponseForecastHistoryListDTO = z.infer<
  typeof ResponseForecastHistoryListSchema
>;

export const ResponseForecastHistoryRowsSchema = z.object({
  context: ForecastHistoryContextSchema,
  items: z.array(ForecastHistoryStoredRowSchema),
  ...paginatedFields,
  query: QueryForecastHistorySchema,
});
export type ResponseForecastHistoryRowsDTO = z.infer<
  typeof ResponseForecastHistoryRowsSchema
>;

export const ResponseForecastHistoryRowSchema = z.object({
  context: ForecastHistoryContextSchema,
  row: ForecastHistoryStoredRowSchema,
});
export type ResponseForecastHistoryRowDTO = z.infer<
  typeof ResponseForecastHistoryRowSchema
>;
