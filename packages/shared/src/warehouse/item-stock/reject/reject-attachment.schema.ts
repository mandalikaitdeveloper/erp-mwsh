import { z } from "zod";
import { zDate } from "../../../lib/boundary.js";
import {
  DOCUMENT_ATTACHMENT_MAX_ACTIVE,
  DOCUMENT_ATTACHMENT_MAX_BYTES,
  DOCUMENT_ATTACHMENT_MIME_TYPES,
} from "../../../inventory/document-attachment/document-attachment.schema.js";
import { StockSlugSchema } from "../../../inventory/stock-condition/stock-condition.schema.js";

// Attachments of a reject document (docs/modules/warehouse/item-stock/api.md → Attachments; data.md Data rule 12).
// The limits reuse the constants of the old document attachment (BR21: constants only, never its DTOs).
// The table has no tombstone, no delete route, and no `expected_version`: an upload does not change the document version.
export const ITEM_STOCK_REJECT_ATTACHMENT_MAX_BYTES = DOCUMENT_ATTACHMENT_MAX_BYTES;
export const ITEM_STOCK_REJECT_ATTACHMENT_MAX_COUNT = DOCUMENT_ATTACHMENT_MAX_ACTIVE;
export const ITEM_STOCK_REJECT_ATTACHMENT_MIME_TYPES = DOCUMENT_ATTACHMENT_MIME_TYPES;

// Multipart fields next to the `file` part. The route reads them with `parseBody`.
export const RequestItemStockRejectAttachmentSchema = z.strictObject({
  title: z.string().trim().min(1, "Judul lampiran wajib diisi").max(120, "Judul maksimal 120 karakter"),
  idempotency_key: z.uuid("Idempotency key harus UUID"),
});
export type RequestItemStockRejectAttachmentDTO = z.input<typeof RequestItemStockRejectAttachmentSchema>;

// The attachment inside a document. It has no file key, no uploader, and no `deleted_at`.
export const ResponseItemStockRejectAttachmentSchema = z.strictObject({
  slug: z.string(),
  title: z.string(),
  original_name: z.string(),
  mime_type: z.enum(ITEM_STOCK_REJECT_ATTACHMENT_MIME_TYPES),
  size_bytes: z.number().int().positive().max(ITEM_STOCK_REJECT_ATTACHMENT_MAX_BYTES),
});
export type ResponseItemStockRejectAttachmentDTO = z.infer<typeof ResponseItemStockRejectAttachmentSchema>;

export const ResponseItemStockRejectAttachmentUploadSchema = z.strictObject({
  attachment: ResponseItemStockRejectAttachmentSchema.extend({ uploaded_by: z.string(), created_at: zDate }).strict(),
  replayed: z.boolean(),
});
export type ResponseItemStockRejectAttachmentUploadDTO = z.infer<typeof ResponseItemStockRejectAttachmentUploadSchema>;

export const ResponseItemStockRejectAttachmentDownloadSchema = z.strictObject({
  url: z.url(),
  expires_at: zDate,
});
export type ResponseItemStockRejectAttachmentDownloadDTO = z.infer<typeof ResponseItemStockRejectAttachmentDownloadSchema>;

export const ParamItemStockRejectAttachmentSchema = z.object({
  slug: StockSlugSchema,
  attachment_slug: StockSlugSchema,
});
export type ParamItemStockRejectAttachmentDTO = z.infer<typeof ParamItemStockRejectAttachmentSchema>;
