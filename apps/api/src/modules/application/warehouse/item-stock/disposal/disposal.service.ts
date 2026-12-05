import { createHash, randomUUID } from "node:crypto";
import { Prisma, type ItemType } from "@prisma/client";
import type {
    RequestItemStockDisposalAttachmentDTO,
    ResponseItemStockDisposalAttachmentDownloadDTO,
    ResponseItemStockDisposalAttachmentUploadDTO,
} from "@erp/shared/warehouse/item-stock/disposal/disposal-attachment.schema";
import type {
    QueryItemStockDisposalDTO,
    QueryItemStockDisposalItemOptionDTO,
    RequestItemStockDisposalApproveDTO,
    RequestItemStockDisposalCancelDTO,
    RequestItemStockDisposalDTO,
    RequestItemStockDisposalUpdateDTO,
    ResponseItemStockDisposalDocumentDTO,
    ResponseItemStockDisposalItemOptionDTO,
    ResponseItemStockDisposalListDTO,
} from "@erp/shared/warehouse/item-stock/disposal/disposal.schema";
import { conditionDateBounds } from "@erp/shared/warehouse/item-stock/condition/condition-date";
import prisma from "../../../../../config/prisma.js";
import { env } from "../../../../../config/env.js";
import { assertDocumentFile } from "../../../../../lib/document-file.js";
import { AppError, BadRequestError, ConflictError, NotFoundError } from "../../../../../lib/errors.js";
import {
    changeItemStockReservations,
    lockItemStockItems,
    lockItemStockWarehouse,
    postItemStockEntries,
    type ItemStockReservationEntry,
} from "../../../../../lib/item-stock-ledger.js";
import { logger } from "../../../../../lib/logger.js";
import { jakartaToday } from "../../../../../lib/outlet-safety-stock.js";
import { isPrismaUniqueError } from "../../../../../lib/prisma-errors.js";
import { deleteObject, generateKey, presignUrl, putObject } from "../../../../../lib/s3.js";
import { nextStockDocumentNumber } from "../../../../../lib/stock-document-number.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import { beginItemStockRead, ITEM_STOCK_READ_TX } from "../stock/stock-read.shared.js";
import {
    assertDisposalAttachmentCap,
    disposalAttachmentRequestHash,
    disposalAttachmentSelect,
    disposalAttachmentUploadOf,
    findDisposalAttachmentReplay,
} from "./disposal-attachment.shared.js";
import {
    countDisposals,
    disposalItemOptions,
    disposalListWhere,
    pageDisposals,
    readDisposalDocument,
} from "./disposal-read.shared.js";
import {
    assertDisposalWaiting,
    disposalCreateRequestHash,
    disposalCreateScope,
    findDisposalReplay,
    reservationDeltas,
    staleVersionError,
    type DisposalActor,
} from "./disposal-write.shared.js";

// Disposal "Pemusnahan" of FG reject stock (api.md → S7e delta; flow.md → S7e, Disposal lifecycle; README BR70, BR72, BR73).
// A create, an edit, and a cancel move only the REJECT reservation. An approval posts OUT of REJECT for each line and releases
// the reservation. The ledger refuses a reservation that grows, and an approval, at a frozen Warehouse (BR73). A cancel releases.

export type DisposalWriteResult = { document: ResponseItemStockDisposalDocumentDTO; replayed: boolean };

type TransactionOutcome = { replay: ResponseItemStockDisposalDocumentDTO } | { documentId: string };

// Waits for a lock held by another posting (flow.md → Lock order), as the other stock writes do (condition.service.ts WRITE_TX).
const WRITE_TX = { maxWait: 10_000, timeout: 30_000 };

const documentNotFound = () => new NotFoundError("Dokumen pemusnahan tidak ditemukan", "STOCK_DOCUMENT_NOT_FOUND");
const itemNotFound = () => new NotFoundError("Item tidak ditemukan", "STOCK_ITEM_NOT_FOUND");
const locationNotFound = () => new NotFoundError("Gudang tidak ditemukan", "STOCK_LOCATION_NOT_FOUND");
const locationInvalid = () => new BadRequestError("Gudang tidak dapat dipakai untuk stok item", "STOCK_LOCATION_INVALID");
const conditionItemInvalid = () => new BadRequestError("Kondisi ini hanya untuk item FG", "STOCK_CONDITION_INVALID");

// The window of the document date (README BR15, AC98): one code, two messages (api.md → Error cases).
function assertDateWindow(occurredOn: string, now: Date): void {
    const bounds = conditionDateBounds(jakartaToday(now));
    if (occurredOn > bounds.max) {
        throw new BadRequestError("Tanggal tidak boleh melewati hari ini", "STOCK_DATE_INVALID");
    }
    if (occurredOn < bounds.min) {
        throw new BadRequestError("Tanggal kejadian maksimal 6 bulan ke belakang", "STOCK_DATE_INVALID");
    }
}

// The month key of the document number: the Asia/Jakarta month, `YYYYMM` (flow.md → Document number, SOP 36).
const jakartaMonthKey = (now: Date): string => jakartaToday(now).slice(0, 7).replace("-", "");

// The replay read outside a posting transaction (WB-F2). It runs in one read-only RepeatableRead snapshot (L389).
const replayInSnapshot = (scope: string, key: string, requestHash: string) =>
    prisma.$transaction(async (tx) => {
        await beginItemStockRead(tx, "page");
        return findDisposalReplay(tx, scope, key, requestHash);
    }, ITEM_STOCK_READ_TX);

// The response document is read in one read-only snapshot (flow.md → Reads; L389).
async function readCommittedDocument(documentId: string): Promise<ResponseItemStockDisposalDocumentDTO> {
    return prisma.$transaction(async (tx) => {
        await beginItemStockRead(tx, "page");
        return readDisposalDocument(tx, documentId);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

// A concurrent identical create commits first and wins the unique (scope, key): return its document (api.md → Behavior rules).
async function resolveConcurrentCreate(err: unknown, scope: string, key: string, requestHash: string): Promise<DisposalWriteResult> {
    if (!(err instanceof AppError) && isPrismaUniqueError(err)) {
        const concurrent = await replayInSnapshot(scope, key, requestHash);
        if (concurrent) return { document: concurrent, replayed: true };
        throw new ConflictError("Posting stok bentrok, coba lagi", "STOCK_POSTING_CONFLICT");
    }
    throw err;
}

// The Warehouse of a disposal is live and STANDARD (BR15, A26). A create checks it under the lock.
function assertStandardWarehouse(warehouse: { deleted_at: Date | null; stock_role: string } | null): void {
    if (!warehouse || warehouse.deleted_at || warehouse.stock_role !== "STANDARD") throw locationInvalid();
}

// Each line is a live FG item (BR70). A missing or trashed item is 404; a live RM item is 400 (T8, api.md → Error cases).
function assertFgLines(lines: Array<{ item_id: string }>, items: Array<{ id: string; type: ItemType; deleted_at: Date | null }>): void {
    for (const line of lines) {
        const item = items.find((row) => row.id === line.item_id);
        if (!item || item.deleted_at) throw itemNotFound();
        if (item.type !== "FG") throw conditionItemInvalid();
    }
}

// One REJECT reservation entry of an FG item. The item type is a literal, so the entry matches the ledger type.
const rejectReservation = (warehouseId: string, itemId: string, reserveDelta: number): ItemStockReservationEntry => ({
    item_id: itemId,
    item_type: "FG",
    warehouse_id: warehouseId,
    stock_condition: "REJECT",
    reserve_delta: reserveDelta,
});

// Locks the disposal row, its Warehouse, and its items, in the Lock order (flow.md → Lock order): document, Warehouse, items.
// `extraItemIds` are the items of a new line set, so an edit locks them too.
async function lockDisposalWrite(tx: Prisma.TransactionClient, slug: string, extraItemIds: string[] = []) {
    const [locked] = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM item_stock_disposals WHERE slug = ${slug} FOR UPDATE
    `;
    if (!locked) throw documentNotFound();
    const header = await tx.itemStockDisposal.findUniqueOrThrow({
        where: { id: locked.id },
        select: { id: true, version: true, status: true, document_number: true, warehouse_id: true },
    });
    const warehouse = await lockItemStockWarehouse(tx, header.warehouse_id);
    const lines = await tx.itemStockDisposalLine.findMany({
        where: { disposal_id: header.id },
        select: { item_id: true, qty: true, reserved_qty: true },
    });
    const items = await lockItemStockItems(tx, [...lines.map((line) => line.item_id), ...extraItemIds]);
    return { header, warehouse, lines, items };
}

// Creates a disposal (api.md → Endpoints; flow.md → Disposal lifecycle; README AC134, AC135, AC139, AC140). The order: replay,
// date window, number outside the transaction (SOP 36), then the locks: Warehouse FOR SHARE, items FOR UPDATE, then the reservation.
export async function create(body: RequestItemStockDisposalDTO, actor: DisposalActor): Promise<DisposalWriteResult> {
    const now = new Date();
    const key = body.idempotency_key.toLowerCase();
    const scope = disposalCreateScope(actor.id);
    const requestHash = disposalCreateRequestHash(body);
    // The replay runs first: a retry gets its first answer also after the date or the stock changed (S11).
    const replay = await replayInSnapshot(scope, key, requestHash);
    if (replay) return { document: replay, replayed: true };

    assertDateWindow(body.occurred_on, now);
    // Allocated outside the posting transaction (SOP 36): a refused disposal can leave a gap, as in every stock document.
    const documentNumber = await nextStockDocumentNumber("IPM", prisma, jakartaMonthKey(now));
    const documentId = randomUUID();
    const itemIds = body.lines.map((line) => line.item_id);

    try {
        const outcome = await prisma.$transaction(async (tx): Promise<TransactionOutcome> => {
            const place = await tx.warehouse.findUnique({ where: { slug: body.location_slug }, select: { id: true } });
            if (!place) throw locationNotFound();
            const warehouse = await lockItemStockWarehouse(tx, place.id);
            const items = await lockItemStockItems(tx, itemIds);
            // An identical request that committed while the locks waited answers first (S11).
            const concurrent = await findDisposalReplay(tx, scope, key, requestHash);
            if (concurrent) return { replay: concurrent };

            assertStandardWarehouse(warehouse);
            assertFgLines(body.lines, items);

            // The server sets the actor, the status, and the version (contract §6). The lines come from the body.
            await tx.itemStockDisposal.create({
                data: {
                    id: documentId,
                    slug: `ipd-${randomUUID()}`,
                    document_number: documentNumber,
                    warehouse_id: place.id,
                    occurred_on: new Date(`${body.occurred_on}T00:00:00.000Z`),
                    reason: body.reason,
                    notes: body.notes || null,
                    idempotency_scope: scope,
                    idempotency_key: key,
                    request_hash: requestHash,
                    created_by: actor.email,
                },
                select: { id: true },
            });
            await tx.itemStockDisposalLine.createMany({
                data: body.lines.map((line) => ({
                    disposal_id: documentId,
                    item_id: line.item_id,
                    item_type: "FG" as const,
                    qty: line.qty,
                    reserved_qty: line.qty,
                })),
            });
            // A disposal holds its REJECT at once (BR72). The ledger refuses a quantity above Sisa and a frozen Warehouse.
            await changeItemStockReservations(tx, body.lines.map((line) => rejectReservation(place.id, line.item_id, line.qty)));
            return { documentId };
        }, WRITE_TX);

        if ("replay" in outcome) return { document: outcome.replay, replayed: true };
        return { document: await readCommittedDocument(outcome.documentId), replayed: false };
    } catch (err) {
        return resolveConcurrentCreate(err, scope, key, requestHash);
    }
}

// Edits a waiting disposal (api.md → Endpoints; flow.md → Disposal lifecycle; README AC135). The reservation changes by the diff of
// the old and new quantity per item (BR72). The lines are replaced, and the version goes up by one.
export async function update(slug: string, body: RequestItemStockDisposalUpdateDTO, actor: DisposalActor): Promise<{ document: ResponseItemStockDisposalDocumentDTO }> {
    assertDateWindow(body.occurred_on, new Date());
    const newItemIds = body.lines.map((line) => line.item_id);
    const documentId = await prisma.$transaction(async (tx) => {
        const { header, lines, items } = await lockDisposalWrite(tx, slug, newItemIds);
        assertDisposalWaiting(header, body.expected_version);
        assertFgLines(body.lines, items);

        const deltas = reservationDeltas(lines, body.lines);
        if (deltas.length > 0) {
            await changeItemStockReservations(tx, deltas.map((change) => rejectReservation(header.warehouse_id, change.item_id, change.delta)));
        }
        await tx.itemStockDisposalLine.deleteMany({ where: { disposal_id: header.id } });
        await tx.itemStockDisposalLine.createMany({
            data: body.lines.map((line) => ({
                disposal_id: header.id,
                item_id: line.item_id,
                item_type: "FG" as const,
                qty: line.qty,
                reserved_qty: line.qty,
            })),
        });
        // The header moves only while its version and status still match (D12).
        const updated = await tx.itemStockDisposal.updateMany({
            where: { id: header.id, version: body.expected_version, status: "WAITING_APPROVAL" },
            data: {
                occurred_on: new Date(`${body.occurred_on}T00:00:00.000Z`),
                reason: body.reason,
                notes: body.notes || null,
                version: { increment: 1 },
                updated_by: actor.email,
            },
        });
        if (updated.count !== 1) throw staleVersionError();
        return header.id;
    }, WRITE_TX);

    return { document: await readCommittedDocument(documentId) };
}

// Cancels a waiting disposal and releases its reservation (api.md → Endpoints; README AC135, BR70). A release passes a frozen
// Warehouse (ADR 0025 D7), so the ledger lets it through during an opname.
export async function cancel(slug: string, body: RequestItemStockDisposalCancelDTO, actor: DisposalActor): Promise<{ document: ResponseItemStockDisposalDocumentDTO }> {
    const documentId = await prisma.$transaction(async (tx) => {
        const { header, lines } = await lockDisposalWrite(tx, slug);
        assertDisposalWaiting(header, body.expected_version);

        const releases = lines
            .filter((line) => Number(line.reserved_qty) > 0)
            .map((line) => rejectReservation(header.warehouse_id, line.item_id, -Number(line.reserved_qty)));
        if (releases.length > 0) await changeItemStockReservations(tx, releases);
        await tx.itemStockDisposalLine.updateMany({ where: { disposal_id: header.id }, data: { reserved_qty: 0 } });
        const updated = await tx.itemStockDisposal.updateMany({
            where: { id: header.id, version: body.expected_version, status: "WAITING_APPROVAL" },
            data: {
                status: "CANCELLED",
                cancelled_by: actor.email,
                cancelled_at: new Date(),
                cancel_reason: body.reason,
                version: { increment: 1 },
                updated_by: actor.email,
            },
        });
        if (updated.count !== 1) throw staleVersionError();
        return header.id;
    }, WRITE_TX);

    return { document: await readCommittedDocument(documentId) };
}

// Approves a waiting disposal (api.md → Endpoints; flow.md → Disposal lifecycle, Approve; README AC134, AC135, AC136, AC140). The
// approval needs one attachment, posts OUT of REJECT for each line, and releases the reservation in the same posting (BR70, BR72).
// The creator may approve (AB31). A frozen Warehouse refuses the posting with 409 (BR73).
export async function approve(slug: string, body: RequestItemStockDisposalApproveDTO, actor: DisposalActor): Promise<{ document: ResponseItemStockDisposalDocumentDTO }> {
    const documentId = await prisma.$transaction(async (tx) => {
        const { header, lines } = await lockDisposalWrite(tx, slug);
        assertDisposalWaiting(header, body.expected_version);
        const attachments = await tx.itemStockDocumentAttachment.count({ where: { disposal_id: header.id } });
        if (attachments === 0) {
            throw new BadRequestError("Pemusnahan wajib memiliki minimal satu lampiran bukti", "STOCK_DISPOSAL_ATTACHMENT_REQUIRED");
        }

        // The approval posts under its own posting group. The disposal id links every movement (ADR 0027).
        const approvalGroupId = randomUUID();
        await postItemStockEntries(tx, lines.map((line) => ({
            item_id: line.item_id,
            item_type: "FG" as const,
            warehouse_id: header.warehouse_id,
            stock_condition: "REJECT" as const,
            delta: -Number(line.qty),
            reserve_delta: -Number(line.reserved_qty),
            consumes_reservation: true,
        })), {
            posting_group_id: approvalGroupId,
            actor: actor.email,
            reason: `Pemusnahan ${header.document_number}`,
            disposal_id: header.id,
        });
        await tx.itemStockDisposalLine.updateMany({ where: { disposal_id: header.id }, data: { reserved_qty: 0 } });
        const updated = await tx.itemStockDisposal.updateMany({
            where: { id: header.id, version: body.expected_version, status: "WAITING_APPROVAL" },
            data: {
                status: "APPROVED",
                approved_by: actor.email,
                approved_at: new Date(),
                approval_posting_group_id: approvalGroupId,
                version: { increment: 1 },
                updated_by: actor.email,
            },
        });
        if (updated.count !== 1) throw staleVersionError();
        return header.id;
    }, WRITE_TX);

    return { document: await readCommittedDocument(documentId) };
}

// Riwayat Pemusnahan (api.md → S7e delta, Endpoints). The count and the page run in one read-only snapshot (L389).
export async function list(query: QueryItemStockDisposalDTO): Promise<ResponseItemStockDisposalListDTO> {
    const where = disposalListWhere(query);
    const { skip, take } = GetPagination(query.page, query.take);
    return prisma.$transaction(async (tx) => {
        await beginItemStockRead(tx, "page");
        const total = await countDisposals(tx, where);
        const items = await pageDisposals(tx, where, skip, take);
        return { items, total, page: query.page, take };
    }, ITEM_STOCK_READ_TX);
}

// One disposal by its slug. The read has no item-type check: a disposal holds FG items only (CHECK, data.md → S7e).
export async function detail(slug: string): Promise<ResponseItemStockDisposalDocumentDTO> {
    return prisma.$transaction(async (tx) => {
        await beginItemStockRead(tx, "page");
        const found = await tx.itemStockDisposal.findUnique({ where: { slug }, select: { id: true } });
        if (!found) throw documentNotFound();
        return readDisposalDocument(tx, found.id);
    }, ITEM_STOCK_READ_TX);
}

// The item picker of the disposal form (api.md → Endpoints). One query.
export async function listItemOptions(query: QueryItemStockDisposalItemOptionDTO): Promise<ResponseItemStockDisposalItemOptionDTO[]> {
    return disposalItemOptions(prisma, query);
}

// Attachments of a disposal (api.md → Attachments; flow.md → Attachment flow; README AC134, AC135, S11). The order is N8: checks, S3 put,
// then one transaction under the disposal row lock, then a delete of the object on every failure. Only a waiting disposal takes one (BR70).
export async function uploadAttachment(
    slug: string,
    input: RequestItemStockDisposalAttachmentDTO,
    file: File,
    actor: DisposalActor,
): Promise<ResponseItemStockDisposalAttachmentUploadDTO> {
    const header = await prisma.itemStockDisposal.findUnique({ where: { slug }, select: { id: true, status: true } });
    if (!header) throw documentNotFound();
    const buffer = Buffer.from(await file.arrayBuffer());
    const key = input.idempotency_key.toLowerCase();
    const title = input.title.trim();
    const originalName = file.name.slice(0, 255);
    const requestHash = disposalAttachmentRequestHash({
        title,
        original_name: originalName,
        mime_type: file.type,
        size_bytes: file.size,
        content_sha256: createHash("sha256").update(buffer).digest("hex"),
    });
    // The replay runs first: a retry gets its first answer also after the disposal was approved (S11).
    const replay = await findDisposalAttachmentReplay(prisma, header.id, key, requestHash);
    if (replay) return replay;
    // Checks before S3 (api.md → Attachments, advice): a refused file or a disposal that no longer waits uses no object.
    const detected = assertDocumentFile(buffer, file.type, file.size);
    const committed = await findDisposalAttachmentReplay(prisma, header.id, key, requestHash);
    if (committed) return committed;
    if (header.status !== "WAITING_APPROVAL") throw new ConflictError("Pemusnahan sudah tidak menunggu persetujuan", "DISPOSAL_STATUS");
    await assertDisposalAttachmentCap(prisma, header.id);

    // S3 first, outside the disposal lock: the row never points to a missing object (N8).
    const fileKey = generateKey("item-stock/disposal", header.id, detected.extension);
    await putObject(fileKey, buffer, detected.mime);
    try {
        const outcome = await prisma.$transaction(async (tx): Promise<ResponseItemStockDisposalAttachmentUploadDTO> => {
            // The disposal row FOR UPDATE first (the same lock as an approval). The status, the replay, and the cap are read under it.
            const [locked] = await tx.$queryRaw<Array<{ id: string; status: string }>>`
                SELECT id, status FROM item_stock_disposals WHERE slug = ${slug} FOR UPDATE
            `;
            if (!locked) throw documentNotFound();
            const concurrent = await findDisposalAttachmentReplay(tx, locked.id, key, requestHash);
            if (concurrent) return concurrent;
            if (locked.status !== "WAITING_APPROVAL") throw new ConflictError("Pemusnahan sudah tidak menunggu persetujuan", "DISPOSAL_STATUS");
            await assertDisposalAttachmentCap(tx, locked.id);
            // No version bump: an upload changes no quantity and no disposal state (api.md → Request rules).
            const created = await tx.itemStockDocumentAttachment.create({
                data: {
                    slug: `ipa-${randomUUID()}`,
                    disposal_id: locked.id,
                    title,
                    file_key: fileKey,
                    original_name: originalName,
                    mime_type: detected.mime,
                    size_bytes: file.size,
                    uploaded_by: actor.email,
                    idempotency_key: key,
                    request_hash: requestHash,
                },
                select: disposalAttachmentSelect,
            });
            return disposalAttachmentUploadOf(created, false);
        }, WRITE_TX);
        // A replay answered from under the lock: the first request owns the stored object, so this request removes its own.
        if (outcome.replayed) await deleteOrphanObject(fileKey);
        return outcome;
    } catch (error) {
        await deleteOrphanObject(fileKey);
        throw error;
    }
}

// Removes the object of a failed or replayed upload (N8). A failed delete leaves the private, unreferenced object: log only the key.
async function deleteOrphanObject(fileKey: string): Promise<void> {
    await deleteObject(fileKey).catch(() => logger.warn("orphan item stock disposal attachment object", { key: fileKey }));
}

// Download of one attachment as a presigned link (api.md → Response shapes). The storage key never leaves the service.
export async function getAttachmentDownload(slug: string, attachmentSlug: string): Promise<ResponseItemStockDisposalAttachmentDownloadDTO> {
    const attachment = await prisma.itemStockDocumentAttachment.findFirst({
        where: { slug: attachmentSlug, disposal: { slug } },
        select: { file_key: true, original_name: true },
    });
    if (!attachment) throw new NotFoundError("Lampiran tidak ditemukan", "STOCK_DOCUMENT_NOT_FOUND");
    const ttl = env.S3_PRESIGNED_TTL_SEC;
    // RFC 5987 encoding keeps quotes, CR/LF and other control characters in original_name out of the header.
    const contentDisposition = `inline; filename*=UTF-8''${encodeURIComponent(attachment.original_name || "lampiran")}`;
    return { url: presignUrl(attachment.file_key, ttl, { contentDisposition }), expires_at: new Date(Date.now() + ttl * 1000) };
}
