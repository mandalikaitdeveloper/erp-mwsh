import { z } from "zod";
import { sanitizeNumber } from "../../../../lib/sanitize-number.js";
import { RMIssuanceQtySchema } from "../quantity.schema.js";

export const RM_ISSUANCE_IMPORT_HEADERS = { barcode: "BARCODE", qty: "QTY" } as const;

export const RMIssuanceImportRowSchema = z.object({
  [RM_ISSUANCE_IMPORT_HEADERS.barcode]: z.string()
    .refine((value) => !/^[\t\r]/.test(value), "BARCODE tidak boleh diawali tab atau CR")
    .trim()
    .min(1, "BARCODE wajib diisi")
    .max(50)
    .refine((value) => !/^['=+\-@\t\r]/.test(value), "BARCODE tidak boleh diawali ', =, +, -, @, tab, atau CR"),
  [RM_ISSUANCE_IMPORT_HEADERS.qty]: z.preprocess(sanitizeNumber, RMIssuanceQtySchema),
}).strict();
export type RMIssuanceImportRowDTO = z.input<typeof RMIssuanceImportRowSchema>;

export const RequestExecuteRMIssuanceImportSchema = z.object({
  import_id: z.string().guid("Import ID tidak valid"),
  year: z.number().int().min(2020).max(2099),
  month: z.number().int().min(1).max(12),
  channel_code: z.string().trim().min(1).max(40),
}).strict();
export type RequestExecuteRMIssuanceImportDTO = z.input<typeof RequestExecuteRMIssuanceImportSchema>;

export const QueryRMIssuanceImportSchema = z.object({
  import_id: z.string().guid("Import ID tidak valid").optional(),
}).strict();
export type QueryRMIssuanceImportDTO = z.input<typeof QueryRMIssuanceImportSchema>;

export const ParamRMIssuanceImportSchema = z.object({ import_id: z.string().guid("Import ID tidak valid") });
export type ParamRMIssuanceImportDTO = z.input<typeof ParamRMIssuanceImportSchema>;

export const ResponseRMIssuanceImportRowSchema = z.object({
  rm_slug: z.string().nullable(),
  barcode: z.string(),
  qty: z.number().finite().nonnegative(),
  errors: z.array(z.string()),
});
export type ResponseRMIssuanceImportRowDTO = z.infer<typeof ResponseRMIssuanceImportRowSchema>;

export const ResponseRMIssuanceImportPreviewSchema = z.object({
  import_id: z.string().guid(),
  total: z.number().int().nonnegative(),
  valid: z.number().int().nonnegative(),
  invalid: z.number().int().nonnegative(),
  created_at: z.number().int(),
  rows: z.array(ResponseRMIssuanceImportRowSchema),
});
export type ResponseRMIssuanceImportPreviewDTO = z.infer<typeof ResponseRMIssuanceImportPreviewSchema>;

export const ResponseEnqueueRMIssuanceImportSchema = z.object({
  import_id: z.string().guid(),
  jobId: z.string(),
  state: z.literal("queued"),
});
export type ResponseEnqueueRMIssuanceImportDTO = z.infer<typeof ResponseEnqueueRMIssuanceImportSchema>;

export const ResponseRMIssuanceImportResultSchema = z.object({
  import_id: z.string().guid(),
  year: z.number().int(),
  month: z.number().int(),
  channel_code: z.string(),
  total: z.number().int().nonnegative(),
  applied: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
  warnings: z.array(z.string()),
});
export type ResponseRMIssuanceImportResultDTO = z.infer<typeof ResponseRMIssuanceImportResultSchema>;

export const ResponseRMIssuanceImportStatusSchema = z.object({
  import_id: z.string().guid(),
  state: z.enum(["waiting", "active", "completed", "failed", "delayed", "unknown"]),
  progress: z.number().int().min(0).max(100),
  result: ResponseRMIssuanceImportResultSchema.optional(),
  failedReason: z.string().optional(),
  attemptsMade: z.number().int().nonnegative().optional(),
});
export type ResponseRMIssuanceImportStatusDTO = z.infer<typeof ResponseRMIssuanceImportStatusSchema>;
