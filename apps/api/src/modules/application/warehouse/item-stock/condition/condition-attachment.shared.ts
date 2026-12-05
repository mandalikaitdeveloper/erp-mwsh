import type { Prisma } from "@prisma/client";
import {
    ITEM_STOCK_CONDITION_ATTACHMENT_MAX_COUNT,
    type ResponseItemStockConditionAttachmentUploadDTO,
} from "@erp/shared/warehouse/item-stock/condition/condition-attachment.schema";
import { BadRequestError, ConflictError } from "../../../../../lib/errors.js";
import { hashRequest } from "../../../../../lib/idempotency.js";

// Helpers of the FG condition attachments (api.md → Behavior rules, Attachments; flow.md → Attachment flow; S11). The module client
// is passed in, so the service stays the only file that imports config/prisma (arch D1).

export type RejectAttachmentClient = Pick<Prisma.TransactionClient, "itemStockDocumentAttachment">;

// The columns of one attachment row that the upload answers with. The storage key and the request hash never leave the service.
export const rejectAttachmentSelect = {
    slug: true,
    title: true,
    original_name: true,
    mime_type: true,
    size_bytes: true,
    uploaded_by: true,
    created_at: true,
} as const satisfies Prisma.ItemStockDocumentAttachmentSelect;

export type RejectAttachmentRow = Prisma.ItemStockDocumentAttachmentGetPayload<{ select: typeof rejectAttachmentSelect }>;

// The payload that an upload key stands for (api.md → Behavior rules): title, file name, MIME type, size, and the SHA-256 of the content.
export const rejectAttachmentRequestHash = (payload: {
    title: string;
    original_name: string;
    mime_type: string;
    size_bytes: number;
    content_sha256: string;
}): string =>
    hashRequest([
        "item-stock-reject-attachment",
        payload.title,
        payload.original_name,
        payload.mime_type,
        payload.size_bytes,
        payload.content_sha256,
    ]);

// The upload answer of one row (api.md → Response shapes): `attachment` and `replayed`.
export const rejectAttachmentUploadOf = (row: RejectAttachmentRow, replayed: boolean): ResponseItemStockConditionAttachmentUploadDTO => ({
    attachment: {
        slug: row.slug,
        title: row.title,
        original_name: row.original_name,
        mime_type: row.mime_type as ResponseItemStockConditionAttachmentUploadDTO["attachment"]["mime_type"],
        size_bytes: row.size_bytes,
        uploaded_by: row.uploaded_by,
        created_at: row.created_at,
    },
    replayed,
});

// Returns the first attachment of an identical retry (S11). A different payload on the same key is a conflict.
export async function findRejectAttachmentReplay(
    client: RejectAttachmentClient,
    documentId: string,
    key: string,
    requestHash: string,
): Promise<ResponseItemStockConditionAttachmentUploadDTO | null> {
    const row = await client.itemStockDocumentAttachment.findFirst({
        where: { document_id: documentId, idempotency_key: key },
        select: { request_hash: true, ...rejectAttachmentSelect },
    });
    if (!row) return null;
    if (row.request_hash !== requestHash) {
        throw new ConflictError("Kunci idempotensi sudah dipakai untuk permintaan lain", "IDEMPOTENCY_CONFLICT");
    }
    return rejectAttachmentUploadOf(row, true);
}

// The cap of active attachments per document (api.md → Attachments). The caller decides the lock: the pre-check reads
// without one, the transaction reads under the document row lock (D14, L233).
export async function assertRejectAttachmentCap(client: RejectAttachmentClient, documentId: string): Promise<void> {
    const count = await client.itemStockDocumentAttachment.count({ where: { document_id: documentId } });
    if (count >= ITEM_STOCK_CONDITION_ATTACHMENT_MAX_COUNT) {
        throw new BadRequestError(`Maksimal ${ITEM_STOCK_CONDITION_ATTACHMENT_MAX_COUNT} lampiran per dokumen`, "DOCUMENT_LIMIT_REACHED");
    }
}
