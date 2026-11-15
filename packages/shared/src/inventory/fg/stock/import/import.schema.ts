import { z } from "zod";

import { sanitizeNumber } from "../../../../lib/sanitize-number.js";
import { FGStockCondition } from "../../../../enums.js";
import { FGStockNonnegativeQuantitySchema } from "../../../stock-condition/stock-condition.schema.js";

// IM1b: the identity column is "SKU"; the importer maps the old header "CODE" (SKU_HEADER_ALIASES).
export const FG_STOCK_IMPORT_HEADERS = {
  sku: "SKU",
  location: "LOCATION",
  condition: "CONDITION",
  qty: "QTY",
} as const;

export const FGStockImportRowSchema = z.object({
  [FG_STOCK_IMPORT_HEADERS.sku]: z
    .string()
    .min(1, "SKU wajib diisi")
    .max(100, "SKU maksimal 100 karakter"),
  [FG_STOCK_IMPORT_HEADERS.location]: z
    .string()
    .min(1, "LOCATION wajib diisi")
    .max(255),
  // QTY sets the absolute balance of this condition only; 0 sets it to zero. FG has no HOLD.
  [FG_STOCK_IMPORT_HEADERS.condition]: z.enum(FGStockCondition, {
    error: "CONDITION wajib GOOD atau REJECT",
  }),
  [FG_STOCK_IMPORT_HEADERS.qty]: z.preprocess(
    sanitizeNumber,
    z.number({ error: "QTY wajib berupa angka" }).int("QTY harus integer").min(0, "QTY harus >= 0")
      .pipe(FGStockNonnegativeQuantitySchema),
  ),
});
export type FGStockImportRowDTO = z.input<typeof FGStockImportRowSchema>;

export const RequestExecuteFGStockImportSchema = z.object({
  import_id: z.string().guid("Import ID tidak valid"),
  period_month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Format YYYY-MM"),
});
export type RequestExecuteFGStockImportDTO = z.input<
  typeof RequestExecuteFGStockImportSchema
>;

export const ParamFGStockImportSchema = z.object({
  import_id: z.string().guid("Import ID tidak valid"),
});
export type ParamFGStockImportDTO = z.infer<typeof ParamFGStockImportSchema>;

export type FGStockImportPreviewRow = {
  sku: string;
  location: string;
  condition: string;
  qty: number;
  errors: string[];
};

export const ResponseFGStockImportSchema = z.object({
  import_id: z.string(),
  total: z.number().int(),
  valid: z.number().int(),
  invalid: z.number().int(),
});
export type ResponseFGStockImportDTO = z.infer<
  typeof ResponseFGStockImportSchema
>;

export type ResponseFGStockImportPreviewDTO = ResponseFGStockImportDTO & {
  rows: FGStockImportPreviewRow[];
  createdAt: number;
};

export type ResponseEnqueueFGStockImportDTO = {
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

export type FGStockImportJobResult = {
  import_id: string;
  period_month: string;
  total: number;
  applied: number;
  unchanged: number;
  skipped: number;
  warnings: string[];
};

export type ResponseFGStockImportStatusDTO = {
  import_id: string;
  state: ImportJobState;
  progress: number;
  result?: FGStockImportJobResult;
  failedReason?: string;
  attemptsMade?: number;
};

export const FGStockImportJobPayloadSchema = z.object({
  import_id: z.string().guid(),
  actorEmail: z.string().email(),
  period_month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Format YYYY-MM"),
});
export type FGStockImportJobPayloadDTO = z.infer<typeof FGStockImportJobPayloadSchema>;
export type FGStockImportJobPayload = z.infer<
  typeof FGStockImportJobPayloadSchema
>;
