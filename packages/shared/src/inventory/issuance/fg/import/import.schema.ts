import { z } from "zod";
import { sanitizeNumber } from "../../../../lib/sanitize-number.js";
import { FG_CODE_SCHEMA } from "../../../fg/fg.schema.js";

export const FG_ISSUANCE_IMPORT_HEADERS = { code: "CODE", qty: "QTY" } as const;

export const FGIssuanceImportRowSchema = z.object({
  [FG_ISSUANCE_IMPORT_HEADERS.code]: FG_CODE_SCHEMA,
  [FG_ISSUANCE_IMPORT_HEADERS.qty]: z.preprocess(
    sanitizeNumber,
    z.coerce.number().int("QTY harus integer").min(0, "QTY harus >= 0"),
  ),
}).strict();
export type FGIssuanceImportRowDTO = z.input<typeof FGIssuanceImportRowSchema>;

export const RequestExecuteFGIssuanceImportSchema = z.object({
  import_id: z.string().guid("Import ID tidak valid"),
  year: z.number().int().min(2020).max(2099),
  month: z.number().int().min(1).max(12),
  channel_code: z.string().trim().min(1).max(40).optional(),
}).strict();
export type RequestExecuteFGIssuanceImportDTO = z.input<typeof RequestExecuteFGIssuanceImportSchema>;

export const QueryFGIssuanceImportSchema = z.object({
  import_id: z.string().guid("Import ID tidak valid").optional(),
}).strict();
export type QueryFGIssuanceImportDTO = z.input<typeof QueryFGIssuanceImportSchema>;

export const ParamFGIssuanceImportSchema = z.object({ import_id: z.string().guid("Import ID tidak valid") });
export type ParamFGIssuanceImportDTO = z.input<typeof ParamFGIssuanceImportSchema>;

export const ResponseFGIssuanceImportRowSchema = z.object({
  code: z.string(),
  qty: z.number().int().nonnegative(),
  errors: z.array(z.string()),
});
export type ResponseFGIssuanceImportRowDTO = z.infer<typeof ResponseFGIssuanceImportRowSchema>;

export const ResponseFGIssuanceImportPreviewSchema = z.object({
  import_id: z.string().guid(),
  total: z.number().int().nonnegative(),
  valid: z.number().int().nonnegative(),
  invalid: z.number().int().nonnegative(),
  created_at: z.number().int(),
  rows: z.array(ResponseFGIssuanceImportRowSchema),
});
export type ResponseFGIssuanceImportPreviewDTO = z.infer<typeof ResponseFGIssuanceImportPreviewSchema>;

export const ResponseEnqueueFGIssuanceImportSchema = z.object({
  import_id: z.string().guid(),
  jobId: z.string(),
  state: z.literal("queued"),
});
export type ResponseEnqueueFGIssuanceImportDTO = z.infer<typeof ResponseEnqueueFGIssuanceImportSchema>;

export const ResponseFGIssuanceImportResultSchema = z.object({
  import_id: z.string().guid(),
  year: z.number().int(),
  month: z.number().int(),
  channel_code: z.string(),
  total: z.number().int().nonnegative(),
  applied: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
  warnings: z.array(z.string()),
});
export type ResponseFGIssuanceImportResultDTO = z.infer<typeof ResponseFGIssuanceImportResultSchema>;

export const ResponseFGIssuanceImportStatusSchema = z.object({
  import_id: z.string().guid(),
  state: z.enum(["waiting", "active", "completed", "failed", "delayed", "unknown"]),
  progress: z.number().int().min(0).max(100),
  result: ResponseFGIssuanceImportResultSchema.optional(),
  failedReason: z.string().optional(),
  attemptsMade: z.number().int().nonnegative().optional(),
});
export type ResponseFGIssuanceImportStatusDTO = z.infer<typeof ResponseFGIssuanceImportStatusSchema>;
