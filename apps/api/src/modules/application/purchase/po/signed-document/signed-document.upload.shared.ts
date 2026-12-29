import { createHash } from "node:crypto";
import {
    PURCHASE_SIGNED_DOCUMENT_MAX_BYTES, PURCHASE_SIGNED_DOCUMENT_MIME_TYPES, type PurchaseSignedDocumentMimeTypeDTO,
} from "@erp/shared/purchase/po/signed-document/signed-document.schema";
import { PURCHASE_ORDER_ERROR_CODE } from "@erp/shared/purchase/po/po.schema";
import { detectDocumentFile } from "../../../../../lib/document-file.js";
import { PayloadTooLargeError, ValidationError } from "../../../../../lib/errors.js";

// Signed PO document: the part reader and the file check (transaction-control plan N5, AB8, S19).
// The approve, the setting-off submit, and the revision approve read their parts here; none copies it.

export type SignedDocumentPartName = "document" | "document_b";

/** A checked signed document file. `mime` and `extension` come from the bytes, never from the client. */
export type ParsedSignedDocument = {
    buffer: Buffer;
    mime: PurchaseSignedDocumentMimeTypeDTO;
    extension: "pdf" | "jpg" | "png";
    size_bytes: number;
    /** Lowercase hex SHA-256 of the bytes. */
    sha256: string;
    /** The client name: at most 255 characters, no control characters. It never reaches the storage key. */
    original_name: string;
};

/** The body limit of a route with one signed document: 50 MB for the file and 1 MB for the text parts and the form overhead (api.md). */
export const SIGNED_DOCUMENT_MAX_BODY_BYTES = PURCHASE_SIGNED_DOCUMENT_MAX_BYTES + 1024 * 1024;

/** True when the request body is a multipart form. The submit route takes JSON or multipart (api.md → Approve with document). */
export const isMultipartRequest = (headers: { get(name: string): string | null | undefined }): boolean =>
    (headers.get("content-type") ?? "").toLowerCase().startsWith("multipart/form-data");

const ORIGINAL_NAME_MAX = 255;
// C0 controls and DEL (S19: no header or log injection through the name).
// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/g;

const refuse = (code: string, part: string, message: string): never => {
    throw new ValidationError(message, [{ path: [part], message }], 422, code);
};

export const cleanOriginalName = (name: string): string => name.replace(CONTROL_CHARACTERS, "").slice(0, ORIGINAL_NAME_MAX);

/**
 * Reads one file part of a parsed multipart body (`c.req.parseBody({ all: true })`) and checks it.
 * 422 SIGNED_DOCUMENT_REQUIRED for an absent, text, or empty part; 422 SIGNED_DOCUMENT_INVALID for two parts or a
 * type that is not PDF, JPEG, or PNG by its bytes (a forged name or MIME, WebP; AB8); 413 FILE_TOO_LARGE above 50 MB.
 */
export async function readSignedDocumentPart(
    body: Record<string, unknown>,
    part: SignedDocumentPartName = "document",
): Promise<ParsedSignedDocument> {
    const value = body[part];
    if (Array.isArray(value)) return refuse(PURCHASE_ORDER_ERROR_CODE.SIGNED_DOCUMENT_INVALID, part, "Kirim satu dokumen bertanda tangan");
    if (!(value instanceof File) || value.size === 0) {
        return refuse(PURCHASE_ORDER_ERROR_CODE.SIGNED_DOCUMENT_REQUIRED, part, "Dokumen PO bertanda tangan wajib dilampirkan");
    }
    if (value.size > PURCHASE_SIGNED_DOCUMENT_MAX_BYTES) throw new PayloadTooLargeError("Ukuran dokumen maksimal 50 MB", "FILE_TOO_LARGE");
    const buffer = Buffer.from(await value.arrayBuffer());
    const detected = detectDocumentFile(buffer, value.type);
    // WebP passes the neutral check, but a signed document allows PDF, JPEG, and PNG only.
    const mime = PURCHASE_SIGNED_DOCUMENT_MIME_TYPES.find((allowed) => allowed === detected?.mime);
    if (detected === null || mime === undefined || detected.extension === "webp") {
        return refuse(PURCHASE_ORDER_ERROR_CODE.SIGNED_DOCUMENT_INVALID, part, "Dokumen harus PDF, JPG, atau PNG dan isinya sesuai format");
    }
    return {
        buffer, mime, extension: detected.extension, size_bytes: buffer.length,
        sha256: createHash("sha256").update(buffer).digest("hex"), original_name: cleanOriginalName(value.name),
    };
}
