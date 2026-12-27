import { detectDocumentFile, type DetectedDocumentFile } from "../../../../../lib/document-file.js";
import {
    ResponsePurchaseOrderTermDocumentSchema,
    type ResponsePurchaseOrderTermDocumentDTO,
} from "./term-document.schema.js";

// Adapter over the neutral helper; term documents keep their own error codes in the service.
export type DetectedTermDocumentFile = DetectedDocumentFile;

export function detectTermDocumentFile(buf: Buffer, declaredMime: string): DetectedTermDocumentFile | null {
    return detectDocumentFile(buf, declaredMime);
}

export type TermDocumentRow = {
    slug: string; term_slug: string; document_type: ResponsePurchaseOrderTermDocumentDTO["document_type"];
    title: string; original_name: string; mime_type: string; size_bytes: number; uploaded_by: string; created_at: Date;
};

/** S11: `replayed` is true when the key already stored a row; the controller then writes no activity log. */
export type UploadTermDocumentResult = { document: ResponsePurchaseOrderTermDocumentDTO; replayed: boolean };

export const toTermDocumentDTO = (row: TermDocumentRow): ResponsePurchaseOrderTermDocumentDTO =>
    ResponsePurchaseOrderTermDocumentSchema.parse({
        slug: row.slug, term_slug: row.term_slug, document_type: row.document_type, title: row.title,
        original_name: row.original_name, mime_type: row.mime_type, size_bytes: row.size_bytes,
        uploaded_by: row.uploaded_by, created_at: row.created_at,
    });
