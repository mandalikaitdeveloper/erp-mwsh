import { randomUUID } from "node:crypto";
import type { Prisma, PurchaseOrderSignedDocument, PurchaseOrderSignedDocumentSource } from "@prisma/client";
import { logger } from "../../../../../lib/logger.js";
import { deleteObject, putObject } from "../../../../../lib/s3.js";
import { makeSlug } from "../../internal/purchase-order.shared.js";
import type { ParsedSignedDocument } from "./signed-document.upload.shared.js";

// Signed PO document store (transaction-control plan N5, flow.md → Approve with document, L232, L233).
// Order: put the object, run the transaction, delete the object unless the new row keeps it.

/** The key is server generated and never holds the client name (AB8, S19). */
export const signedDocumentKey = (poId: string, extension: string): string =>
    `purchase-signed-documents/${poId}/${randomUUID()}.${extension}`;

/** A failed delete logs the key and never hides the error that started the cleanup. No sweep job reads this log line. */
const discardObject = (key: string): Promise<void> =>
    deleteObject(key).catch((error: unknown) => {
        logger.warn("orphan purchase signed document object", { key, error: error instanceof Error ? error.message : String(error) });
    });

/**
 * Puts the object, then runs `work` (the transaction) with its key. `work` answers `keep: true` when its transaction stored
 * the document row. `keep: false` (a replay found under the lock) deletes the object and returns the result. A throw from
 * `work` (a refusal, a P2002, a transaction error) deletes the object and rethrows the same error.
 * A crash between the put and the commit leaves an orphan object; the log of the put names its key.
 */
export async function withSignedDocumentObject<T>(
    poId: string,
    parsed: ParsedSignedDocument,
    work: (key: string) => Promise<{ keep: boolean; result: T }>,
): Promise<T> {
    const key = signedDocumentKey(poId, parsed.extension);
    await putObject(key, parsed.buffer, parsed.mime);
    let outcome: { keep: boolean; result: T };
    try {
        outcome = await work(key);
    } catch (error) {
        await discardObject(key);
        throw error;
    }
    if (!outcome.keep) await discardObject(key);
    return outcome.result;
}

export type InsertSignedDocumentInput = {
    po_id: string;
    key: string;
    parsed: ParsedSignedDocument;
    source: PurchaseOrderSignedDocumentSource;
    /** The PO revision number after the approval: 0 for APPROVE and PUBLISH. */
    revision_no: number;
    revision_id?: string | undefined;
    uploaded_by: string;
};

/**
 * Inside the caller's transaction, after it locked the PO: sets the old active row inactive (BR4) and inserts the new
 * active row. Earlier rows stay (D11). The partial unique index allows one active row per PO.
 */
export async function insertSignedDocument(tx: Prisma.TransactionClient, input: InsertSignedDocumentInput): Promise<PurchaseOrderSignedDocument> {
    await tx.purchaseOrderSignedDocument.updateMany({
        where: { po_id: input.po_id, is_active: true },
        data: { is_active: false, deactivated_at: new Date() },
    });
    return tx.purchaseOrderSignedDocument.create({ data: {
        slug: makeSlug("posd"), po_id: input.po_id, revision_id: input.revision_id ?? null, revision_no: input.revision_no,
        source: input.source, file_key: input.key, original_name: input.parsed.original_name, mime_type: input.parsed.mime,
        size_bytes: input.parsed.size_bytes, sha256: input.parsed.sha256, uploaded_by: input.uploaded_by,
    } });
}
