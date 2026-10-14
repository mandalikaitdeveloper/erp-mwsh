import {
    PURCHASE_TERM_DOCUMENT_MIME_TYPES,
    ResponsePurchaseOrderTermDocumentSchema,
    type ResponsePurchaseOrderTermDocumentDTO,
} from "./term-document.schema.js";

type TermDocumentMime = (typeof PURCHASE_TERM_DOCUMENT_MIME_TYPES)[number];
export type DetectedTermDocumentFile = { mime: TermDocumentMime; extension: "pdf" | "jpg" | "png" | "webp" };

const startsWith = (buf: Buffer, signature: readonly number[], offset = 0): boolean =>
    buf.length >= offset + signature.length && signature.every((byte, index) => buf[offset + index] === byte);

// Browsers derive File.type from the extension, so the declared MIME must agree with the magic bytes.
function sniff(buf: Buffer): DetectedTermDocumentFile | null {
    if (startsWith(buf, [0x25, 0x50, 0x44, 0x46, 0x2d])) return { mime: "application/pdf", extension: "pdf" };
    if (startsWith(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { mime: "image/png", extension: "png" };
    if (startsWith(buf, [0xff, 0xd8, 0xff])) return { mime: "image/jpeg", extension: "jpg" };
    if (buf.length >= 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") {
        return { mime: "image/webp", extension: "webp" };
    }
    return null;
}

export function detectTermDocumentFile(buf: Buffer, declaredMime: string): DetectedTermDocumentFile | null {
    const detected = sniff(buf);
    return detected !== null && detected.mime === declaredMime ? detected : null;
}

export type TermDocumentRow = {
    slug: string; term_slug: string; document_type: ResponsePurchaseOrderTermDocumentDTO["document_type"];
    title: string; original_name: string; mime_type: string; size_bytes: number; uploaded_by: string; created_at: Date;
};

export const toTermDocumentDTO = (row: TermDocumentRow): ResponsePurchaseOrderTermDocumentDTO =>
    ResponsePurchaseOrderTermDocumentSchema.parse({
        slug: row.slug, term_slug: row.term_slug, document_type: row.document_type, title: row.title,
        original_name: row.original_name, mime_type: row.mime_type, size_bytes: row.size_bytes,
        uploaded_by: row.uploaded_by, created_at: row.created_at,
    });
