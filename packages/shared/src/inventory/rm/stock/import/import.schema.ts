import { z } from "zod";

import { sanitizeNumber } from "../../../../lib/sanitize-number.js";
import { RMStockCondition } from "../../../../enums.js";
import { RMStockNonnegativeQuantitySchema } from "../../../stock-condition/stock-condition.schema.js";

// IM1b: the identity column is "SKU"; the importer maps the old header "BARCODE" (SKU_HEADER_ALIASES).
export const RM_STOCK_IMPORT_HEADERS = {
  sku: "SKU",
  location: "LOCATION",
  condition: "CONDITION",
  qty: "QTY",
} as const;

export const RMStockImportRowSchema = z.object({
  [RM_STOCK_IMPORT_HEADERS.sku]: z
    .string()
    .min(1, "SKU wajib diisi")
    .max(100, "SKU maksimal 100 karakter"),
  [RM_STOCK_IMPORT_HEADERS.location]: z
    .string()
    .min(1, "LOCATION wajib diisi")
    .max(255),
  // QTY sets the absolute balance of this condition only; 0 sets it to zero.
  [RM_STOCK_IMPORT_HEADERS.condition]: z.enum(RMStockCondition, {
    error: "CONDITION wajib GOOD, HOLD, atau REJECT",
  }),
  [RM_STOCK_IMPORT_HEADERS.qty]: z.preprocess(
    sanitizeNumber,
    z.number({ error: "QTY wajib berupa angka" }).min(0, "QTY harus >= 0").pipe(RMStockNonnegativeQuantitySchema),
  ),
});
export type RMStockImportRowDTO = z.input<typeof RMStockImportRowSchema>;

export const RequestExecuteRMStockImportSchema = z.object({
  import_id: z.string().guid("Import ID tidak valid"),
  period_month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Format YYYY-MM"),
});
export type RequestExecuteRMStockImportDTO = z.input<
  typeof RequestExecuteRMStockImportSchema
>;

export const ParamRMStockImportSchema = z.object({
  import_id: z.string().guid("Import ID tidak valid"),
});
export type ParamRMStockImportDTO = z.infer<typeof ParamRMStockImportSchema>;

export type RMStockImportPreviewRow = {
  sku: string;
  location: string;
  condition: string;
  qty: number;
  errors: string[];
};

export const ResponseRMStockImportSchema = z.object({
  import_id: z.string(),
  total: z.number().int(),
  valid: z.number().int(),
  invalid: z.number().int(),
});
export type ResponseRMStockImportDTO = z.infer<
  typeof ResponseRMStockImportSchema
>;

export type ResponseRMStockImportPreviewDTO = ResponseRMStockImportDTO & {
  rows: RMStockImportPreviewRow[];
  createdAt: number;
};

export type ResponseEnqueueRMStockImportDTO = {
  import_id: string;
  jobId: string;
  state: "queued";
};

export type ImportJobState =
  | "queued"
  | "active"
  | "completed"
  | "failed"
  | "delayed"
  | "waiting-children"
  | "prioritized"
  | "unknown";

export type RMStockImportJobResult = {
  import_id: string;
  period_month: string;
  total: number;
  applied: number;
  unchanged: number;
  skipped: number;
  warnings: string[];
};

export type ResponseRMStockImportStatusDTO = {
  import_id: string;
  state: ImportJobState;
  progress: number;
  result?: RMStockImportJobResult;
  failedReason?: string;
  attemptsMade?: number;
};

export const RMStockImportJobPayloadSchema = z.object({
  import_id: z.string().guid(),
  actorEmail: z.string().email(),
  period_month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Format YYYY-MM"),
});
export type RMStockImportJobPayloadDTO = z.infer<typeof RMStockImportJobPayloadSchema>;
export type RMStockImportJobPayload = z.infer<
  typeof RMStockImportJobPayloadSchema
>;
