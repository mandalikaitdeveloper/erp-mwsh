import { z } from "zod";
import { sanitizeNumber } from "../../../lib/sanitize-number.js";
import { ItemSkuSchema } from "../../item/item.fields.js";

// IM1b: the identity column is "SKU". The importer maps the old header "CODE" to it (SKU_HEADER_ALIASES).
export const FG_IMPORT_HEADERS = {
  slug: "SLUG",
  sku: "SKU",
  safety: "SAFETY",
  name: "NAME",
  category: "CATEGORY",
  gender: "GENDER",
  size: "SIZE",
  uom: "UOM",
  distribution: "DISTRIBUTION",
  others: "OTHERS",
  zValue: "Z VALUE",
  leadTime: "LEAD TIME",
} as const;

export const FG_SHEET_HEADERS = [
  FG_IMPORT_HEADERS.slug,
  FG_IMPORT_HEADERS.sku,
  FG_IMPORT_HEADERS.safety,
  FG_IMPORT_HEADERS.name,
  FG_IMPORT_HEADERS.category,
  FG_IMPORT_HEADERS.gender,
  FG_IMPORT_HEADERS.size,
  FG_IMPORT_HEADERS.uom,
  FG_IMPORT_HEADERS.distribution,
  FG_IMPORT_HEADERS.others,
] as const;

const importOthers = z.preprocess((value) => {
  if (typeof value !== "string") return value;
  const normalized = value.trim().toUpperCase();
  if (normalized === "") return undefined;
  if (normalized === "TRUE") return true;
  if (normalized === "FALSE") return false;
  return value;
}, z.boolean().optional());

export const FGImportRowSchema = z.object({
  [FG_IMPORT_HEADERS.slug]: z.string().optional(),
  [FG_IMPORT_HEADERS.sku]: ItemSkuSchema.regex(/^\S+$/, "SKU tidak boleh ada spasi"),
  [FG_IMPORT_HEADERS.name]: z.string().min(1, "NAME wajib diisi").max(100),
  [FG_IMPORT_HEADERS.category]: z.string().max(100).optional(),
  [FG_IMPORT_HEADERS.gender]: z
    .enum(["UNISEX", "MEN", "WOMEN"])
    .default("UNISEX"),
  [FG_IMPORT_HEADERS.size]: z.preprocess(
    sanitizeNumber,
    z.number().int().min(1, "SIZE minimal 1"),
  ),
  [FG_IMPORT_HEADERS.uom]: z.string().max(50).optional(),
  [FG_IMPORT_HEADERS.distribution]: z.preprocess(
    sanitizeNumber,
    z.number().min(0).max(200).optional().default(0),
  ),
  [FG_IMPORT_HEADERS.safety]: z.preprocess(
    sanitizeNumber,
    z.number().min(0).max(200).optional().default(0),
  ),
  [FG_IMPORT_HEADERS.others]: importOthers,
  [FG_IMPORT_HEADERS.zValue]: z.preprocess(
    sanitizeNumber,
    z.number().min(0).optional(),
  ),
  [FG_IMPORT_HEADERS.leadTime]: z.preprocess(
    sanitizeNumber,
    z.number().int().min(1).optional(),
  ),
});
export type FGImportRowDTO = z.input<typeof FGImportRowSchema>;

export const RequestFGImportSchema = z.object({
  import_id: z.string().guid("Import ID tidak valid"),
  mode: z.enum(["skip", "update"]).default("update"),
});
export type RequestFGImportDTO = z.input<typeof RequestFGImportSchema>;

export const ResponseFGImportSchema = z.object({
  import_id: z.string(),
  total: z.number(),
  valid: z.number(),
  invalid: z.number(),
});
export type ResponseFGImportDTO = z.infer<typeof ResponseFGImportSchema>;

export const ParamFGImportSchema = z.object({
  import_id: z.string().guid("Import ID tidak valid"),
});
export type ParamFGImportDTO = z.infer<typeof ParamFGImportSchema>;

export type FGImportPreviewRow = {
  sku: string;
  name: string;
  gender: "UNISEX" | "MEN" | "WOMEN";
  size: number;
  category: string | null;
  uom: string | null;
  distribution_percentage: number;
  safety_percentage: number;
  is_others: boolean | undefined;
  z_value: number | null;
  lead_time: number | null;
  slug: string | null;
  errors: string[];
  warnings: string[];
};

export type ResponseFGImportPreviewDTO = ResponseFGImportDTO & {
  rows: FGImportPreviewRow[];
  createdAt: number;
};

export type ResponseEnqueueFGImportDTO = {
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

export type FGImportJobResult = {
  import_id: string;
  total: number;
  created: number;
  updated: number;
  skipped: number;
  restored: number;
  warnings: string[];
};

export type ResponseFGImportStatusDTO = {
  import_id: string;
  state: ImportJobState;
  progress: number;
  result?: FGImportJobResult;
  failedReason?: string;
  attemptsMade?: number;
};

export const FGImportJobPayloadSchema = z.object({
  import_id: z.string().guid(),
  mode: z.enum(["skip", "update"]),
  actorEmail: z.string().email(),
});
export type FGImportJobPayloadDTO = z.infer<typeof FGImportJobPayloadSchema>;
export type FGImportJobPayload = FGImportJobPayloadDTO;
