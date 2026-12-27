import { createHash, randomUUID } from "node:crypto";
import type { Prisma, PurchaseOrderStatus } from "@prisma/client";
import { prisma } from "../../../../../config/prisma.js";
import { env } from "../../../../../config/env.js";
import { jakartaDay } from "../../../../../lib/business-day.js";
import { BadRequestError, NotFoundError, PayloadTooLargeError, ValidationError } from "../../../../../lib/errors.js";
import { assertSameRequest, hashRequest } from "../../../../../lib/idempotency.js";
import { logger } from "../../../../../lib/logger.js";
import { isPrismaUniqueError } from "../../../../../lib/prisma-errors.js";
import { buildContentDisposition, deleteObject, presignUrl, putObject } from "../../../../../lib/s3.js";
import type { RequestUser } from "../../../../../types/index.js";
import { makeSlug } from "../../internal/purchase-order.shared.js";
import { assertPurchaseOrderPermission, lockPurchaseOrder, MUTABLE_ORDERED_PO_STATUSES, supplierFromLockedPo } from "../../internal/purchase-order.shared.js";
import {
    PURCHASE_TERM_DOCUMENT_MAX_ACTIVE, PURCHASE_TERM_DOCUMENT_MAX_BYTES,
    type RequestPurchaseOrderTermDocumentDTO, type RequestPurchaseOrderTermDocumentDeleteDTO,
    type ResponsePurchaseOrderTermDocumentDTO, type ResponsePurchaseOrderTermDocumentDownloadDTO,
} from "./term-document.schema.js";
import { detectTermDocumentFile, toTermDocumentDTO, type UploadTermDocumentResult } from "./term-document.utils.js";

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

const IDEMPOTENCY_CODE = "IDEMPOTENCY_CONFLICT";

const fieldError = (path: string, message: string): ValidationError => new ValidationError(message, [{ path: [path], message }]);

/** BR11: SUPPLIER_INVOICE needs both fields; the other types store none. The date is a Jakarta day, not after today. */
function resolveInvoiceFields(input: RequestPurchaseOrderTermDocumentDTO): { invoiceNumber: string | null; invoiceDay: string | null } {
    if (input.document_type !== "SUPPLIER_INVOICE") return { invoiceNumber: null, invoiceDay: null };
    const invoiceNumber = input.invoice_number?.trim() ?? "";
    if (invoiceNumber === "") throw fieldError("invoice_number", "Nomor invoice wajib diisi");
    if (input.invoice_date === undefined || input.invoice_date === "") throw fieldError("invoice_date", "Tanggal invoice wajib diisi");
    // Defense in depth: the shared schema checks the same format; a direct caller must not reach the database with a bad day.
    const invoiceDate = new Date(`${input.invoice_date}T00:00:00.000Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.invoice_date) || Number.isNaN(invoiceDate.getTime()) || invoiceDate.toISOString().slice(0, 10) !== input.invoice_date) {
        throw fieldError("invoice_date", "Tanggal invoice harus berformat YYYY-MM-DD");
    }
    if (invoiceDate.getTime() > jakartaDay(new Date()).getTime()) {
        throw fieldError("invoice_date", "Tanggal invoice tidak boleh setelah hari ini");
    }
    return { invoiceNumber, invoiceDay: input.invoice_date };
}

export const uploadTermDocument = async (
    slug: string,
    termSlug: string,
    input: RequestPurchaseOrderTermDocumentDTO,
    file: File,
    actor: RequestUser,
    actorEmail: string,
): Promise<UploadTermDocumentResult> => {
    // Pre-checks run outside the PO lock so obvious rejections never reach S3; the same checks repeat under the lock below.
    const po = await prisma.purchaseOrder.findUnique({ where: { slug }, select: { id: true, status: true, supplier: { select: { source: true, is_fragrance: true } } } });
    if (!po) throw new NotFoundError("Purchase Order tidak ditemukan");
    assertPurchaseOrderPermission(actor, po.supplier, "document");
    if (file.size === 0) throw new ValidationError("File dokumen kosong", [{ path: ["file"], message: "File dokumen kosong" }]);
    if (file.size > PURCHASE_TERM_DOCUMENT_MAX_BYTES) throw new PayloadTooLargeError("Ukuran dokumen maksimal 50 MB", "FILE_TOO_LARGE");
    const buffer = Buffer.from(await file.arrayBuffer());

    // S11: one canonical (lowercase) key for the lookup, the stored row, and the scope.
    const idempotencyKey = input.idempotency_key.toLowerCase();
    const title = input.title.trim();
    const { invoiceNumber, invoiceDay } = resolveInvoiceFields(input);
    const requestHash = hashRequest([termSlug, input.document_type, title, invoiceNumber, invoiceDay, createHash("sha256").update(buffer).digest("hex")]);
    const scope = { po_id_uploaded_by_idempotency_key: { po_id: po.id, uploaded_by: actorEmail, idempotency_key: idempotencyKey } };
    const replayOf = async (client: DocumentClient): Promise<UploadTermDocumentResult | null> => {
        const existing = await client.purchaseOrderPaymentTermDocument.findUnique({ where: scope });
        if (!existing) return null;
        assertSameRequest(existing.request_hash ?? "", requestHash, IDEMPOTENCY_CODE);
        return { document: toTermDocumentDTO(existing), replayed: true };
    };

    // L232: the replay runs before every state guard, so it passes at the limit and after a status change.
    const replay = await replayOf(prisma);
    if (replay) return replay;
    await assertTermAcceptsDocuments(prisma, po.id, po.status, termSlug);
    await assertBelowDocumentLimit(prisma, po.id, termSlug);
    const detected = detectTermDocumentFile(buffer, file.type);
    if (!detected) {
        throw new ValidationError("Format dokumen harus PDF, JPEG, PNG, atau WebP", [{ path: ["file"], message: "Format dokumen tidak didukung atau isi file tidak sesuai" }]);
    }

    // S3 first (outside the PO lock); the DB row must never point at a missing object.
    const key = `purchase-term-documents/${po.id}/${randomUUID()}.${detected.extension}`;
    await putObject(key, buffer, detected.mime);
    const removeNewObject = () => deleteObject(key).catch(() => logger.warn("orphan purchase term document object", { key }));
    try {
        const result = await prisma.$transaction(async (tx): Promise<UploadTermDocumentResult> => {
            const locked = await lockPurchaseOrder(tx, slug);
            assertPurchaseOrderPermission(actor, supplierFromLockedPo(locked), "document");
            const raced = await replayOf(tx);
            if (raced) return raced;
            await assertTermAcceptsDocuments(tx, locked.id, locked.status, termSlug);
            await assertBelowDocumentLimit(tx, locked.id, termSlug);
            const created = await tx.purchaseOrderPaymentTermDocument.create({ data: {
                slug: makeSlug("potd"), po_id: locked.id, term_slug: termSlug, document_type: input.document_type,
                title, file_key: key, original_name: file.name.slice(0, 255), mime_type: detected.mime,
                size_bytes: file.size, uploaded_by: actorEmail,
                invoice_number: invoiceNumber, invoice_date: invoiceDay === null ? null : new Date(`${invoiceDay}T00:00:00.000Z`),
                idempotency_key: idempotencyKey, request_hash: requestHash,
            } });
            await tx.purchaseOrderChange.create({ data: {
                po_id: locked.id, type: "PAYMENT_TERM_DOCUMENT_ADDED", reason: null, created_by: actorEmail,
                before: { version: locked.version },
                after: { version: locked.version, term_slug: termSlug, document_slug: created.slug, document_type: created.document_type, title: created.title },
            } });
            return { document: toTermDocumentDTO(created), replayed: false };
        });
        // A replay found under the lock means this attempt's object is not referenced.
        if (result.replayed) await removeNewObject();
        return result;
    } catch (error) {
        await removeNewObject();
        // L393: after a lost unique race, re-read by scope and key; another hash is IDEMPOTENCY_CONFLICT.
        if (isPrismaUniqueError(error)) {
            const winner = await replayOf(prisma);
            if (winner) return winner;
        }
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
    const contentDisposition = buildContentDisposition("inline", document.original_name, "dokumen");
    return { url: presignUrl(document.file_key, ttl, { contentDisposition }), expires_at: new Date(Date.now() + ttl * 1000) };
};
