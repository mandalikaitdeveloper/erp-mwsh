// Frozen copy of packages/shared/src/purchase/po/term-document/term-document.schema.ts at b0b042c1
// (before po-discount) for the AC25 and AC31 compat tests. Never edit.
import { z } from "zod";
import { zDate } from "../../../lib/boundary.js";
import { PurchaseOrderTermDocumentTypeEnumSchema } from "../../../enums.js";

export const PURCHASE_TERM_DOCUMENT_MAX_BYTES = 50 * 1024 * 1024;
export const PURCHASE_TERM_DOCUMENT_MAX_ACTIVE = 30;
export const PURCHASE_TERM_DOCUMENT_MIME_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"] as const;

export const RequestPurchaseOrderTermDocumentSchema = z.object({
  document_type: PurchaseOrderTermDocumentTypeEnumSchema,
  title: z.string().trim().min(1, "Judul dokumen wajib diisi").max(120, "Judul maksimal 120 karakter"),
}).strict();
export type RequestPurchaseOrderTermDocumentDTO = z.input<typeof RequestPurchaseOrderTermDocumentSchema>;

export const RequestPurchaseOrderTermDocumentDeleteSchema = z.object({
  reason: z.string().trim().min(1, "Alasan hapus wajib diisi").max(500),
}).strict();
export type RequestPurchaseOrderTermDocumentDeleteDTO = z.input<typeof RequestPurchaseOrderTermDocumentDeleteSchema>;

export const ParamPurchaseOrderTermDocumentSchema = z.object({
  slug: z.string().trim().min(1).max(255),
  term_slug: z.string().trim().min(1).max(255),
  document_slug: z.string().trim().min(1).max(255).optional(),
});
export type ParamPurchaseOrderTermDocumentDTO = z.infer<typeof ParamPurchaseOrderTermDocumentSchema>;

export const ResponsePurchaseOrderTermDocumentSchema = z.object({
  slug: z.string(),
  term_slug: z.string(),
  document_type: PurchaseOrderTermDocumentTypeEnumSchema,
  title: z.string(),
  original_name: z.string(),
  mime_type: z.enum(PURCHASE_TERM_DOCUMENT_MIME_TYPES),
  size_bytes: z.number().int().positive(),
  uploaded_by: z.string(),
  created_at: zDate,
}).strict();
export type ResponsePurchaseOrderTermDocumentDTO = z.infer<typeof ResponsePurchaseOrderTermDocumentSchema>;

export const ResponsePurchaseOrderTermDocumentDownloadSchema = z.object({
  url: z.string().url(),
  expires_at: zDate,
}).strict();
export type ResponsePurchaseOrderTermDocumentDownloadDTO = z.infer<typeof ResponsePurchaseOrderTermDocumentDownloadSchema>;
