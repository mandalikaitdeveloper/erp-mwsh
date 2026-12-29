import { z } from "zod";
import { zDate } from "../../../lib/boundary.js";
import { PurchaseOrderSignedDocumentSourceEnumSchema } from "../../../enums.js";

// Signed PO document (transaction-control README BR2, BR4; api.md → Approve with document, Endpoints).
// This file imports no PO schema: po.schema.ts and approval.schema.ts import it.

/** BR2: 1 byte to 50 MB. The database CHECK `_size_check` uses the same upper bound. */
export const PURCHASE_SIGNED_DOCUMENT_MAX_BYTES = 50 * 1024 * 1024;
/** AB8: PDF, JPEG, and PNG only (WebP is refused, unlike the term documents). The server sniffs the bytes (S19). */
export const PURCHASE_SIGNED_DOCUMENT_MIME_TYPES = ["application/pdf", "image/jpeg", "image/png"] as const;
export type PurchaseSignedDocumentMimeTypeDTO = (typeof PURCHASE_SIGNED_DOCUMENT_MIME_TYPES)[number];

/** The file part names of the multipart bodies: PO approve and submit use `document`; a split approve adds `document_b` (BR25). */
export const PURCHASE_SIGNED_DOCUMENT_PART = { document: "document", document_b: "document_b" } as const;

/** The row the PO detail shows as `signed_document` (the active one): never the storage key or the hash (H04). */
export const ResponsePurchaseOrderActiveSignedDocumentSchema = z.object({
  slug: z.string(),
  revision_no: z.number().int().nonnegative(),
  original_name: z.string(),
  mime_type: z.enum(PURCHASE_SIGNED_DOCUMENT_MIME_TYPES),
  size_bytes: z.number().int().min(1).max(PURCHASE_SIGNED_DOCUMENT_MAX_BYTES),
  uploaded_by: z.string(),
  uploaded_by_name: z.string().nullable(),
  uploaded_at: zDate,
}).strict();
export type ResponsePurchaseOrderActiveSignedDocumentDTO = z.infer<typeof ResponsePurchaseOrderActiveSignedDocumentSchema>;

/** One row of `GET /:slug/signed-documents` (BR4): the active row plus its source and the active flag. */
export const ResponsePurchaseOrderSignedDocumentSchema = ResponsePurchaseOrderActiveSignedDocumentSchema.extend({
  source: PurchaseOrderSignedDocumentSourceEnumSchema,
  is_active: z.boolean(),
}).strict();
export type ResponsePurchaseOrderSignedDocumentDTO = z.infer<typeof ResponsePurchaseOrderSignedDocumentSchema>;

/** Newest first. At most one row is active (BR4); a PO holds at most 100 revisions, so the list is not paged. */
export const ResponsePurchaseOrderSignedDocumentListSchema = z.object({
  items: z.array(ResponsePurchaseOrderSignedDocumentSchema),
}).strict().superRefine((value, ctx) => {
  if (value.items.filter((row) => row.is_active).length > 1) {
    ctx.addIssue({ code: "custom", path: ["items"], message: "Hanya satu dokumen aktif per PO" });
  }
});
export type ResponsePurchaseOrderSignedDocumentListDTO = z.infer<typeof ResponsePurchaseOrderSignedDocumentListSchema>;

export const ResponsePurchaseOrderSignedDocumentDownloadSchema = z.object({
  url: z.string().url(),
  expires_at: zDate,
}).strict();
export type ResponsePurchaseOrderSignedDocumentDownloadDTO = z.infer<typeof ResponsePurchaseOrderSignedDocumentDownloadSchema>;

export const ParamPurchaseOrderSignedDocumentSchema = z.object({
  slug: z.string().trim().min(1).max(255),
  document_slug: z.string().trim().min(1).max(255),
});
export type ParamPurchaseOrderSignedDocumentDTO = z.infer<typeof ParamPurchaseOrderSignedDocumentSchema>;
