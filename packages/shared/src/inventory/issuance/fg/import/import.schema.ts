import { z } from "zod";

import { sanitizeNumber } from "../../../../lib/sanitize-number.js";
import { ItemSkuSchema } from "../../../item/item.fields.js";

// IM1b: the identity column is "SKU"; the importer maps the old header "CODE" (SKU_HEADER_ALIASES).
export const FG_ISSUANCE_IMPORT_HEADERS = { sku: "SKU", qty: "QTY" } as const;

const importQty = z.number().finite().int("QTY harus integer")
  .min(0, "QTY harus >= 0").max(2_147_483_647, "QTY melebihi batas maksimum");
const channelCode = z.string().trim().min(1).max(40);
const multiChannelCodes = z.array(channelCode).min(1).refine(
  (codes) => !codes.some((code) => code.toUpperCase() === "ALL") && new Set(codes).size === codes.length,
  "Channel multi harus unik dan tidak boleh ALL",
);

export const FGIssuanceImportRowSchema = z.object({
  [FG_ISSUANCE_IMPORT_HEADERS.sku]: ItemSkuSchema,
  [FG_ISSUANCE_IMPORT_HEADERS.qty]: z.preprocess(
    sanitizeNumber,
    importQty,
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
export type QueryFGIssuanceImportDTO = z.infer<typeof QueryFGIssuanceImportSchema>;

export const ParamFGIssuanceImportSchema = z.object({ import_id: z.string().guid("Import ID tidak valid") });
export type ParamFGIssuanceImportDTO = z.infer<typeof ParamFGIssuanceImportSchema>;

export const ResponseFGIssuanceImportRowSchema = z.object({
  sku: z.string(),
  qty: importQty,
  errors: z.array(z.string()),
  channel_code: channelCode.optional(),
  source_row: z.number().int().min(2).optional(),
});
export type ResponseFGIssuanceImportRowDTO = z.infer<typeof ResponseFGIssuanceImportRowSchema>;

export const ResponseFGIssuanceImportPreviewSchema = z.object({
  import_id: z.string().guid(),
  total: z.number().int().nonnegative(),
  valid: z.number().int().nonnegative(),
  invalid: z.number().int().nonnegative(),
  created_at: z.number().int(),
  rows: z.array(ResponseFGIssuanceImportRowSchema),
  mode: z.enum(["single", "multi"]).optional(),
  source_rows: z.number().int().nonnegative().max(5000).optional(),
  empty_cells: z.number().int().nonnegative().optional(),
  channels: z.array(z.object({ code: channelCode, name: z.string().min(1) })).optional(),
}).superRefine((data, ctx) => {
  const valid = data.rows.filter((row) => row.errors.length === 0).length;
  if (data.total !== data.rows.length || data.valid !== valid || data.invalid !== data.total - valid) {
    ctx.addIssue({ code: "custom", message: "Jumlah entry preview tidak konsisten", path: ["total"] });
  }
  if (data.mode !== "multi") {
    if (data.channels !== undefined || data.rows.some((row) => row.channel_code !== undefined)) {
      ctx.addIssue({ code: "custom", message: "Metadata channel membutuhkan mode multi", path: ["mode"] });
    }
    return;
  }
  const parsedCodes = multiChannelCodes.safeParse(data.channels?.map((channel) => channel.code));
  if (!parsedCodes.success || data.source_rows === undefined || data.empty_cells === undefined) {
    ctx.addIssue({ code: "custom", message: "Metadata import multi tidak lengkap atau tidak valid", path: ["channels"] });
    return;
  }
  if (data.total > 50_000 || data.total + data.empty_cells !== data.source_rows * parsedCodes.data.length) {
    ctx.addIssue({ code: "custom", message: "Jumlah sel import multi tidak konsisten", path: ["total"] });
  }
  const pairs = new Set<string>();
  data.rows.forEach((row, index) => {
    if (!row.channel_code || !parsedCodes.data.includes(row.channel_code) || row.source_row === undefined) {
      ctx.addIssue({ code: "custom", message: "SKU/channel/baris preview tidak lengkap", path: ["rows", index] });
    }
    if (row.errors.length > 0) return;
    const pair = JSON.stringify([row.sku, row.channel_code]);
    if (pairs.has(pair)) {
      ctx.addIssue({ code: "custom", message: "Pasangan SKU/channel duplikat", path: ["rows", index] });
    }
    pairs.add(pair);
  });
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
  channel_code: channelCode.optional(),
  total: z.number().int().nonnegative(),
  applied: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
  warnings: z.array(z.string()),
  mode: z.enum(["single", "multi"]).optional(),
  channel_codes: multiChannelCodes.optional(),
  source_rows: z.number().int().nonnegative().optional(),
  empty_cells: z.number().int().nonnegative().optional(),
}).superRefine((data, ctx) => {
  if (data.applied + data.skipped !== data.total) {
    ctx.addIssue({ code: "custom", message: "Jumlah hasil import tidak konsisten", path: ["total"] });
  }
  if (data.mode === "multi") {
    if (data.channel_code !== undefined || !data.channel_codes || data.source_rows === undefined || data.empty_cells === undefined) {
      ctx.addIssue({ code: "custom", message: "Metadata hasil import multi tidak valid", path: ["channel_codes"] });
    }
  } else if (!data.channel_code || data.channel_codes !== undefined) {
    ctx.addIssue({ code: "custom", message: "Channel hasil import single wajib diisi", path: ["channel_code"] });
  }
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
