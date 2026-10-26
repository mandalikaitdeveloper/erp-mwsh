import { z } from "zod";
import { zDate, zQueryNumber } from "../../lib/boundary.js";
import {
  PURCHASE_TERM_DOCUMENT_MAX_ACTIVE,
  PURCHASE_TERM_DOCUMENT_MAX_BYTES,
  PURCHASE_TERM_DOCUMENT_MIME_TYPES,
} from "../../purchase/po/term-document/term-document.schema.js";
import { StockReasonSchema, StockSlugSchema } from "../stock-condition/stock-condition.schema.js";

// Same limits as the term-document attachments (contract §10).
export const DOCUMENT_ATTACHMENT_MAX_BYTES = PURCHASE_TERM_DOCUMENT_MAX_BYTES;
export const DOCUMENT_ATTACHMENT_MAX_ACTIVE = PURCHASE_TERM_DOCUMENT_MAX_ACTIVE;
// Every row of one document, deleted ones included: bounds upload and delete churn (#136).
export const DOCUMENT_ATTACHMENT_MAX_TOTAL = DOCUMENT_ATTACHMENT_MAX_ACTIVE * 3;
export const DOCUMENT_ATTACHMENT_MIME_TYPES = PURCHASE_TERM_DOCUMENT_MIME_TYPES;

// Base request for upload (multipart: title, expected_version, idempotency_key) and
// delete (JSON: expected_version, idempotency_key, reason). Routes pick and require fields.
// expected_version accepts a multipart string through the shared boundary helper.
export const RequestDocumentAttachmentSchema = z.strictObject({
  title: z.string().trim().min(1, "Judul lampiran wajib diisi").max(120, "Judul maksimal 120 karakter").optional(),
  expected_version: zQueryNumber.pipe(z.number().int("Versi harus bilangan bulat").positive("Versi harus > 0")),
  idempotency_key: z.uuid("Idempotency key harus UUID"),
  reason: StockReasonSchema.optional(),
});
export type RequestDocumentAttachmentDTO = z.input<typeof RequestDocumentAttachmentSchema>;

export const ResponseDocumentAttachmentSchema = z.strictObject({
  slug: z.string(),
  title: z.string(),
  original_name: z.string(),
  mime_type: z.enum(DOCUMENT_ATTACHMENT_MIME_TYPES),
  size_bytes: z.number().int().positive().max(DOCUMENT_ATTACHMENT_MAX_BYTES),
  uploaded_by: z.string(),
  created_at: zDate,
  deleted_at: zDate.nullable(),
});
export type ResponseDocumentAttachmentDTO = z.infer<typeof ResponseDocumentAttachmentSchema>;

export const ResponseDocumentAttachmentDownloadSchema = z.strictObject({
  url: z.url(),
  expires_at: zDate,
});
export type ResponseDocumentAttachmentDownloadDTO = z.infer<typeof ResponseDocumentAttachmentDownloadSchema>;

export const ParamDocumentAttachmentSchema = z.object({
  slug: StockSlugSchema,
  attachment_slug: StockSlugSchema,
});
export type ParamDocumentAttachmentDTO = z.infer<typeof ParamDocumentAttachmentSchema>;
