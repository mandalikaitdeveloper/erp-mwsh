import { z } from "zod";
import { zDate, zQueryBool, zQueryNumber } from "../../lib/boundary.js";
import { QCAttachmentDocumentTypeEnumSchema, QCAttachmentOwnerTypeEnumSchema } from "../../enums.js";
import {
  DOCUMENT_ATTACHMENT_MAX_ACTIVE,
  DOCUMENT_ATTACHMENT_MAX_BYTES,
  DOCUMENT_ATTACHMENT_MIME_TYPES,
} from "../../inventory/document-attachment/document-attachment.schema.js";
import { StockReasonSchema, StockSlugSchema } from "../../inventory/stock-condition/stock-condition.schema.js";

// Same limits as the term-document and stock document attachments (contract §10).
export const QC_ATTACHMENT_MAX_BYTES = DOCUMENT_ATTACHMENT_MAX_BYTES;
export const QC_ATTACHMENT_MAX_ACTIVE = DOCUMENT_ATTACHMENT_MAX_ACTIVE;
export const QC_ATTACHMENT_MIME_TYPES = DOCUMENT_ATTACHMENT_MIME_TYPES;

// The signed Berita Acara of a HOLD (lot-inspection BR52): the limits of owner DECISION. Its owner_version is the version of the lot.
export const QC_BA_MAX_ACTIVE = 5;
export const QC_BA_MAX_BYTES = 10 * 1024 * 1024;

// Base request for upload (multipart: title, expected_version, idempotency_key) and
// delete (JSON: expected_version, idempotency_key, reason). Routes pick and require fields.
// The owner comes from the path (owner_type + owner_slug); the request has no owner id.
// expected_version is the version of the owner document; it accepts a multipart string.
// document_type: the upload route requires it for owner INCOMING; ISSUE accepts only OTHER, DECISION only BERITA_ACARA (service check).
export const RequestQCAttachmentSchema = z.strictObject({
  document_type: QCAttachmentDocumentTypeEnumSchema.optional(),
  title: z.string().trim().min(1, "Judul lampiran wajib diisi").max(120, "Judul maksimal 120 karakter").optional(),
  expected_version: zQueryNumber.pipe(z.number().int("Versi harus bilangan bulat").positive("Versi harus > 0")),
  idempotency_key: z.uuid("Idempotency key harus UUID"),
  // Upload of a signed BA (DECISION, COUNT): the client sends the lot version of its opening. A tab from before the Berita Acara texts
  // raises its version by itself and never sends this, so its upload can lock texts that nobody compared (form-templates AB7).
  keeps_opening_version: zQueryBool.optional(),
  reason: StockReasonSchema.optional(),
});
export type RequestQCAttachmentDTO = z.input<typeof RequestQCAttachmentSchema>;

// The internal file_key never goes on the wire. owner_version is the new owner version on mutation responses.
export const ResponseQCAttachmentSchema = z.strictObject({
  slug: z.string(),
  owner_type: QCAttachmentOwnerTypeEnumSchema,
  document_type: QCAttachmentDocumentTypeEnumSchema,
  title: z.string(),
  original_name: z.string(),
  mime_type: z.enum(QC_ATTACHMENT_MIME_TYPES),
  size_bytes: z.number().int().positive().max(QC_ATTACHMENT_MAX_BYTES),
  uploaded_by: z.string(),
  created_at: zDate,
  deleted_at: zDate.nullable(),
  owner_version: z.number().int().positive().optional(),
});
export type ResponseQCAttachmentDTO = z.infer<typeof ResponseQCAttachmentSchema>;

export const ResponseQCAttachmentDownloadSchema = z.strictObject({
  url: z.url(),
  expires_at: zDate,
});
export type ResponseQCAttachmentDownloadDTO = z.infer<typeof ResponseQCAttachmentDownloadSchema>;

// Query of the download route. The service builds Content-Disposition from this enum value only.
export const QC_ATTACHMENT_DISPOSITIONS = ["inline", "attachment"] as const;
export const QueryQCAttachmentDownloadSchema = z.strictObject({
  disposition: z.enum(QC_ATTACHMENT_DISPOSITIONS).default("inline"),
});
export type QueryQCAttachmentDownloadDTO = z.input<typeof QueryQCAttachmentDownloadSchema>;

// Routes: /qc/attachment/:owner_type/:owner_slug and /qc/attachment/:owner_type/:owner_slug/:attachment_slug(/download).
export const ParamQCAttachmentSchema = z.object({
  owner_type: QCAttachmentOwnerTypeEnumSchema,
  owner_slug: StockSlugSchema,
  attachment_slug: StockSlugSchema.optional(),
});
export type ParamQCAttachmentDTO = z.infer<typeof ParamQCAttachmentSchema>;
