import { createHash, randomUUID } from "node:crypto";
import { Prisma, type QCAttachmentOwnerType } from "@prisma/client";
import { PERMISSIONS, type PermissionKey } from "@erp/shared/rbac/permissions";
import prisma from "../../../../config/prisma.js";
import { env } from "../../../../config/env.js";
import { assertDocumentFile } from "../../../../lib/document-file.js";
import { AppError, BadRequestError } from "../../../../lib/errors.js";
import { logger } from "../../../../lib/logger.js";
import { isPrismaUniqueError } from "../../../../lib/prisma-errors.js";
import { deleteObject, presignUrl, putObject } from "../../../../lib/s3.js";
import {
    assertPermission,
    assertPurchaseCategory,
    idempotencyConflict,
    qcNotFound,
    qcRequestHash,
    qcResultOf,
    staleVersion,
    toQcAttachment,
    toQcResultJson,
    writeAuditEvents,
    type QCActor,
    type QCAuditOwner,
    type QCClient,
} from "../internal/qc.shared.js";
import {
    QC_ATTACHMENT_MAX_ACTIVE,
    ResponseQCAttachmentSchema,
    type ResponseQCAttachmentDTO,
    type ResponseQCAttachmentDownloadDTO,
} from "./attachment.schema.js";

// Optional evidence files of one QC document (contract §10). The owner comes from the path; the request
// never carries an owner id. The object upload runs outside the owner lock; metadata is written under it.

export type AttachmentResult = { attachment: ResponseQCAttachmentDTO; replayed: boolean };
export type UploadAttachmentInput = { title: string; expected_version: number; idempotency_key: string };
export type RemoveAttachmentInput = { expected_version: number; idempotency_key: string; reason: string };

// An attachment inherits the read and write permission of its owner document.
const OWNER_PERMISSIONS: Record<QCAttachmentOwnerType, { read: PermissionKey; write: PermissionKey }> = {
    INCOMING: { read: PERMISSIONS.qc.incomingRead, write: PERMISSIONS.qc.incomingCreate },
    ISSUE: { read: PERMISSIONS.qc.issueRead, write: PERMISSIONS.qc.issueWrite },
    HANDOVER: { read: PERMISSIONS.qc.handoverRead, write: PERMISSIONS.qc.handoverWrite },
};
// Identifier whitelist: the owner type selects a constant table name, never request input.
const OWNER_TABLES: Record<QCAttachmentOwnerType, Prisma.Sql> = {
    INCOMING: Prisma.raw("qc_incomings"),
    ISSUE: Prisma.raw("qc_issues"),
    HANDOVER: Prisma.raw("qc_handovers"),
};

type SupplierCategory = { is_fragrance: boolean; source: "LOCAL" | "IMPORT" };
type Owner = { id: string; suppliers: SupplierCategory[] };
const supplierSelect = { select: { is_fragrance: true, source: true } } as const;
const lotSupplierSelect = { select: { lot: { select: { incoming: { select: { po: { select: { supplier: supplierSelect } } } } } } } } as const;

async function resolveOwner(type: QCAttachmentOwnerType, slug: string): Promise<Owner> {
    if (type === "INCOMING") {
        const row = await prisma.qCIncoming.findUnique({ where: { slug }, select: { id: true, po: { select: { supplier: supplierSelect } } } });
        if (row) return { id: row.id, suppliers: [row.po.supplier] };
    } else if (type === "ISSUE") {
        const row = await prisma.qCIssue.findUnique({ where: { slug }, select: { id: true, items: lotSupplierSelect } });
        if (row) return { id: row.id, suppliers: row.items.map((item) => item.lot.incoming.po.supplier) };
    } else {
        const row = await prisma.qCHandover.findUnique({ where: { slug }, select: { id: true, items: lotSupplierSelect } });
        if (row) return { id: row.id, suppliers: row.items.map((item) => item.lot.incoming.po.supplier) };
    }
    throw qcNotFound("Dokumen pemilik lampiran tidak ditemukan");
}

/** Owner permission (read or write) plus the Purchase category read key of every PO behind the owner. */
async function authorizeOwner(type: QCAttachmentOwnerType, slug: string, actor: QCActor, access: "read" | "write"): Promise<Owner> {
    const owner = await resolveOwner(type, slug);
    assertPermission(actor, OWNER_PERMISSIONS[type][access]);
    for (const supplier of owner.suppliers) assertPurchaseCategory(actor, supplier, "read");
    return owner;
}

const ownerFk = (type: QCAttachmentOwnerType, id: string) =>
    type === "INCOMING" ? { incoming_id: id } : type === "ISSUE" ? { issue_id: id } : { handover_id: id };
const auditOwner = (type: QCAttachmentOwnerType, id: string): QCAuditOwner =>
    type === "INCOMING" ? { incoming_id: id } : type === "ISSUE" ? { issue_id: id } : { handover_id: id };

async function lockOwnerVersion(tx: QCClient, type: QCAttachmentOwnerType, id: string): Promise<number> {
    const [row] = await tx.$queryRaw<Array<{ version: number }>>`SELECT version FROM ${OWNER_TABLES[type]} WHERE id = ${id}::uuid FOR UPDATE`;
    if (!row) throw qcNotFound("Dokumen pemilik lampiran tidak ditemukan");
    return row.version;
}

/** An attachment changes the owner version, never its quantity revision or approval (contract §10). */
async function bumpOwnerVersion(tx: QCClient, type: QCAttachmentOwnerType, id: string): Promise<number> {
    const [row] = await tx.$queryRaw<Array<{ version: number }>>`
        UPDATE ${OWNER_TABLES[type]} SET version = version + 1, updated_at = NOW() AT TIME ZONE 'UTC' WHERE id = ${id}::uuid RETURNING version
    `;
    return row!.version;
}

const activeCount = (client: QCClient, type: QCAttachmentOwnerType, ownerId: string) =>
    client.qCAttachment.count({ where: { ...ownerFk(type, ownerId), deleted_at: null } });

const limitReached = () => new BadRequestError(`Maksimal ${QC_ATTACHMENT_MAX_ACTIVE} lampiran aktif per dokumen`, "DOCUMENT_LIMIT_REACHED");

/** The first response of an upload or a delete, stored on its audit event (contract §4: a retry returns the first result). */
async function storedResult(client: QCClient, eventType: "ATTACHMENT_ADDED" | "ATTACHMENT_DELETED", attachmentId: string): Promise<ResponseQCAttachmentDTO> {
    const event = await client.qCAuditEvent.findFirst({
        where: { source_type: "QC_ATTACHMENT", source_id: attachmentId, event_type: eventType },
        select: { payload: true },
    });
    return ResponseQCAttachmentSchema.parse(event ? qcResultOf(event.payload) : null);
}

async function findUploadReplay(client: QCClient, type: QCAttachmentOwnerType, key: string, hash: string): Promise<ResponseQCAttachmentDTO | null> {
    const row = await client.qCAttachment.findUnique({
        where: { owner_type_idempotency_key: { owner_type: type, idempotency_key: key } },
        select: { id: true, request_hash: true },
    });
    if (!row) return null;
    if (row.request_hash !== hash) throw idempotencyConflict();
    return storedResult(client, "ATTACHMENT_ADDED", row.id);
}

const discard = (key: string) => deleteObject(key).catch(() => logger.warn("orphan QC attachment object", { key }));

export const upload = async (
    type: QCAttachmentOwnerType,
    ownerSlug: string,
    input: UploadAttachmentInput,
    file: File,
    actor: QCActor,
): Promise<AttachmentResult> => {
    const owner = await authorizeOwner(type, ownerSlug, actor, "write");
    const buffer = Buffer.from(await file.arrayBuffer());
    const title = input.title.trim();
    const originalName = file.name.slice(0, 255);
    const hash = qcRequestHash({
        owner_type: type, owner_slug: ownerSlug, title, expected_version: input.expected_version, original_name: originalName,
        mime_type: file.type, size_bytes: file.size, content_sha256: createHash("sha256").update(buffer).digest("hex"),
    });
    const replay = await findUploadReplay(prisma, type, input.idempotency_key, hash);
    if (replay) return { attachment: replay, replayed: true };
    // Checks outside the lock keep obvious rejections away from S3; the lock repeats the limit check.
    const detected = assertDocumentFile(buffer, file.type, file.size);
    if (await activeCount(prisma, type, owner.id) >= QC_ATTACHMENT_MAX_ACTIVE) throw limitReached();

    const key = `qc-attachments/${type.toLowerCase()}/${owner.id}/${randomUUID()}.${detected.extension}`;
    await putObject(key, buffer, detected.mime);
    try {
        const outcome = await prisma.$transaction(async (tx): Promise<{ replay: ResponseQCAttachmentDTO } | { created: ResponseQCAttachmentDTO }> => {
            const version = await lockOwnerVersion(tx, type, owner.id);
            // A concurrent identical upload committed while this one waited: replay before the version check.
            const concurrent = await findUploadReplay(tx, type, input.idempotency_key, hash);
            if (concurrent) return { replay: concurrent };
            if (version !== input.expected_version) throw staleVersion();
            if (await activeCount(tx, type, owner.id) >= QC_ATTACHMENT_MAX_ACTIVE) throw limitReached();
            const created = await tx.qCAttachment.create({
                data: {
                    slug: `qcat-${randomUUID()}`, owner_type: type, ...ownerFk(type, owner.id), title, file_key: key,
                    original_name: originalName, mime_type: detected.mime, size_bytes: file.size, uploaded_by: actor.email,
                    idempotency_key: input.idempotency_key, request_hash: hash,
                },
            });
            const attachment = toQcAttachment(created, await bumpOwnerVersion(tx, type, owner.id));
            await writeAuditEvents(tx, [{
                event_type: "ATTACHMENT_ADDED", owner: auditOwner(type, owner.id), actor, source_type: "QC_ATTACHMENT", source_id: created.id,
                payload: { title, mime_type: detected.mime, size_bytes: file.size, result: toQcResultJson(attachment) },
            }]);
            return { created: attachment };
        });
        if ("replay" in outcome) {
            // The first request owns the stored object; remove the object of this retry.
            await discard(key);
            return { attachment: outcome.replay, replayed: true };
        }
        return { attachment: outcome.created, replayed: false };
    } catch (error) {
        // Metadata never points at a missing object, and a failed metadata write leaves no orphan object.
        await discard(key);
        if (!(error instanceof AppError) && isPrismaUniqueError(error)) {
            const concurrent = await findUploadReplay(prisma, type, input.idempotency_key, hash);
            if (concurrent) return { attachment: concurrent, replayed: true };
        }
        throw error;
    }
};

export const download = async (type: QCAttachmentOwnerType, ownerSlug: string, attachmentSlug: string, actor: QCActor): Promise<ResponseQCAttachmentDownloadDTO> => {
    const owner = await authorizeOwner(type, ownerSlug, actor, "read");
    const attachment = await prisma.qCAttachment.findFirst({
        where: { slug: attachmentSlug, owner_type: type, ...ownerFk(type, owner.id), deleted_at: null },
        select: { file_key: true, original_name: true },
    });
    if (!attachment) throw qcNotFound("Lampiran tidak ditemukan");
    const ttl = env.S3_PRESIGNED_TTL_SEC;
    // RFC 5987 encoding keeps quotes, CR/LF and other control characters in original_name out of the header.
    const contentDisposition = `inline; filename*=UTF-8''${encodeURIComponent(attachment.original_name || "lampiran")}`;
    return { url: presignUrl(attachment.file_key, ttl, { contentDisposition }), expires_at: new Date(Date.now() + ttl * 1000) };
};

export const remove = async (
    type: QCAttachmentOwnerType,
    ownerSlug: string,
    attachmentSlug: string,
    input: RemoveAttachmentInput,
    actor: QCActor,
): Promise<AttachmentResult> => {
    const owner = await authorizeOwner(type, ownerSlug, actor, "write");
    const reason = input.reason.trim();
    const hash = qcRequestHash({ owner_type: type, owner_slug: ownerSlug, attachment_slug: attachmentSlug, expected_version: input.expected_version, reason });
    try {
        return await prisma.$transaction(async (tx): Promise<AttachmentResult> => {
            const version = await lockOwnerVersion(tx, type, owner.id);
            const attachment = await tx.qCAttachment.findFirst({ where: { slug: attachmentSlug, owner_type: type, ...ownerFk(type, owner.id) } });
            if (!attachment) throw qcNotFound("Lampiran tidak ditemukan");
            if (attachment.delete_idempotency_key === input.idempotency_key) {
                if (attachment.delete_request_hash !== hash) throw idempotencyConflict();
                return { attachment: await storedResult(tx, "ATTACHMENT_DELETED", attachment.id), replayed: true };
            }
            if (version !== input.expected_version) throw staleVersion();
            if (attachment.deleted_at) throw qcNotFound("Lampiran tidak ditemukan");
            // Tombstone only: the metadata stays for audit; the object follows the retention policy.
            const updated = await tx.qCAttachment.update({
                where: { id: attachment.id },
                data: { deleted_at: new Date(), deleted_by: actor.email, delete_reason: reason, delete_idempotency_key: input.idempotency_key, delete_request_hash: hash },
            });
            const result = toQcAttachment(updated, await bumpOwnerVersion(tx, type, owner.id));
            await writeAuditEvents(tx, [{
                event_type: "ATTACHMENT_DELETED", owner: auditOwner(type, owner.id), actor,
                source_type: "QC_ATTACHMENT", source_id: attachment.id, payload: { reason, result: toQcResultJson(result) },
            }]);
            return { attachment: result, replayed: false };
        });
    } catch (err) {
        // The delete key is unique per owner type; reusing it on another attachment is a conflict.
        if (!(err instanceof AppError) && isPrismaUniqueError(err)) throw idempotencyConflict();
        throw err;
    }
};
