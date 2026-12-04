import { z } from "zod";
import { SupplierCurrency, SupplierSource } from "../../enums.js";

// ── Header map ─────────────────────────────────────────────────────────────────
export const SUPPLIER_IMPORT_HEADERS = {
  slug: "SLUG",
  code: "CODE",
  name: "NAME",
  country: "COUNTRY",
  phone: "PHONE",
  currency: "CURRENCY",
  source: "SOURCE",
  addresses: "ADDRESS",
} as const;

// ── Row schema ─────────────────────────────────────────────────────────────────
export const SupplierImportRowSchema = z.object({
  [SUPPLIER_IMPORT_HEADERS.slug]: z.string().max(255).optional(),
  [SUPPLIER_IMPORT_HEADERS.code]: z
    .string()
    .max(15)
    .regex(/^[A-Z0-9-]+$/, "Code hanya huruf, angka, tanda hubung")
    .optional(),
  [SUPPLIER_IMPORT_HEADERS.name]: z
    .string()
    .trim()
    .min(1, "Nama supplier wajib diisi")
    .max(100),
  [SUPPLIER_IMPORT_HEADERS.country]: z.string().max(100).optional(),
  [SUPPLIER_IMPORT_HEADERS.phone]: z.string().max(20).optional(),
  [SUPPLIER_IMPORT_HEADERS.currency]: z
    .enum(SupplierCurrency)
    .optional()
    .default("IDR"),
  [SUPPLIER_IMPORT_HEADERS.source]: z
    .enum(SupplierSource)
    .optional()
    .default("LOCAL"),
  [SUPPLIER_IMPORT_HEADERS.addresses]: z.string().optional(),
});
export type SupplierImportRowDTO = z.input<typeof SupplierImportRowSchema>;

// ── Execute body ───────────────────────────────────────────────────────────────
export const RequestSupplierImportSchema = z.object({
  import_id: z.string().guid("Import ID tidak valid"),
  mode: z.enum(["skip", "update"]).default("update"),
});
export type RequestSupplierImportDTO = z.input<
  typeof RequestSupplierImportSchema
>;

// ── Param ──────────────────────────────────────────────────────────────────────
export const ParamSupplierImportSchema = z.object({
  import_id: z.string().min(1, "Import ID wajib dilampirkan"),
});
export type ParamSupplierImportDTO = z.infer<typeof ParamSupplierImportSchema>;

// ── Response schema ────────────────────────────────────────────────────────────
export const ResponseSupplierImportSchema = z.object({
  import_id: z.string(),
  total: z.number(),
  valid: z.number(),
  invalid: z.number(),
});
export type ResponseSupplierImportDTO = z.infer<
  typeof ResponseSupplierImportSchema
>;

// ── Worker job payload ─────────────────────────────────────────────────────────
export const SupplierImportJobPayloadSchema = z.object({
  import_id: z.string().guid(),
  mode: z.enum(["skip", "update"]),
  actorEmail: z.string().email(),
});
export type SupplierImportJobPayloadDTO = z.infer<
  typeof SupplierImportJobPayloadSchema
>;
export type SupplierImportJobPayload = SupplierImportJobPayloadDTO;

// ── Response / job types ───────────────────────────────────────────────────────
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

export type SupplierImportPreviewRow = {
  slug: string | null;
  code: string | null;
  name: string;
  country: string | null;
  phone: string | null;
  currency: (typeof SupplierCurrency)[number];
  source: "LOCAL" | "IMPORT";
  addresses: string | null;
  errors: string[];
  warnings: string[];
};

export type ResponseSupplierImportPreviewDTO = ResponseSupplierImportDTO & {
  rows: SupplierImportPreviewRow[];
  createdAt: number;
};

export type ResponseEnqueueSupplierImportDTO = {
  import_id: string;
  jobId: string;
  state: "queued";
};

export type SupplierImportJobResult = {
  import_id: string;
  total: number;
  created: number;
  updated: number;
  skipped: number;
  restored: number;
  warnings: string[];
};

export type ResponseSupplierImportStatusDTO = {
  import_id: string;
  state: ImportJobState;
  progress: number;
  result?: SupplierImportJobResult;
  failedReason?: string;
  attemptsMade?: number;
};
