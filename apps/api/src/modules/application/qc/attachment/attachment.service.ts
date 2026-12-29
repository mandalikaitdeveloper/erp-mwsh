import { createHash, randomUUID } from "node:crypto";
import { Prisma, type QCIncomingStatus } from "@prisma/client";
import type { QCAttachmentOwnerTypeDTO } from "@erp/shared/enums";
import { PERMISSIONS, type PermissionKey } from "@erp/shared/rbac/permissions";
import prisma from "../../../../config/prisma.js";
import { assertDocumentFile, DOCUMENT_FILE_MAX_BYTES } from "../../../../lib/document-file.js";
import { AppError, BadRequestError, PayloadTooLargeError, ValidationError } from "../../../../lib/errors.js";
import { logger } from "../../../../lib/logger.js";
import { isPrismaUniqueError } from "../../../../lib/prisma-errors.js";
import { presignedFileLink } from "../../../../lib/file-link.js";
import { deleteObject, putObject } from "../../../../lib/s3.js";
import {
    assertPermission,
    assertQcCategory,
    attachmentLocked,
    idempotencyConflict,
    lockItemLotsWithIncomings,
    qcNotFound,
    qcRequestHash,
    qcResultOf,
    arrivalDocumentRequired,
    staleVersion,
    toQcAttachment,
    toQcResultJson,
    writeAuditEvents,
    type QCActor,
    type QCAuditOwner,
    type QCClient,
} from "../internal/qc.shared.js";
import { countActiveHoldFiles, holdOwnerFk, isCorrectedHold, isOpenHold, type HoldRef } from "../internal/hold-lock.shared.js";
import {
    QC_ATTACHMENT_MAX_ACTIVE,
    QC_BA_MAX_ACTIVE,
    QC_BA_MAX_BYTES,
    ResponseQCAttachmentSchema,
    type QueryQCAttachmentDownloadDTO,
    type ResponseQCAttachmentDTO,
    type ResponseQCAttachmentDownloadDTO,
} from "./attachment.schema.js";

// Optional evidence files of one QC document (contract §10). The owner comes from the path; the request
// never carries an owner id. The object upload runs outside the owner lock; metadata is written under it.

export type AttachmentResult = { attachment: ResponseQCAttachmentDTO; replayed: boolean };
export type AttachmentDocumentType = ResponseQCAttachmentDTO["document_type"];
// document_type: required for owner INCOMING; ISSUE accepts only OTHER, DECISION and COUNT only BERITA_ACARA (api.md → Upload request).
type QCAttachmentOwnerType = QCAttachmentOwnerTypeDTO;
export type UploadAttachmentInput = {
    document_type?: AttachmentDocumentType | undefined; title: string; expected_version: number; idempotency_key: string; keeps_opening_version?: boolean | undefined;
};
export type RemoveAttachmentInput = { expected_version: number; idempotency_key: string; reason: string };

// An attachment inherits the read and write permission of its owner document.
const OWNER_PERMISSIONS: Record<QCAttachmentOwnerType, { read: PermissionKey; write: PermissionKey }> = {
    INCOMING: { read: PERMISSIONS.qc.incomingRead, write: PERMISSIONS.qc.incomingCreate },
    ISSUE: { read: PERMISSIONS.qc.issueRead, write: PERMISSIONS.qc.issueWrite },
    DECISION: { read: PERMISSIONS.qc.incomingRead, write: PERMISSIONS.qc.incomingDecide },
    COUNT: { read: PERMISSIONS.qc.incomingRead, write: PERMISSIONS.qc.incomingCount },
};
// Identifier whitelist: the owner type selects a constant table name, never request input. A decision and a count have no version of their
// own: its files take the version of its lot, so an open decision form with an older version answers STALE_VERSION.
const VERSION_TABLES: Record<QCAttachmentOwnerType, Prisma.Sql> = {
    INCOMING: Prisma.raw("qc_incomings"),
    ISSUE: Prisma.raw("qc_issues"),
    DECISION: Prisma.raw("qc_lots"),
    COUNT: Prisma.raw("qc_lots"),
};
const DOCUMENT_LIMITS = { active: QC_ATTACHMENT_MAX_ACTIVE, bytes: DOCUMENT_FILE_MAX_BYTES };
const OWNER_LIMITS: Record<QCAttachmentOwnerType, { active: number; bytes: number }> = {
    INCOMING: DOCUMENT_LIMITS,
    ISSUE: DOCUMENT_LIMITS,
    DECISION: { active: QC_BA_MAX_ACTIVE, bytes: QC_BA_MAX_BYTES },
    COUNT: { active: QC_BA_MAX_ACTIVE, bytes: QC_BA_MAX_BYTES },
};

type SupplierCategory = { is_fragrance: boolean; source: "LOCAL" | "IMPORT" };
/** `version_id` is the row that carries the version: the owner itself, or the lot of a check. */
type Owner = {
    id: string;
    version_id: string;
    suppliers: SupplierCategory[];
    audit: { owner: QCAuditOwner; lot_id?: string };
    /** A cancelled Incoming (BR7), a corrected HOLD (lot-inspection BR57), or a HOLD of a corrected receive takes no new file. */
    is_closed: boolean;
};
/** The owners of a Berita Acara: the HOLD of a quality check (lot-inspection BR51) or of a quantity check (final-decision BR7). */
const isHold = (type: QCAttachmentOwnerType): type is HoldRef["type"] => type === "DECISION" || type === "COUNT";
const supplierSelect = { select: { is_fragrance: true, source: true } } as const;
const lotSupplierSelect = { select: { lot: { select: { incoming: { select: { po: { select: { supplier: supplierSelect } } } } } } } } as const;

const holdSelect = {
    id: true, lot_id: true, incoming_id: true, corrections: { select: { id: true } },
    lot: { select: { receive_corrections: { select: { id: true } }, incoming: { select: { po: { select: { supplier: supplierSelect } } } } } },
} as const;

async function resolveOwner(type: QCAttachmentOwnerType, slug: string): Promise<Owner> {
    if (type === "INCOMING") {
        const row = await prisma.qCIncoming.findUnique({ where: { slug }, select: { id: true, status: true, po: { select: { supplier: supplierSelect } } } });
        if (row) return { id: row.id, version_id: row.id, suppliers: [row.po.supplier], audit: { owner: { incoming_id: row.id } }, is_closed: row.status === "CANCELLED" };
    } else if (isHold(type)) {
        const row = type === "DECISION"
            ? await prisma.qCDecision.findFirst({ where: { slug, result: "HOLD" }, select: holdSelect })
            : await prisma.qCCount.findFirst({ where: { slug, outcome: "HOLD" }, select: holdSelect });
        if (row) {
            return {
                id: row.id, version_id: row.lot_id, suppliers: [row.lot.incoming.po.supplier],
                audit: { owner: { incoming_id: row.incoming_id }, lot_id: row.lot_id }, is_closed: row.corrections.length > 0 || row.lot.receive_corrections.length > 0,
            };
        }
    } else {
        const row = await prisma.qCIssue.findUnique({ where: { slug }, select: { id: true, items: lotSupplierSelect } });
        if (row) return { id: row.id, version_id: row.id, suppliers: row.items.map((item) => item.lot.incoming.po.supplier), audit: { owner: { issue_id: row.id } }, is_closed: false };
    }
    throw qcNotFound("Dokumen pemilik lampiran tidak ditemukan");
}

/**
 * Owner permission (read or write) plus the QC category key of every PO behind the owner. A write on a count needs the
 * Purchase receive key too, as the count itself does (final-decision api.md).
 */
async function authorizeOwner(type: QCAttachmentOwnerType, slug: string, actor: QCActor, access: "read" | "write"): Promise<Owner> {
    const owner = await resolveOwner(type, slug);
    assertPermission(actor, OWNER_PERMISSIONS[type][access]);
    for (const supplier of owner.suppliers) assertQcCategory(actor, supplier, type === "COUNT" && access === "write" ? "receive" : "read");
    return owner;
}

function ownerFk(type: QCAttachmentOwnerType, id: string): { incoming_id: string } | { issue_id: string } | { decision_id: string } | { count_id: string } {
    if (type === "INCOMING") return { incoming_id: id };
    if (type === "ISSUE") return { issue_id: id };
    return holdOwnerFk({ type, id });
}

/** The version row of a HOLD is its lot. */
const holdOf = (type: HoldRef["type"], owner: Owner): HoldRef => ({ type, id: owner.id, lot_id: owner.version_id });

/** Locks the row with the version of the owner. A HOLD locks its Incoming before its lot, as a check does: the audit event needs the Incoming too. */
async function lockOwnerVersion(tx: QCClient, type: QCAttachmentOwnerType, owner: Owner): Promise<number> {
    if (isHold(type)) {
        const [lot] = await lockItemLotsWithIncomings(tx, [owner.version_id]);
        if (!lot) throw qcNotFound("Dokumen pemilik lampiran tidak ditemukan");
        return lot.version;
    }
    const [row] = await tx.$queryRaw<Array<{ version: number }>>`SELECT version FROM ${VERSION_TABLES[type]} WHERE id = ${owner.version_id}::uuid FOR UPDATE`;
    if (!row) throw qcNotFound("Dokumen pemilik lampiran tidak ditemukan");
    return row.version;
}

/** An attachment changes the owner version, never its quantity revision or approval (contract §10). */
async function bumpOwnerVersion(tx: QCClient, type: QCAttachmentOwnerType, owner: Owner): Promise<number> {
    const [row] = await tx.$queryRaw<Array<{ version: number }>>`
        UPDATE ${VERSION_TABLES[type]} SET version = version + 1, updated_at = NOW() AT TIME ZONE 'UTC' WHERE id = ${owner.version_id}::uuid RETURNING version
    `;
    return row!.version;
}

const activeCount = (client: QCClient, type: QCAttachmentOwnerType, ownerId: string) => isHold(type)
    ? countActiveHoldFiles(client, { type, id: ownerId })
    : client.qCAttachment.count({ where: { ...ownerFk(type, ownerId), deleted_at: null } });

async function assertBelowLimit(client: QCClient, type: QCAttachmentOwnerType, ownerId: string): Promise<void> {
    const { active } = OWNER_LIMITS[type];
    if (await activeCount(client, type, ownerId) >= active) throw new BadRequestError(`Maksimal ${active} lampiran aktif per dokumen`, "DOCUMENT_LIMIT_REACHED");
}

const uploadLocked = (type: QCAttachmentOwnerType) => attachmentLocked(
    isHold(type) ? "HOLD yang sudah dikoreksi tidak dapat menerima file baru" : "Incoming yang dibatalkan tidak dapat menerima lampiran baru",
);
const deleteLocked = () => attachmentLocked("Lampiran hanya dapat dihapus sebelum Terima Fisik");
const baDeleteLocked = () => attachmentLocked("BA hanya dapat dihapus selama lot masih HOLD");

/**
 * BR3: an Incoming file has one of its three types. ISSUE keeps OTHER, and a HOLD keeps BERITA_ACARA (lot-inspection BR52).
 * The status is 400, as the request is malformed.
 */
function resolveDocumentType(type: QCAttachmentOwnerType, requested: AttachmentDocumentType | undefined): AttachmentDocumentType {
    const refuse = (message: string) => new ValidationError(message, [{ path: ["document_type"], message }], 400);
    if (type === "INCOMING") {
        if (requested === undefined) throw refuse("Jenis dokumen wajib diisi");
        if (requested === "BERITA_ACARA") throw refuse("Berita Acara hanya untuk lot HOLD");
        return requested;
    }
    if (isHold(type)) {
        if (requested !== undefined && requested !== "BERITA_ACARA") throw refuse("Lot HOLD hanya menerima Berita Acara");
        return "BERITA_ACARA";
    }
    if (requested !== undefined && requested !== "OTHER") throw refuse("Jenis dokumen selain Lainnya hanya untuk kedatangan");
    return "OTHER";
}

/** The status of an Incoming, read after its row lock is held, so a receive that committed first is visible (D14). */
const lockedIncomingStatus = async (tx: QCClient, id: string): Promise<QCIncomingStatus> =>
    (await tx.qCIncoming.findUniqueOrThrow({ where: { id }, select: { status: true } })).status;

/** `is_closed`, read again after the row lock: a cancel or a correction that committed first is visible (D14). */
async function isClosedUnderLock(tx: QCClient, type: QCAttachmentOwnerType, owner: Owner): Promise<boolean> {
    if (type === "INCOMING") return await lockedIncomingStatus(tx, owner.id) === "CANCELLED";
    return isHold(type) && isCorrectedHold(tx, holdOf(type, owner));
}

/** A HOLD whose texts were saved at least once, also when they are cleared now. */
const hasSavedTexts = async (tx: QCClient, hold: HoldRef): Promise<boolean> => await tx.qCHoldAction.count({ where: holdOwnerFk(hold) }) > 0;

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
    const documentType = resolveDocumentType(type, input.document_type);
    const buffer = Buffer.from(await file.arrayBuffer());
    const title = input.title.trim();
    const originalName = file.name.slice(0, 255);
    const hash = qcRequestHash({
        actor_id: actor.id, owner_type: type, owner_slug: ownerSlug, document_type: documentType, title, expected_version: input.expected_version, original_name: originalName,
        mime_type: file.type, size_bytes: file.size, content_sha256: createHash("sha256").update(buffer).digest("hex"),
    });
    const replay = await findUploadReplay(prisma, type, input.idempotency_key, hash);
    if (replay) return { attachment: replay, replayed: true };
    // A retry of a stored upload replays above even after the cancel (S11). A new upload is refused here, before S3;
    // the owner lock repeats the check after its own replay check (BR7).
    if (owner.is_closed) throw uploadLocked(type);
    // Checks outside the lock keep obvious rejections away from S3; the lock repeats the limit check.
    const { bytes } = OWNER_LIMITS[type];
    if (file.size > bytes) throw new PayloadTooLargeError(`Ukuran file maksimal ${bytes / (1024 * 1024)} MB`, "DOCUMENT_FILE_TOO_LARGE");
    const detected = assertDocumentFile(buffer, file.type, file.size);
    await assertBelowLimit(prisma, type, owner.id);

    const key = `qc-attachments/${type.toLowerCase()}/${owner.id}/${randomUUID()}.${detected.extension}`;
    await putObject(key, buffer, detected.mime);
    try {
        const outcome = await prisma.$transaction(async (tx): Promise<{ replay: ResponseQCAttachmentDTO } | { created: ResponseQCAttachmentDTO }> => {
            const version = await lockOwnerVersion(tx, type, owner);
            // A concurrent identical upload committed while this one waited: replay before the version check.
            const concurrent = await findUploadReplay(tx, type, input.idempotency_key, hash);
            if (concurrent) return { replay: concurrent };
            if (await isClosedUnderLock(tx, type, owner)) throw uploadLocked(type);
            // The version of an old tab proves nothing about the texts that the user saw (AB7). The request hash leaves the marker out.
            if (isHold(type) && !input.keeps_opening_version && await hasSavedTexts(tx, holdOf(type, owner))) {
                throw staleVersion("Halaman ini versi lama. Muat ulang halaman, lalu cocokkan BA terbaru sebelum mengunggah.");
            }
            if (version !== input.expected_version) throw staleVersion();
            await assertBelowLimit(tx, type, owner.id);
            const created = await tx.qCAttachment.create({
                data: {
                    slug: `qcat-${randomUUID()}`, owner_type: type, document_type: documentType, ...ownerFk(type, owner.id), title, file_key: key,
                    original_name: originalName, mime_type: detected.mime, size_bytes: file.size, uploaded_by: actor.email,
                    idempotency_key: input.idempotency_key, request_hash: hash,
                },
            });
            const attachment = toQcAttachment(created, await bumpOwnerVersion(tx, type, owner));
            await writeAuditEvents(tx, [{
                event_type: "ATTACHMENT_ADDED", ...owner.audit, actor, source_type: "QC_ATTACHMENT", source_id: created.id,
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

export const download = async (
    type: QCAttachmentOwnerType,
    ownerSlug: string,
    attachmentSlug: string,
    actor: QCActor,
    disposition: NonNullable<QueryQCAttachmentDownloadDTO["disposition"]> = "inline",
): Promise<ResponseQCAttachmentDownloadDTO> => {
    const owner = await authorizeOwner(type, ownerSlug, actor, "read");
    const attachment = await prisma.qCAttachment.findFirst({
        where: { slug: attachmentSlug, owner_type: type, ...ownerFk(type, owner.id), deleted_at: null },
        select: { file_key: true, original_name: true },
    });
    if (!attachment) throw qcNotFound("Lampiran tidak ditemukan");
    // Only the validated enum value reaches the header (AB5).
    return presignedFileLink(attachment, disposition);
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
    const hash = qcRequestHash({ actor_id: actor.id, owner_type: type, owner_slug: ownerSlug, attachment_slug: attachmentSlug, expected_version: input.expected_version, reason });
    try {
        return await prisma.$transaction(async (tx): Promise<AttachmentResult> => {
            const version = await lockOwnerVersion(tx, type, owner);
            const attachment = await tx.qCAttachment.findFirst({ where: { slug: attachmentSlug, owner_type: type, ...ownerFk(type, owner.id) } });
            if (!attachment) throw qcNotFound("Lampiran tidak ditemukan");
            if (attachment.delete_idempotency_key === input.idempotency_key) {
                if (attachment.delete_request_hash !== hash) throw idempotencyConflict();
                return { attachment: await storedResult(tx, "ATTACHMENT_DELETED", attachment.id), replayed: true };
            }
            // BR7: only an arrival that waits for the receive lets a file go. The status is read under the lock the receive also takes (AB4).
            if (type === "INCOMING" && await lockedIncomingStatus(tx, owner.id) !== "AWAITING_RECEIPT") throw deleteLocked();
            if (isHold(type) && (await isClosedUnderLock(tx, type, owner) || !await isOpenHold(tx, holdOf(type, owner)))) throw baDeleteLocked();
            if (version !== input.expected_version) throw staleVersion();
            if (attachment.deleted_at) throw qcNotFound("Lampiran tidak ditemukan");
            // BR5: the last active Surat Jalan (DELIVERY_NOTE, BR15) or Packing List file stays. One count under the lock; no per-row query (T09).
            // PU4 BR11, D13: a shipment arrival (before Terima Fisik) keeps one active Packing List; a Surat Jalan file never replaces it.
            // The T4 trigger branch is the floor under this check. The status is AWAITING_RECEIPT here (the lock check above).
            if (type === "INCOMING" && attachment.document_type === "PACKING_LIST" && attachment.deleted_at === null
                && (await tx.qCIncoming.findUniqueOrThrow({ where: { id: owner.id }, select: { tracking_shipment_id: true } })).tracking_shipment_id !== null) {
                const otherPackingLists = await tx.qCAttachment.count({
                    where: { incoming_id: owner.id, document_type: "PACKING_LIST", deleted_at: null, id: { not: attachment.id } },
                });
                if (otherPackingLists === 0) {
                    const message = "Minimal satu file Packing List harus tetap ada";
                    throw new ValidationError(message, [{ path: ["documents"], message }], 422, "QC_ARRIVAL_DOCUMENT_REQUIRED");
                }
            }
            if (type === "INCOMING" && (attachment.document_type === "DELIVERY_NOTE" || attachment.document_type === "PACKING_LIST")) {
                const others = await tx.qCAttachment.count({
                    where: { incoming_id: owner.id, document_type: { in: ["DELIVERY_NOTE", "PACKING_LIST"] }, deleted_at: null, id: { not: attachment.id } },
                });
                if (others === 0) throw arrivalDocumentRequired("Minimal satu file Surat Jalan atau Packing List harus tetap ada");
            }
            // Tombstone only: the metadata stays for audit; the object follows the retention policy.
            const updated = await tx.qCAttachment.update({
                where: { id: attachment.id },
                data: { deleted_at: new Date(), deleted_by: actor.email, delete_reason: reason, delete_idempotency_key: input.idempotency_key, delete_request_hash: hash },
            });
            const result = toQcAttachment(updated, await bumpOwnerVersion(tx, type, owner));
            await writeAuditEvents(tx, [{
                event_type: "ATTACHMENT_DELETED", ...owner.audit, actor,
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
