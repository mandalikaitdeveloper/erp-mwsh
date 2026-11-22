import { z } from "zod";
import { sanitizeNumber } from "../../../lib/sanitize-number.js";
import { UnitPriceSchema } from "../../../lib/unit-price.js";
import { startsWithSpreadsheetFormula } from "../../../lib/spreadsheet-formula.js";

export const RM_IMPORT_HEADERS = {
  slug: "SLUG",
  barcode: "BARCODE",
  name: "MATERIAL NAME",
  category: "CATEGORY",
  unit: "UOM",
  moq: "MOQ",
  minStock: "MIN STOCK",
  leadTime: "LEAD TIME",
  supplier: "SUPPLIER",
  price: "PRICE",
  others: "OTHERS",
  zValue: "Z_VALUE",
} as const;

const importOthers = z.preprocess((value) => {
  if (typeof value !== "string") return value;
  const normalized = value.trim().toUpperCase();
  if (normalized === "") return undefined;
  if (normalized === "TRUE") return true;
  if (normalized === "FALSE") return false;
  return value;
}, z.boolean().optional());

export const RMImportRowSchema = z.object({
  [RM_IMPORT_HEADERS.slug]: z.string().optional(),
  [RM_IMPORT_HEADERS.barcode]: z
    .string()
    .trim()
    .min(1, "Barcode wajib diisi")
    .max(50)
    .refine((value) => !startsWithSpreadsheetFormula(value), "Barcode tidak boleh diawali ', =, +, -, @, tab, atau CR"),
  [RM_IMPORT_HEADERS.name]: z
    .string()
    .trim()
    .min(1, "Material name wajib diisi")
    .max(255),
  [RM_IMPORT_HEADERS.category]: z
    .string()
    .trim()
    .min(1, "Kategori wajib diisi")
    .max(255),
  [RM_IMPORT_HEADERS.unit]: z.string().min(1, "UOM wajib diisi").max(100),
  [RM_IMPORT_HEADERS.moq]: z.preprocess(sanitizeNumber, z.number().min(0).default(0)),
  [RM_IMPORT_HEADERS.minStock]: z.preprocess(sanitizeNumber, z.number().min(0).default(0)),
  [RM_IMPORT_HEADERS.leadTime]: z.preprocess(
    sanitizeNumber,
    z.number().int().min(0).default(0),
  ),
  [RM_IMPORT_HEADERS.supplier]: z.string().max(15).optional(),
  [RM_IMPORT_HEADERS.price]: z.preprocess(sanitizeNumber, UnitPriceSchema.default(0)),
  [RM_IMPORT_HEADERS.others]: importOthers,
  [RM_IMPORT_HEADERS.zValue]: z.preprocess(
    sanitizeNumber,
    z.number().min(0).max(99.99).optional(),
  ),
});
export type RMImportRowDTO = z.input<typeof RMImportRowSchema>;

export const RequestExecuteRMImportSchema = z.object({
  import_id: z.string().guid("Import ID tidak valid"),
  mode: z.enum(["skip", "update"]).default("update"),
});
export type RequestExecuteRMImportDTO = z.input<
  typeof RequestExecuteRMImportSchema
>;

export const ParamRMImportSchema = z.object({
  import_id: z.string().min(1, "Import ID wajib dilampirkan"),
});
export type ParamRMImportDTO = z.infer<typeof ParamRMImportSchema>;

export const RMImportJobPayloadSchema = z.object({
  import_id: z.string().guid(),
  mode: z.enum(["skip", "update"]),
  actorEmail: z.string().email(),
  can_read_fragrance: z.boolean().optional(),
});
export type RMImportJobPayloadDTO = z.infer<typeof RMImportJobPayloadSchema>;
export type RMImportJobPayload = RMImportJobPayloadDTO;

export type ImportMode = "skip" | "update";
export type ImportJobState =
  | "queued"
  | "active"
  | "completed"
  | "failed"
  | "delayed"
  | "waiting-children"
  | "prioritized"
  | "unknown";

export type RMImportPreviewRow = {
  slug: string | null;
  barcode: string;
  name: string;
  category: string;
  unit: string;
  min_buy: number;
  min_stock: number;
  lead_time: number;
  supplier: string | null;
  price: number;
  is_others: boolean | undefined;
  z_value: number | undefined;
  errors: string[];
  warnings: string[];
};

export type ResponseRMImportDTO = {
  import_id: string;
  total: number;
  valid: number;
  invalid: number;
};

export type ResponseRMImportPreviewDTO = ResponseRMImportDTO & {
  rows: RMImportPreviewRow[];
  createdAt: number;
};

export type ResponseEnqueueRMImportDTO = {
  import_id: string;
  jobId: string;
  state: "queued";
};

export type RMImportJobResult = {
  import_id: string;
  total: number;
  created: number;
  updated: number;
  skipped: number;
  restored: number;
  warnings: string[];
};

export type ResponseRMImportStatusDTO = {
  import_id: string;
  state: ImportJobState;
  progress: number;
  result?: RMImportJobResult;
  failedReason?: string;
  attemptsMade?: number;
};
