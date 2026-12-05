import { z } from "zod";
import { zDate } from "../../../lib/boundary.js";
import {
  DOCUMENT_ATTACHMENT_MAX_ACTIVE,
  DOCUMENT_ATTACHMENT_MAX_BYTES,
  DOCUMENT_ATTACHMENT_MIME_TYPES,
} from "../../../inventory/document-attachment/document-attachment.schema.js";
import { StockSlugSchema } from "../../../inventory/stock-condition/stock-condition.schema.js";

// Attachments of an outlet return receipt (docs/modules/warehouse/item-stock/api.md → Attachments; data.md Data rule 12).
// The limits reuse the constants of the old document attachment (BR21: constants only, never its DTOs).
// The table has no tombstone, no delete route, and no `expected_version`: an upload does not change the document version.
export const ITEM_STOCK_OUTLET_RETURN_ATTACHMENT_MAX_BYTES = DOCUMENT_ATTACHMENT_MAX_BYTES;
export const ITEM_STOCK_OUTLET_RETURN_ATTACHMENT_MAX_COUNT = DOCUMENT_ATTACHMENT_MAX_ACTIVE;
export const ITEM_STOCK_OUTLET_RETURN_ATTACHMENT_MIME_TYPES = DOCUMENT_ATTACHMENT_MIME_TYPES;

// Multipart fields next to the `file` part. The route reads them with `parseBody`.
export const RequestItemStockOutletReturnAttachmentSchema = z.strictObject({
  title: z.string().trim().min(1, "Judul lampiran wajib diisi").max(120, "Judul maksimal 120 karakter"),
  idempotency_key: z.uuid("Idempotency key harus UUID"),
});
export type RequestItemStockOutletReturnAttachmentDTO = z.input<typeof RequestItemStockOutletReturnAttachmentSchema>;

// The attachment inside a document. It has no file key, no uploader, and no `deleted_at`.
export const ResponseItemStockOutletReturnAttachmentSchema = z.strictObject({
  slug: z.string(),
  title: z.string(),
  original_name: z.string(),
  mime_type: z.enum(ITEM_STOCK_OUTLET_RETURN_ATTACHMENT_MIME_TYPES),
  size_bytes: z.number().int().positive().max(ITEM_STOCK_OUTLET_RETURN_ATTACHMENT_MAX_BYTES),
});
export type ResponseItemStockOutletReturnAttachmentDTO = z.infer<typeof ResponseItemStockOutletReturnAttachmentSchema>;

export const ResponseItemStockOutletReturnAttachmentUploadSchema = z.strictObject({
  attachment: ResponseItemStockOutletReturnAttachmentSchema.extend({ uploaded_by: z.string(), created_at: zDate }).strict(),
  replayed: z.boolean(),
});
export type ResponseItemStockOutletReturnAttachmentUploadDTO = z.infer<typeof ResponseItemStockOutletReturnAttachmentUploadSchema>;

export const ResponseItemStockOutletReturnAttachmentDownloadSchema = z.strictObject({
  url: z.url(),
  expires_at: zDate,
});
export type ResponseItemStockOutletReturnAttachmentDownloadDTO = z.infer<typeof ResponseItemStockOutletReturnAttachmentDownloadSchema>;

export const ParamItemStockOutletReturnAttachmentSchema = z.object({
  slug: StockSlugSchema,
  attachment_slug: StockSlugSchema,
});
export type ParamItemStockOutletReturnAttachmentDTO = z.infer<typeof ParamItemStockOutletReturnAttachmentSchema>;
