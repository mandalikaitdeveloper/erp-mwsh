import type { Prisma } from "@prisma/client";
import {
    ITEM_STOCK_OUTLET_RETURN_ATTACHMENT_MAX_COUNT,
    type ResponseItemStockOutletReturnAttachmentUploadDTO,
} from "@erp/shared/warehouse/item-stock/outlet-return/outlet-return-attachment.schema";
import { BadRequestError, ConflictError } from "../../../../../lib/errors.js";
import { hashRequest } from "../../../../../lib/idempotency.js";

// Helpers of the outlet return attachments (api.md → S7e delta, Attachments; flow.md → Attachment flow; S11). The file lives on the
// receipt through `outlet_return_id`, and `document_id` stays null (data.md → S7e, item_stock_document_attachments).

export type OutletReturnAttachmentClient = Pick<Prisma.TransactionClient, "itemStockDocumentAttachment">;

// The columns of one attachment row that the upload answers with. The storage key and the request hash never leave the service.
export const outletReturnAttachmentSelect = {
    slug: true,
    title: true,
    original_name: true,
    mime_type: true,
    size_bytes: true,
    uploaded_by: true,
    created_at: true,
} as const satisfies Prisma.ItemStockDocumentAttachmentSelect;

export type OutletReturnAttachmentRow = Prisma.ItemStockDocumentAttachmentGetPayload<{ select: typeof outletReturnAttachmentSelect }>;

// The payload that an upload key stands for: title, file name, MIME type, size, and the SHA-256 of the content.
export const outletReturnAttachmentRequestHash = (payload: {
    title: string;
    original_name: string;
    mime_type: string;
    size_bytes: number;
    content_sha256: string;
}): string =>
    hashRequest([
        "item-stock-outlet-return-attachment",
        payload.title,
        payload.original_name,
        payload.mime_type,
        payload.size_bytes,
        payload.content_sha256,
    ]);

// The upload answer of one row (api.md → Response shapes): `attachment` and `replayed`.
export const outletReturnAttachmentUploadOf = (
    row: OutletReturnAttachmentRow,
    replayed: boolean,
): ResponseItemStockOutletReturnAttachmentUploadDTO => ({
    attachment: {
        slug: row.slug,
        title: row.title,
        original_name: row.original_name,
        mime_type: row.mime_type as ResponseItemStockOutletReturnAttachmentUploadDTO["attachment"]["mime_type"],
        size_bytes: row.size_bytes,
        uploaded_by: row.uploaded_by,
        created_at: row.created_at,
    },
    replayed,
});

// Returns the first attachment of an identical retry (S11). A different payload on the same key is a conflict.
export async function findOutletReturnAttachmentReplay(
    client: OutletReturnAttachmentClient,
    outletReturnId: string,
    key: string,
    requestHash: string,
): Promise<ResponseItemStockOutletReturnAttachmentUploadDTO | null> {
    const row = await client.itemStockDocumentAttachment.findFirst({
        where: { outlet_return_id: outletReturnId, idempotency_key: key },
        select: { request_hash: true, ...outletReturnAttachmentSelect },
    });
    if (!row) return null;
    if (row.request_hash !== requestHash) {
        throw new ConflictError("Kunci idempotensi sudah dipakai untuk permintaan lain", "IDEMPOTENCY_CONFLICT");
    }
    return outletReturnAttachmentUploadOf(row, true);
}

// The cap of active attachments per receipt (api.md → Attachments). The caller decides the lock: the pre-check reads without one,
// the transaction reads under the receipt row lock (D14, L233).
export async function assertOutletReturnAttachmentCap(client: OutletReturnAttachmentClient, outletReturnId: string): Promise<void> {
    const count = await client.itemStockDocumentAttachment.count({ where: { outlet_return_id: outletReturnId } });
    if (count >= ITEM_STOCK_OUTLET_RETURN_ATTACHMENT_MAX_COUNT) {
        throw new BadRequestError(`Maksimal ${ITEM_STOCK_OUTLET_RETURN_ATTACHMENT_MAX_COUNT} lampiran per dokumen`, "DOCUMENT_LIMIT_REACHED");
    }
}
