import type { Prisma } from "@prisma/client";
import { BadRequestError, ConflictError } from "../../../../../lib/errors.js";
import { hashRequest } from "../../../../../lib/idempotency.js";
import { logger } from "../../../../../lib/logger.js";
import { deleteObject } from "../../../../../lib/s3.js";

// Shared helpers of the item-stock document attachments (api.md → Attachments; flow.md → Attachment flow; S11). Each document
// module binds them once with its relation field, hash namespace, cap, and log label (documentAttachmentOps). The module client
// is passed in, so the services stay the only files that import config/prisma (arch D1).

// The relation field that owns the attachment row: one per document type (data.md → S7e, item_stock_document_attachments).
export type DocumentAttachmentLink = "document_id" | "outlet_return_id" | "disposal_id";

export type DocumentAttachmentClient = Pick<Prisma.TransactionClient, "itemStockDocumentAttachment">;

// The columns of one attachment row that the upload answers with. The storage key and the request hash never leave the service.
export const documentAttachmentSelect = {
    slug: true,
    title: true,
    original_name: true,
    mime_type: true,
    size_bytes: true,
    uploaded_by: true,
    created_at: true,
} as const satisfies Prisma.ItemStockDocumentAttachmentSelect;

export type DocumentAttachmentRow = Prisma.ItemStockDocumentAttachmentGetPayload<{ select: typeof documentAttachmentSelect }>;

export type DocumentAttachmentRequest = {
    title: string;
    original_name: string;
    mime_type: string;
    size_bytes: number;
    content_sha256: string;
};

export type DocumentAttachmentConfig = {
    link: DocumentAttachmentLink;
    // The first word of the request hash. It keeps the keys of two document types apart (S11).
    hashNamespace: string;
    // The cap of active attachments per document (api.md → Attachments).
    maxCount: number;
    // The text of the orphan log line: `orphan <label> object`.
    label: string;
};

// Binds the attachment helpers of one document type. The services call the bound functions; each module re-exports them.
export function documentAttachmentOps<Mime extends string>(config: DocumentAttachmentConfig) {
    const ownerWhere = (ownerId: string): Prisma.ItemStockDocumentAttachmentWhereInput => {
        if (config.link === "document_id") return { document_id: ownerId };
        if (config.link === "outlet_return_id") return { outlet_return_id: ownerId };
        return { disposal_id: ownerId };
    };

    // The payload that an upload key stands for (api.md → Behavior rules): title, file name, MIME type, size, and the SHA-256.
    const requestHash = (payload: DocumentAttachmentRequest): string =>
        hashRequest([config.hashNamespace, payload.title, payload.original_name, payload.mime_type, payload.size_bytes, payload.content_sha256]);

    // The upload answer of one row (api.md → Response shapes): `attachment` and `replayed`.
    const uploadOf = (row: DocumentAttachmentRow, replayed: boolean) => ({
        attachment: {
            slug: row.slug,
            title: row.title,
            original_name: row.original_name,
            mime_type: row.mime_type as Mime,
            size_bytes: row.size_bytes,
            uploaded_by: row.uploaded_by,
            created_at: row.created_at,
        },
        replayed,
    });

    // Returns the first attachment of an identical retry (S11). A different payload on the same key is a conflict.
    async function findReplay(client: DocumentAttachmentClient, ownerId: string, key: string, hash: string) {
        const row = await client.itemStockDocumentAttachment.findFirst({
            where: { ...ownerWhere(ownerId), idempotency_key: key },
            select: { request_hash: true, ...documentAttachmentSelect },
        });
        if (!row) return null;
        if (row.request_hash !== hash) {
            throw new ConflictError("Kunci idempotensi sudah dipakai untuk permintaan lain", "IDEMPOTENCY_CONFLICT");
        }
        return uploadOf(row, true);
    }

    // The caller decides the lock: the pre-check reads without one, the transaction reads under the document row lock (D14, L233).
    async function assertCap(client: DocumentAttachmentClient, ownerId: string): Promise<void> {
        const count = await client.itemStockDocumentAttachment.count({ where: ownerWhere(ownerId) });
        if (count >= config.maxCount) {
            throw new BadRequestError(`Maksimal ${config.maxCount} lampiran per dokumen`, "DOCUMENT_LIMIT_REACHED");
        }
    }

    // Removes the object of a failed or replayed upload (N8). A failed delete leaves the private, unreferenced object: log only the key.
    async function deleteOrphanObject(fileKey: string): Promise<void> {
        await deleteObject(fileKey).catch(() => logger.warn(`orphan ${config.label} object`, { key: fileKey }));
    }

    return {
        select: documentAttachmentSelect,
        requestHash,
        uploadOf,
        findReplay,
        assertCap,
        deleteOrphanObject,
    };
}
