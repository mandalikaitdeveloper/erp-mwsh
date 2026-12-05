import { createHash, randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import type {
    RequestItemStockOutletReturnAttachmentDTO,
    ResponseItemStockOutletReturnAttachmentDownloadDTO,
    ResponseItemStockOutletReturnAttachmentUploadDTO,
} from "@erp/shared/warehouse/item-stock/outlet-return/outlet-return-attachment.schema";
import type {
    QueryItemStockOutletReturnDTO,
    QueryItemStockOutletReturnOutletOptionDTO,
    RequestItemStockOutletReturnDTO,
    RequestItemStockOutletReturnReverseDTO,
    ResponseItemStockOutletReturnDocumentDTO,
    ResponseItemStockOutletReturnListDTO,
    ResponseItemStockOutletReturnOutletOptionDTO,
} from "@erp/shared/warehouse/item-stock/outlet-return/outlet-return.schema";
import { LIST_TAKE_MAX } from "@erp/shared/lib/boundary";
import { conditionDateBounds } from "@erp/shared/warehouse/item-stock/condition/condition-date";
import prisma from "../../../../../config/prisma.js";
import { env } from "../../../../../config/env.js";
import { assertDocumentFile } from "../../../../../lib/document-file.js";
import { AppError, BadRequestError, ConflictError, NotFoundError } from "../../../../../lib/errors.js";
import { lockItemStockItems, lockItemStockWarehouse, postItemStockEntries } from "../../../../../lib/item-stock-ledger.js";
import { logger } from "../../../../../lib/logger.js";
import { jakartaToday } from "../../../../../lib/outlet-safety-stock.js";
import { isPrismaUniqueError } from "../../../../../lib/prisma-errors.js";
import { deleteObject, generateKey, presignUrl, putObject } from "../../../../../lib/s3.js";
import { nextStockDocumentNumber } from "../../../../../lib/stock-document-number.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import { beginItemStockRead, ITEM_STOCK_READ_TX } from "../stock/stock-read.shared.js";
import {
    assertOutletReturnAttachmentCap,
    findOutletReturnAttachmentReplay,
    outletReturnAttachmentRequestHash,
    outletReturnAttachmentSelect,
    outletReturnAttachmentUploadOf,
} from "./outlet-return-attachment.shared.js";
import {
    countOutletReturns,
    outletReturnListWhere,
    pageOutletReturns,
    readOutletReturnDocument,
} from "./outlet-return-read.shared.js";
import {
    assertReceiptReversible,
    findOutletReturnReplay,
    findOutletReturnReversalReplay,
    outletReturnCreateRequestHash,
    outletReturnCreateScope,
    outletReturnReverseRequestHash,
    staleVersionError,
    type OutletReturnActor,
} from "./outlet-return-write.shared.js";

// Outlet return receipts (api.md → S7e delta; flow.md → S7e, Outlet return receipt and Reversal; README BR68, BR69). A receipt
// posts RETURN +qty for each line at its Warehouse. It changes no old outlet stock, no POS data, and no integration data. The
// posting time is the database clock of the movement insert (BR4); the body has no time.

export type OutletReturnWriteResult = { document: ResponseItemStockOutletReturnDocumentDTO; replayed: boolean };

type TransactionOutcome = { replay: ResponseItemStockOutletReturnDocumentDTO } | { documentId: string };

// Waits for a lock held by another posting (flow.md → Lock order), as the condition moves do (condition.service.ts WRITE_TX).
const WRITE_TX = { maxWait: 10_000, timeout: 30_000 };

const documentNotFound = () => new NotFoundError("Dokumen retur outlet tidak ditemukan", "STOCK_DOCUMENT_NOT_FOUND");
const itemNotFound = () => new NotFoundError("Item tidak ditemukan", "STOCK_ITEM_NOT_FOUND");
const locationNotFound = () => new NotFoundError("Gudang tidak ditemukan", "STOCK_LOCATION_NOT_FOUND");
const locationInvalid = () => new BadRequestError("Gudang tidak dapat dipakai untuk stok item", "STOCK_LOCATION_INVALID");
const outletNotSupplied = () => new BadRequestError("Outlet tidak aktif atau tidak dipasok oleh gudang ini", "STOCK_OUTLET_NOT_SUPPLIED");
const notFgItem = () => new BadRequestError("Retur outlet hanya untuk item FG", "STOCK_CONDITION_INVALID");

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
        return findOutletReturnReplay(tx, scope, key, requestHash);
    }, ITEM_STOCK_READ_TX);

// The response document is read in one read-only snapshot (flow.md → Reads; L389).
async function readCommittedDocument(documentId: string): Promise<ResponseItemStockOutletReturnDocumentDTO> {
    return prisma.$transaction(async (tx) => {
        await beginItemStockRead(tx, "page");
        return readOutletReturnDocument(tx, documentId);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

// A concurrent identical request commits first and wins the unique (scope, key): return its document (api.md → Behavior rules).
async function resolveConcurrentCreate(err: unknown, scope: string, key: string, requestHash: string): Promise<OutletReturnWriteResult> {
    if (!(err instanceof AppError) && isPrismaUniqueError(err)) {
        const concurrent = await replayInSnapshot(scope, key, requestHash);
        if (concurrent) return { document: concurrent, replayed: true };
        throw new ConflictError("Posting stok bentrok, coba lagi", "STOCK_POSTING_CONFLICT");
    }
    throw err;
}

// Creates a receipt (api.md → Endpoints, Request rules; flow.md → Outlet return receipt (create); README AC132, AC133, AC140).
// The order: replay, date window, number outside the transaction (SOP 36), then the locks: Warehouse FOR SHARE, outlet FOR SHARE,
// items FOR UPDATE (sorted), then the ledger. The ledger refuses a frozen Warehouse (AC140).
export async function create(body: RequestItemStockOutletReturnDTO, actor: OutletReturnActor): Promise<OutletReturnWriteResult> {
    const now = new Date();
    const key = body.idempotency_key.toLowerCase();
    const scope = outletReturnCreateScope(actor.id);
    const requestHash = outletReturnCreateRequestHash(body);
    // The replay runs first: a retry gets its first answer also after the date or the outlet changed (S11).
    const replay = await replayInSnapshot(scope, key, requestHash);
    if (replay) return { document: replay, replayed: true };

    assertDateWindow(body.occurred_on, now);
    // Allocated outside the posting transaction (SOP 36): a refused receipt can leave a gap, as in every stock document.
    const documentNumber = await nextStockDocumentNumber("IRO", prisma, jakartaMonthKey(now));
    const documentId = randomUUID();
    const itemIds = body.lines.map((line) => line.item_id);

    try {
        const outcome = await prisma.$transaction(async (tx): Promise<TransactionOutcome> => {
            const place = await tx.warehouse.findUnique({ where: { slug: body.location_slug }, select: { id: true } });
            if (!place) throw locationNotFound();
            // Lock order (flow.md → Lock order): the Warehouse FOR SHARE, then the outlet FOR SHARE, then the items FOR UPDATE.
            const warehouse = await lockItemStockWarehouse(tx, place.id);
            const outletRef = await tx.outlet.findUnique({ where: { slug: body.outlet_slug }, select: { id: true } });
            const [outlet] = outletRef
                ? await tx.$queryRaw<Array<{ id: string; deleted_at: Date | null }>>`SELECT id, deleted_at FROM outlets WHERE id = ${outletRef.id} FOR SHARE`
                : [];
            const items = await lockItemStockItems(tx, itemIds);
            // An identical request that committed while the locks waited answers first (S11).
            const concurrent = await findOutletReturnReplay(tx, scope, key, requestHash);
            if (concurrent) return { replay: concurrent };

            // Only a live STANDARD Warehouse takes item stock (BR15, A26, S7b-1).
            if (!warehouse || warehouse.deleted_at || warehouse.stock_role !== "STANDARD") throw locationInvalid();
            // The outlet must be live and supplied by this Warehouse, read after its lock (BR69, AB29). The supply save locks the
            // Warehouse FOR UPDATE, so this read never sees a half-saved supply.
            if (!outlet || outlet.deleted_at) throw outletNotSupplied();
            const supplied = await tx.outletWarehouse.findUnique({
                where: { outlet_id_warehouse_id: { outlet_id: outlet.id, warehouse_id: place.id } },
                select: { outlet_id: true },
            });
            if (!supplied) throw outletNotSupplied();
            for (const line of body.lines) {
                const item = items.find((row) => row.id === line.item_id);
                if (!item || item.deleted_at) throw itemNotFound();
                if (item.type !== "FG") throw notFgItem();
            }

            // The server sets the actor, the status, and the version (contract §6). The lines come from the body; RETURN is set here.
            await tx.itemStockOutletReturn.create({
                data: {
                    id: documentId,
                    slug: `ior-${randomUUID()}`,
                    document_number: documentNumber,
                    warehouse_id: place.id,
                    outlet_id: outlet.id,
                    occurred_on: new Date(`${body.occurred_on}T00:00:00.000Z`),
                    reason: body.reason,
                    notes: body.notes || null,
                    posting_group_id: documentId,
                    idempotency_scope: scope,
                    idempotency_key: key,
                    request_hash: requestHash,
                    created_by: actor.email,
                },
                select: { id: true },
            });
            await tx.itemStockOutletReturnLine.createMany({
                data: body.lines.map((line) => ({ outlet_return_id: documentId, item_id: line.item_id, item_type: "FG" as const, qty: line.qty })),
            });
            // The receipt id is the posting group and the outlet return of every movement (N2, SOP 34).
            await postItemStockEntries(tx, body.lines.map((line) => ({
                item_id: line.item_id,
                item_type: "FG" as const,
                warehouse_id: place.id,
                stock_condition: "RETURN" as const,
                delta: line.qty,
            })), {
                posting_group_id: documentId,
                actor: actor.email,
                reason: `Terima retur outlet ${documentNumber}`,
                outlet_return_id: documentId,
            });
            return { documentId };
        }, WRITE_TX);

        if ("replay" in outcome) return { document: outcome.replay, replayed: true };
        return { document: await readCommittedDocument(outcome.documentId), replayed: false };
    } catch (err) {
        return resolveConcurrentCreate(err, scope, key, requestHash);
    }
}

// Reverses a receipt (api.md → Endpoints; flow.md → Reversal; README BR68, AC130, AC131). The receipt changes in place: status
// REVERSED, version + 1, the reversal fields, and no new document. The lock order: the receipt row FOR UPDATE, the Warehouse, then the items.
export async function reverse(slug: string, body: RequestItemStockOutletReturnReverseDTO, actor: OutletReturnActor): Promise<OutletReturnWriteResult> {
    const key = body.idempotency_key.toLowerCase();
    const requestHash = outletReturnReverseRequestHash(slug, body);
    // The replay runs before the version check: a retry after a success answers the first reversal (L363).
    const replay = await prisma.$transaction(async (tx) => {
        await beginItemStockRead(tx, "page");
        return findOutletReturnReversalReplay(tx, slug, key, requestHash);
    }, ITEM_STOCK_READ_TX);
    if (replay) return { document: replay, replayed: true };

    const outcome = await prisma.$transaction(async (tx): Promise<TransactionOutcome> => {
        const [locked] = await tx.$queryRaw<Array<{ id: string; warehouse_id: string }>>`
            SELECT id, warehouse_id FROM item_stock_outlet_returns WHERE slug = ${slug} FOR UPDATE
        `;
        if (!locked) throw documentNotFound();
        await lockItemStockWarehouse(tx, locked.warehouse_id);
        const lines = await tx.itemStockOutletReturnLine.findMany({
            where: { outlet_return_id: locked.id },
            select: { item_id: true, qty: true },
        });
        await lockItemStockItems(tx, lines.map((line) => line.item_id));
        // An identical reverse that committed while the locks waited answers first (S11).
        const concurrent = await findOutletReturnReversalReplay(tx, slug, key, requestHash);
        if (concurrent) return { replay: concurrent };

        const original = await tx.itemStockOutletReturn.findUniqueOrThrow({
            where: { id: locked.id },
            select: { id: true, version: true, status: true, document_number: true },
        });
        assertReceiptReversible(original, body.expected_version);

        // The reversal posts under its own posting group, so the receipt keeps its first posting for the reads (flow.md → Reversal).
        const reversalGroupId = randomUUID();
        await postItemStockEntries(tx, lines.map((line) => ({
            item_id: line.item_id,
            item_type: "FG" as const,
            warehouse_id: locked.warehouse_id,
            stock_condition: "RETURN" as const,
            delta: line.qty.negated(),
        })), {
            posting_group_id: reversalGroupId,
            actor: actor.email,
            reason: `Pembalik retur outlet ${original.document_number}`,
            outlet_return_id: locked.id,
        });
        // The receipt moves to REVERSED only while its version and status still match (D12, N3).
        const updated = await tx.itemStockOutletReturn.updateMany({
            where: { id: locked.id, version: body.expected_version, status: "POSTED" },
            data: {
                status: "REVERSED",
                version: { increment: 1 },
                reversed_by: actor.email,
                reversed_at: new Date(),
                reversal_reason: body.reason,
                reversal_posting_group_id: reversalGroupId,
                reversal_idempotency_key: key,
                reversal_request_hash: requestHash,
            },
        });
        if (updated.count !== 1) throw staleVersionError();
        return { documentId: locked.id };
    }, WRITE_TX);

    if ("replay" in outcome) return { document: outcome.replay, replayed: true };
    return { document: await readCommittedDocument(outcome.documentId), replayed: false };
}

// Riwayat Retur Outlet (api.md → S7e delta, Endpoints). The count and the page run in one read-only snapshot (L389).
export async function list(query: QueryItemStockOutletReturnDTO): Promise<ResponseItemStockOutletReturnListDTO> {
    const where = outletReturnListWhere(query.search);
    const { skip, take } = GetPagination(query.page, query.take);
    return prisma.$transaction(async (tx) => {
        await beginItemStockRead(tx, "page");
        const total = await countOutletReturns(tx, where);
        const items = await pageOutletReturns(tx, where, skip, take);
        return { items, total, page: query.page, take };
    }, ITEM_STOCK_READ_TX);
}

// One receipt by its slug. The item-type check is not needed: a receipt holds FG items only (CHECK, data.md → S7e).
export async function detail(slug: string): Promise<ResponseItemStockOutletReturnDocumentDTO> {
    return prisma.$transaction(async (tx) => {
        await beginItemStockRead(tx, "page");
        const found = await tx.itemStockOutletReturn.findUnique({ where: { slug }, select: { id: true } });
        if (!found) throw documentNotFound();
        return readOutletReturnDocument(tx, found.id);
    }, ITEM_STOCK_READ_TX);
}

// The outlet picker of the receipt form (api.md → Endpoints): live outlets that this Warehouse supplies. One query.
// T14 F3 (S22, ADR 0026): the picker has no page, so the query answers at most LIST_TAKE_MAX (500) outlets, ordered by name.
export async function listOutletOptions(query: QueryItemStockOutletReturnOutletOptionDTO): Promise<ResponseItemStockOutletReturnOutletOptionDTO[]> {
    return prisma.outlet.findMany({
        where: { deleted_at: null, supplies: { some: { warehouse: { slug: query.location_slug } } } },
        select: { slug: true, code: true, name: true },
        orderBy: [{ name: "asc" }],
        take: LIST_TAKE_MAX,
    });
}

// Attachments of a receipt (api.md → Attachments; flow.md → Attachment flow; README AC132, S11). The order is N8: checks, S3 put, then
// one transaction under the receipt row lock, then a delete of the object on every failure. The receipt has no cap on its status.
export async function uploadAttachment(
    slug: string,
    input: RequestItemStockOutletReturnAttachmentDTO,
    file: File,
    actor: OutletReturnActor,
): Promise<ResponseItemStockOutletReturnAttachmentUploadDTO> {
    const header = await prisma.itemStockOutletReturn.findUnique({ where: { slug }, select: { id: true } });
    if (!header) throw documentNotFound();
    const buffer = Buffer.from(await file.arrayBuffer());
    const key = input.idempotency_key.toLowerCase();
    const title = input.title.trim();
    const originalName = file.name.slice(0, 255);
    const requestHash = outletReturnAttachmentRequestHash({
        title,
        original_name: originalName,
        mime_type: file.type,
        size_bytes: file.size,
        content_sha256: createHash("sha256").update(buffer).digest("hex"),
    });
    // The replay runs first: a retry gets its first answer also after the cap changed (S11).
    const replay = await findOutletReturnAttachmentReplay(prisma, header.id, key, requestHash);
    if (replay) return replay;
    // Checks before S3 (api.md → Attachments, advice): a refused file or a full receipt uses no object.
    const detected = assertDocumentFile(buffer, file.type, file.size);
    const committed = await findOutletReturnAttachmentReplay(prisma, header.id, key, requestHash);
    if (committed) return committed;
    await assertOutletReturnAttachmentCap(prisma, header.id);

    // S3 first, outside the receipt lock: the row never points to a missing object (N8).
    const fileKey = generateKey("item-stock/outlet-return", header.id, detected.extension);
    await putObject(fileKey, buffer, detected.mime);
    try {
        const outcome = await prisma.$transaction(async (tx): Promise<ResponseItemStockOutletReturnAttachmentUploadDTO> => {
            // The receipt row FOR UPDATE first. The replay and the cap are read under this lock (D14, L233).
            const [locked] = await tx.$queryRaw<Array<{ id: string }>>`
                SELECT id FROM item_stock_outlet_returns WHERE slug = ${slug} FOR UPDATE
            `;
            if (!locked) throw documentNotFound();
            const concurrent = await findOutletReturnAttachmentReplay(tx, locked.id, key, requestHash);
            if (concurrent) return concurrent;
            await assertOutletReturnAttachmentCap(tx, locked.id);
            // No version bump: an upload changes no quantity and no receipt state (api.md → Attachments).
            const created = await tx.itemStockDocumentAttachment.create({
                data: {
                    slug: `isda-${randomUUID()}`,
                    outlet_return_id: locked.id,
                    title,
                    file_key: fileKey,
                    original_name: originalName,
                    mime_type: detected.mime,
                    size_bytes: file.size,
                    uploaded_by: actor.email,
                    idempotency_key: key,
                    request_hash: requestHash,
                },
                select: outletReturnAttachmentSelect,
            });
            return outletReturnAttachmentUploadOf(created, false);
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
    await deleteObject(fileKey).catch(() => logger.warn("orphan item stock outlet return attachment object", { key: fileKey }));
}

// Download of one attachment as a presigned link (api.md → Response shapes). The storage key never leaves the service.
export async function getAttachmentDownload(slug: string, attachmentSlug: string): Promise<ResponseItemStockOutletReturnAttachmentDownloadDTO> {
    const attachment = await prisma.itemStockDocumentAttachment.findFirst({
        where: { slug: attachmentSlug, outlet_return: { slug } },
        select: { file_key: true, original_name: true },
    });
    if (!attachment) throw new NotFoundError("Lampiran tidak ditemukan", "STOCK_DOCUMENT_NOT_FOUND");
    const ttl = env.S3_PRESIGNED_TTL_SEC;
    // RFC 5987 encoding keeps quotes, CR/LF and other control characters in original_name out of the header.
    const contentDisposition = `inline; filename*=UTF-8''${encodeURIComponent(attachment.original_name || "lampiran")}`;
    return { url: presignUrl(attachment.file_key, ttl, { contentDisposition }), expires_at: new Date(Date.now() + ttl * 1000) };
}
