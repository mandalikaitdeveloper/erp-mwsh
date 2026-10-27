import { randomUUID } from "node:crypto";
import type { Prisma, PurchaseOrderStatus } from "@prisma/client";
import { prisma } from "../../../../../config/prisma.js";
import { env } from "../../../../../config/env.js";
import { BadRequestError, NotFoundError, PayloadTooLargeError, ValidationError } from "../../../../../lib/errors.js";
import { logger } from "../../../../../lib/logger.js";
import { deleteObject, presignUrl, putObject } from "../../../../../lib/s3.js";
import type { RequestUser } from "../../../../../types/index.js";
import { makeSlug } from "../../internal/purchase-order.shared.js";
import { assertPurchaseOrderPermission, lockPurchaseOrder, MUTABLE_ORDERED_PO_STATUSES, supplierFromLockedPo } from "../../internal/purchase-order.shared.js";
import {
    PURCHASE_TERM_DOCUMENT_MAX_ACTIVE, PURCHASE_TERM_DOCUMENT_MAX_BYTES,
    type RequestPurchaseOrderTermDocumentDTO, type RequestPurchaseOrderTermDocumentDeleteDTO,
    type ResponsePurchaseOrderTermDocumentDTO, type ResponsePurchaseOrderTermDocumentDownloadDTO,
} from "./term-document.schema.js";
import { detectTermDocumentFile, toTermDocumentDTO } from "./term-document.utils.js";

type DocumentClient = Pick<Prisma.TransactionClient, "purchaseOrderPaymentTerm" | "purchaseOrderPaymentTermDocument">;

async function assertTermAcceptsDocuments(client: DocumentClient, poId: string, status: PurchaseOrderStatus, termSlug: string): Promise<void> {
    if (!MUTABLE_ORDERED_PO_STATUSES.includes(status)) {
        throw new ValidationError("Dokumen termin tidak dapat diubah pada status Purchase Order ini");
    }
    const term = await client.purchaseOrderPaymentTerm.findFirst({ where: { po_id: poId, slug: termSlug }, select: { id: true } });
    if (!term) throw new NotFoundError("Termin pembayaran tidak ditemukan");
}

async function assertBelowDocumentLimit(client: DocumentClient, poId: string, termSlug: string): Promise<void> {
    const active = await client.purchaseOrderPaymentTermDocument.count({ where: { po_id: poId, term_slug: termSlug, deleted_at: null } });
    if (active >= PURCHASE_TERM_DOCUMENT_MAX_ACTIVE) {
        throw new BadRequestError(`Maksimal ${PURCHASE_TERM_DOCUMENT_MAX_ACTIVE} dokumen aktif per termin`, "PAYMENT_TERM_DOCUMENT_LIMIT");
    }
}

export const uploadTermDocument = async (
    slug: string,
    termSlug: string,
    input: RequestPurchaseOrderTermDocumentDTO,
    file: File,
    actor: RequestUser,
    actorEmail: string,
): Promise<ResponsePurchaseOrderTermDocumentDTO> => {
    // Pre-checks run outside the PO lock so obvious rejections never reach S3; the same checks repeat under the lock below.
    const po = await prisma.purchaseOrder.findUnique({ where: { slug }, select: { id: true, status: true, supplier: { select: { source: true, is_fragrance: true } } } });
    if (!po) throw new NotFoundError("Purchase Order tidak ditemukan");
    assertPurchaseOrderPermission(actor, po.supplier, "document");
    await assertTermAcceptsDocuments(prisma, po.id, po.status, termSlug);
    await assertBelowDocumentLimit(prisma, po.id, termSlug);
    if (file.size === 0) throw new ValidationError("File dokumen kosong", [{ path: ["file"], message: "File dokumen kosong" }]);
    if (file.size > PURCHASE_TERM_DOCUMENT_MAX_BYTES) throw new PayloadTooLargeError("Ukuran dokumen maksimal 50 MB", "FILE_TOO_LARGE");
    const buffer = Buffer.from(await file.arrayBuffer());
    const detected = detectTermDocumentFile(buffer, file.type);
    if (!detected) {
        throw new ValidationError("Format dokumen harus PDF, JPEG, PNG, atau WebP", [{ path: ["file"], message: "Format dokumen tidak didukung atau isi file tidak sesuai" }]);
    }

    // S3 first (outside the PO lock); the DB row must never point at a missing object.
    const key = `purchase-term-documents/${po.id}/${randomUUID()}.${detected.extension}`;
    await putObject(key, buffer, detected.mime);
    try {
        const row = await prisma.$transaction(async (tx) => {
            const locked = await lockPurchaseOrder(tx, slug);
            assertPurchaseOrderPermission(actor, supplierFromLockedPo(locked), "document");
            await assertTermAcceptsDocuments(tx, locked.id, locked.status, termSlug);
            await assertBelowDocumentLimit(tx, locked.id, termSlug);
            const created = await tx.purchaseOrderPaymentTermDocument.create({ data: {
                slug: makeSlug("potd"), po_id: locked.id, term_slug: termSlug, document_type: input.document_type,
                title: input.title.trim(), file_key: key, original_name: file.name.slice(0, 255), mime_type: detected.mime,
                size_bytes: file.size, uploaded_by: actorEmail,
            } });
            await tx.purchaseOrderChange.create({ data: {
                po_id: locked.id, type: "PAYMENT_TERM_DOCUMENT_ADDED", reason: null, created_by: actorEmail,
                before: { version: locked.version },
                after: { version: locked.version, term_slug: termSlug, document_slug: created.slug, document_type: created.document_type, title: created.title },
            } });
            return created;
        });
        return toTermDocumentDTO(row);
    } catch (error) {
        await deleteObject(key).catch(() => logger.warn("orphan purchase term document object", { key }));
        throw error;
    }
};

export const removeTermDocument = async (
    slug: string,
    termSlug: string,
    documentSlug: string,
    body: RequestPurchaseOrderTermDocumentDeleteDTO,
    actor: RequestUser,
    actorEmail: string,
): Promise<ResponsePurchaseOrderTermDocumentDTO> =>
    prisma.$transaction(async (tx) => {
        const po = await lockPurchaseOrder(tx, slug);
        assertPurchaseOrderPermission(actor, supplierFromLockedPo(po), "document");
        if (!MUTABLE_ORDERED_PO_STATUSES.includes(po.status)) {
            throw new ValidationError("Dokumen termin tidak dapat diubah pada status Purchase Order ini");
        }
        const document = await tx.purchaseOrderPaymentTermDocument.findFirst({ where: { slug: documentSlug, po_id: po.id, term_slug: termSlug, deleted_at: null } });
        if (!document) throw new NotFoundError("Dokumen tidak ditemukan");
        const reason = body.reason.trim();
        const updated = await tx.purchaseOrderPaymentTermDocument.updateMany({
            where: { id: document.id, deleted_at: null },
            data: { deleted_at: new Date(), deleted_by: actorEmail, delete_reason: reason },
        });
        if (updated.count !== 1) throw new NotFoundError("Dokumen tidak ditemukan");
        await tx.purchaseOrderChange.create({ data: {
            po_id: po.id, type: "PAYMENT_TERM_DOCUMENT_REMOVED", reason, created_by: actorEmail,
            before: { version: po.version },
            after: { version: po.version, term_slug: termSlug, document_slug: document.slug, document_type: document.document_type, title: document.title },
        } });
        return toTermDocumentDTO(document);
    });

export const getTermDocumentDownload = async (
    slug: string,
    termSlug: string,
    documentSlug: string,
    actor: RequestUser,
): Promise<ResponsePurchaseOrderTermDocumentDownloadDTO> => {
    // Category check runs before the lookup so a caller without read access cannot probe which document slugs exist.
    const po = await prisma.purchaseOrder.findUnique({
        where: { slug },
        select: { supplier: { select: { source: true, is_fragrance: true } } },
    });
    if (!po) throw new NotFoundError("PO tidak ditemukan");
    assertPurchaseOrderPermission(actor, po.supplier, "read");
    const document = await prisma.purchaseOrderPaymentTermDocument.findFirst({
        where: { slug: documentSlug, term_slug: termSlug, deleted_at: null, po: { slug } },
        select: { file_key: true, original_name: true },
    });
    if (!document) throw new NotFoundError("Dokumen tidak ditemukan");
    const ttl = env.S3_PRESIGNED_TTL_SEC;
    // RFC 5987 encoding keeps quotes, CR/LF and other control characters in original_name out of the header.
    const contentDisposition = `inline; filename*=UTF-8''${encodeURIComponent(document.original_name || "dokumen")}`;
    return { url: presignUrl(document.file_key, ttl, { contentDisposition }), expires_at: new Date(Date.now() + ttl * 1000) };
};
