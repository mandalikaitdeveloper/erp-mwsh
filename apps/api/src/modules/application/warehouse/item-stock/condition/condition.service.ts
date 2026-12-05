import { createHash, randomUUID } from "node:crypto";
import { Prisma, type StockCondition } from "@prisma/client";
import type {
    RequestItemStockConditionAttachmentDTO,
    ResponseItemStockConditionAttachmentDownloadDTO,
    ResponseItemStockConditionAttachmentUploadDTO,
} from "@erp/shared/warehouse/item-stock/condition/condition-attachment.schema";
import { conditionDateBounds } from "@erp/shared/warehouse/item-stock/condition/condition-date";
import prisma from "../../../../../config/prisma.js";
import { env } from "../../../../../config/env.js";
import { assertDocumentFile } from "../../../../../lib/document-file.js";
import { AppError, BadRequestError, ConflictError, NotFoundError } from "../../../../../lib/errors.js";
import { assertItemStockCovers, lockItemStockItems, lockItemStockWarehouse, postItemStockEntries } from "../../../../../lib/item-stock-ledger.js";
import { logger } from "../../../../../lib/logger.js";
import { isPrismaUniqueError } from "../../../../../lib/prisma-errors.js";
import { deleteObject, generateKey, presignUrl, putObject } from "../../../../../lib/s3.js";
import { jakartaToday } from "../../../../../lib/outlet-safety-stock.js";
import { nextStockDocumentNumber } from "../../../../../lib/stock-document-number.js";
import { beginItemStockRead, ITEM_STOCK_READ_TX, type ItemStockSnapshotClient } from "../stock/stock-read.shared.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import type {
    QueryItemStockConditionDTO,
    RequestItemStockConditionDTO,
    RequestItemStockConditionReverseDTO,
    ResponseItemStockConditionDocumentDTO,
    ResponseItemStockConditionDTO,
    ResponseItemStockConditionListDTO,
} from "./condition.schema.js";
import {
    assertRejectAttachmentCap,
    findRejectAttachmentReplay,
    rejectAttachmentRequestHash,
    rejectAttachmentSelect,
    rejectAttachmentUploadOf,
} from "./condition-attachment.shared.js";
import { readRejectDocument, rejectListItemOf, rejectListOrderBy, rejectListSelect, rejectListWhere } from "./condition-read.shared.js";
import {
    assertMoveKey,
    assertReversible,
    findRejectReplay,
    rejectCreateRequestHash,
    rejectCreateScope,
    rejectReverseRequestHash,
    rejectReverseScope,
    staleVersionError,
    type RejectActor,
} from "./condition-write.shared.js";

// FG condition documents (api.md → S7e delta; flow.md → S7e, Condition move and Reversal; README BR67, BR68). The posting
// time is the database clock of the movement insert (BR4); the body has no time. A move keeps the S7b reject rules for GOOD to REJECT.

export type RejectCreateResult = { document: ResponseItemStockConditionDocumentDTO; replayed: boolean };
export type RejectReverseResult = RejectCreateResult;

type TransactionOutcome = { replay: ResponseItemStockConditionDocumentDTO } | { documentId: string };

// Waits for a lock held by another posting (flow.md → Lock order), as the adjust does (stock.service.ts WRITE_TX).
const WRITE_TX = { maxWait: 10_000, timeout: 30_000 };

const documentNotFound = () => new NotFoundError("Dokumen reject FG tidak ditemukan", "STOCK_DOCUMENT_NOT_FOUND");
const itemNotFound = () => new NotFoundError("Item tidak ditemukan", "STOCK_ITEM_NOT_FOUND");
const conditionItemInvalid = () => new BadRequestError("Kondisi ini hanya untuk item FG", "STOCK_CONDITION_INVALID");
// A missing or trashed item is 404. A live RM item is 400: the condition moves take FG items only (BR65, api.md → Error cases).
function assertFgConditionItem(item: { type: string; deleted_at: Date | null } | null | undefined): asserts item is { type: string; deleted_at: Date | null } {
    if (!item || item.deleted_at) throw itemNotFound();
    if (item.type !== "FG") throw conditionItemInvalid();
}
const locationNotFound = () => new NotFoundError("Gudang tidak ditemukan", "STOCK_LOCATION_NOT_FOUND");
const locationInvalid = () => new BadRequestError("Gudang tidak dapat dipakai untuk stok item", "STOCK_LOCATION_INVALID");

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

// The number prefix of a move: IRJ when the move ends at REJECT, IRT for GOOD to RETURN (flow.md → Document number).
const movePrefix = (toCondition: StockCondition): "IRJ" | "IRT" => (toCondition === "REJECT" ? "IRJ" : "IRT");

// The posting reason of a move. The GOOD to REJECT text stays as S7b wrote it.
const moveReason = (fromCondition: StockCondition, toCondition: StockCondition, documentNumber: string): string =>
    fromCondition === "GOOD" && toCondition === "REJECT"
        ? `Reject FG ${documentNumber}`
        : `Pindah kondisi FG ${documentNumber}`;

// Read-only pre-check before a number is used (flow.md → Condition move, step 3). It runs in one RepeatableRead snapshot
// (L389) that starts with the replay: an identical request that committed after the first replay check answers its first
// document (S11). The other checks are advice only: the posting checks again under its locks.
async function precheck(
    body: RequestItemStockConditionDTO,
    scope: string,
    key: string,
    requestHash: string,
): Promise<ResponseItemStockConditionDocumentDTO | null> {
    return prisma.$transaction(async (tx): Promise<ResponseItemStockConditionDocumentDTO | null> => {
        await beginItemStockRead(tx, "page");
        const committed = await findRejectReplay(tx, scope, key, requestHash);
        if (committed) return committed;
        const item = await tx.item.findUnique({ where: { id: body.item_id }, select: { type: true, deleted_at: true } });
        assertFgConditionItem(item);
        const warehouse = await tx.warehouse.findUnique({
            where: { slug: body.location_slug },
            select: { id: true, stock_role: true, deleted_at: true },
        });
        if (!warehouse) throw locationNotFound();
        if (warehouse.deleted_at || warehouse.stock_role !== "STANDARD") throw locationInvalid();
        await assertItemStockCovers(tx, [{
            item_id: body.item_id,
            item_type: "FG",
            warehouse_id: warehouse.id,
            stock_condition: body.from_condition,
            delta: -body.qty,
        }]);
        return null;
    }, ITEM_STOCK_READ_TX);
}

// The replay read outside a posting transaction (WB-F2). Its document has two queries (readRejectDocument), so it runs in one
// read-only RepeatableRead snapshot (L389): a reversal that commits between the queries cannot mix the document.
const replayInSnapshot = (scope: string, key: string, requestHash: string) =>
    prisma.$transaction(async (tx) => {
        await beginItemStockRead(tx, "page");
        return findRejectReplay(tx, scope, key, requestHash);
    }, ITEM_STOCK_READ_TX);

// The month key of the document number: the Asia/Jakarta month, `YYYYMM` (flow.md → Document number, SOP 36).
const jakartaMonthKey = (now: Date): string => jakartaToday(now).slice(0, 7).replace("-", "");

export async function create(body: RequestItemStockConditionDTO, actor: RejectActor): Promise<RejectCreateResult> {
    // The key of the move answers first (api.md → Endpoints): a missing key is 403 for this move, not a replay.
    assertMoveKey(actor, body.from_condition, body.to_condition);
    const now = new Date();
    const key = body.idempotency_key.toLowerCase();
    const scope = rejectCreateScope(actor.id);
    const requestHash = rejectCreateRequestHash(body);
    // The replay runs first: a retry gets its first answer also after the date or the Warehouse changed (S11).
    const replay = await replayInSnapshot(scope, key, requestHash);
    if (replay) return { document: replay, replayed: true };

    assertDateWindow(body.occurred_on, now);
    const committed = await precheck(body, scope, key, requestHash);
    if (committed) return { document: committed, replayed: true };
    // Allocated outside the posting transaction (SOP 36): a race inside the transaction leaves a gap, as in every stock document.
    const documentNumber = await nextStockDocumentNumber(movePrefix(body.to_condition), prisma, jakartaMonthKey(now));

    try {
        const outcome = await prisma.$transaction(async (tx): Promise<TransactionOutcome> => {
            const place = await tx.warehouse.findUnique({ where: { slug: body.location_slug }, select: { id: true } });
            if (!place) throw locationNotFound();
            // Lock order (flow.md → Lock order): the Warehouse FOR SHARE, then the item FOR UPDATE.
            const warehouse = await lockItemStockWarehouse(tx, place.id);
            const [item] = await lockItemStockItems(tx, [body.item_id]);
            // An identical request that committed while the locks waited answers first (S11).
            const concurrent = await findRejectReplay(tx, scope, key, requestHash);
            if (concurrent) return { replay: concurrent };

            if (!warehouse) throw locationNotFound();
            // Only a live STANDARD Warehouse takes item stock (BR15, A26, S7b-1).
            if (warehouse.deleted_at || warehouse.stock_role !== "STANDARD") throw locationInvalid();
            assertFgConditionItem(item);

            // The server sets the actor, the status, and the version (contract §6). The conditions come from the body.
            const document = await tx.itemStockConditionDocument.create({
                data: {
                    slug: `icd-${randomUUID()}`,
                    document_number: documentNumber,
                    operation: "RECLASSIFY",
                    item_id: item.id,
                    item_type: "FG",
                    warehouse_id: place.id,
                    from_condition: body.from_condition,
                    to_condition: body.to_condition,
                    qty: body.qty,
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
            // The document id is the posting group and the condition document of both movements (N2, SOP 34).
            await postItemStockEntries(tx, [
                { item_id: item.id, item_type: "FG", warehouse_id: place.id, stock_condition: body.from_condition, delta: -body.qty },
                { item_id: item.id, item_type: "FG", warehouse_id: place.id, stock_condition: body.to_condition, delta: body.qty },
            ], {
                posting_group_id: document.id,
                actor: actor.email,
                reason: moveReason(body.from_condition, body.to_condition, documentNumber),
                condition_document_id: document.id,
            });
            return { documentId: document.id };
        }, WRITE_TX);

        if ("replay" in outcome) return { document: outcome.replay, replayed: true };
        return { document: await readCommittedDocument(outcome.documentId), replayed: false };
    } catch (err) {
        return resolveConcurrent(err, scope, key, requestHash);
    }
}

// The response document is read in one read-only snapshot (flow.md → Reads; L389).
async function readCommittedDocument(documentId: string): Promise<ResponseItemStockConditionDocumentDTO> {
    return prisma.$transaction(async (tx) => {
        await beginItemStockRead(tx, "page");
        return readRejectDocument(tx, documentId);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

// Reversal of a condition document (api.md → Behavior rules; flow.md → Reversal; README AC58, AC96, BR68). The reversal posts
// at its own posting time; its document date is the Jakarta date of the posting (BR15). It takes out the condition the
// original put in (`to_condition`) and puts back the one it took from (`from_condition`).
export async function reverse(slug: string, body: RequestItemStockConditionReverseDTO, actor: RejectActor): Promise<RejectReverseResult> {
    const now = new Date();
    const key = body.idempotency_key.toLowerCase();
    const scope = rejectReverseScope(actor.id);
    const requestHash = rejectReverseRequestHash(slug, body);
    // The replay runs before the version check: a retry after a success answers the first reversal (L363).
    const replay = await replayInSnapshot(scope, key, requestHash);
    if (replay) return { document: replay, replayed: true };

    // Read-only pre-check, no lock: advice only, so a refused request uses no number (flow.md → Document number).
    // One RepeatableRead snapshot for its reads: a commit between them cannot split the answer (L389, README AB21). The snapshot
    // starts with the replay, so an identical reverse that committed after the first replay check answers its first reversal (S11).
    const committed = await prisma.$transaction(async (tx): Promise<ResponseItemStockConditionDocumentDTO | null> => {
        await beginItemStockRead(tx, "page");
        const replayNow = await findRejectReplay(tx, scope, key, requestHash);
        if (replayNow) return replayNow;
        const target = await tx.itemStockConditionDocument.findFirst({
            where: { slug, item_type: "FG" },
            include: {
                reversed_by: { select: { id: true } },
                warehouse: { select: { deleted_at: true } },
                item: { select: { deleted_at: true } },
            },
        });
        if (!target) throw documentNotFound();
        assertReversible(target, body.expected_version);
        if (target.warehouse.deleted_at) throw locationInvalid();
        if (target.item.deleted_at) throw itemNotFound();
        await assertItemStockCovers(tx, [{
            item_id: target.item_id,
            item_type: "FG",
            warehouse_id: target.warehouse_id,
            stock_condition: target.to_condition,
            delta: target.qty.negated(),
        }]);
        return null;
    }, ITEM_STOCK_READ_TX);
    if (committed) return { document: committed, replayed: true };
    // Allocated outside the posting transaction (SOP 36): the Jakarta month key, as in the create.
    const documentNumber = await nextStockDocumentNumber("IRR", prisma, jakartaMonthKey(now));
    const postingDay = jakartaToday(now);

    try {
        const outcome = await prisma.$transaction(async (tx): Promise<TransactionOutcome> => {
            // Lock order (flow.md → Lock order, N3): the document row FOR UPDATE, then the Warehouse, then the item.
            const [locked] = await tx.$queryRaw<Array<{ id: string; warehouse_id: string; item_id: string }>>`
                SELECT id, warehouse_id, item_id FROM item_stock_condition_documents
                WHERE slug = ${slug} AND item_type = 'FG' FOR UPDATE
            `;
            if (!locked) throw documentNotFound();
            await lockItemStockWarehouse(tx, locked.warehouse_id);
            await lockItemStockItems(tx, [locked.item_id]);
            // An identical reverse that committed while the locks waited answers first (S11).
            const concurrent = await findRejectReplay(tx, scope, key, requestHash);
            if (concurrent) return { replay: concurrent };

            // The state checks on the committed row (D12). The ledger repeats the Trash checks after the locks (AC96).
            const original = await tx.itemStockConditionDocument.findUniqueOrThrow({
                where: { id: locked.id },
                include: { reversed_by: { select: { id: true } } },
            });
            assertReversible(original, body.expected_version);

            const reversal = await tx.itemStockConditionDocument.create({
                data: {
                    slug: `icd-${randomUUID()}`,
                    document_number: documentNumber,
                    operation: "REVERSAL",
                    item_id: original.item_id,
                    item_type: "FG",
                    warehouse_id: original.warehouse_id,
                    from_condition: original.to_condition,
                    to_condition: original.from_condition,
                    qty: original.qty,
                    occurred_on: new Date(`${postingDay}T00:00:00.000Z`),
                    reason: body.reason,
                    notes: null,
                    idempotency_scope: scope,
                    idempotency_key: key,
                    request_hash: requestHash,
                    reversal_of_id: original.id,
                    created_by: actor.email,
                },
                select: { id: true },
            });
            // The reversal id is the posting group and the condition document of both movements (N2, SOP 34).
            await postItemStockEntries(tx, [
                { item_id: original.item_id, item_type: "FG", warehouse_id: original.warehouse_id, stock_condition: original.to_condition, delta: original.qty.negated() },
                { item_id: original.item_id, item_type: "FG", warehouse_id: original.warehouse_id, stock_condition: original.from_condition, delta: original.qty },
            ], {
                posting_group_id: reversal.id,
                actor: actor.email,
                reason: reversalReason(original.from_condition, original.to_condition, documentNumber),
                condition_document_id: reversal.id,
            });
            // The original moves to REVERSED only while its version and status still match (D12, N3).
            const updated = await tx.itemStockConditionDocument.updateMany({
                where: { id: original.id, version: body.expected_version, status: "POSTED" },
                data: { status: "REVERSED", version: { increment: 1 } },
            });
            if (updated.count !== 1) throw staleVersionError();
            return { documentId: reversal.id };
        }, WRITE_TX);

        if ("replay" in outcome) return { document: outcome.replay, replayed: true };
        return { document: await readCommittedDocument(outcome.documentId), replayed: false };
    } catch (err) {
        return resolveConcurrent(err, scope, key, requestHash);
    }
}

// The posting reason of a reversal. The GOOD to REJECT reversal keeps its S7b text.
const reversalReason = (fromCondition: StockCondition, toCondition: StockCondition, documentNumber: string): string =>
    fromCondition === "GOOD" && toCondition === "REJECT"
        ? `Pembalik reject FG ${documentNumber}`
        : `Pembalik kondisi FG ${documentNumber}`;

// A concurrent identical request commits first and wins the unique (scope, key): return its document (api.md → Behavior rules).
async function resolveConcurrent(err: unknown, scope: string, key: string, requestHash: string): Promise<RejectCreateResult> {
    if (!(err instanceof AppError) && isPrismaUniqueError(err)) {
        const concurrent = await replayInSnapshot(scope, key, requestHash);
        if (concurrent) return { document: concurrent, replayed: true };
        throw new ConflictError("Posting stok bentrok, coba lagi", "STOCK_POSTING_CONFLICT");
    }
    throw err;
}

// Riwayat Kondisi (api.md → Response shapes; flow.md → Reads; README AC56, A27–A29, S7b-8). The list and the page run in one
// read-only RepeatableRead snapshot (L389, ITEM_STOCK_READ_TX). The list counts and pages in the same snapshot.
export async function list(query: QueryItemStockConditionDTO, db: ItemStockSnapshotClient = prisma): Promise<ResponseItemStockConditionListDTO> {
    const where = rejectListWhere(query.search, query.move);
    const { skip, take } = GetPagination(query.page, query.take);
    return db.$transaction(async (tx) => {
        await beginItemStockRead(tx, "page");
        const total = await tx.itemStockConditionDocument.count({ where });
        const rows = await tx.itemStockConditionDocument.findMany({
            where,
            select: rejectListSelect,
            orderBy: rejectListOrderBy(query.sortBy, query.sortOrder),
            skip,
            take,
        });
        return { items: rows.map(rejectListItemOf), total, page: query.page, take };
    }, ITEM_STOCK_READ_TX);
}

// One FG condition document by its slug. The check of the item type keeps other documents out of the page (api.md → Behavior rules).
// The answer is `{ document }` without `replayed` (ResponseItemStockConditionSchema, api.md → Response shapes).
export async function detail(slug: string, db: ItemStockSnapshotClient = prisma): Promise<ResponseItemStockConditionDTO> {
    const document = await db.$transaction(async (tx) => {
        await beginItemStockRead(tx, "page");
        const found = await tx.itemStockConditionDocument.findFirst({ where: { slug, item_type: "FG" }, select: { id: true } });
        if (!found) throw documentNotFound();
        return readRejectDocument(tx, found.id);
    }, ITEM_STOCK_READ_TX);
    return { document };
}

// Attachments of a condition document (api.md → Behavior rules, Attachments; flow.md → Attachment flow; README AC97, AB23).
// The upload order is N8: checks, S3 put, then one transaction under the document row lock, then a delete on every failure.
// The key of the document's move is checked first: GOOD to REJECT needs the reject key, the other moves the return key.
export async function uploadAttachment(
    slug: string,
    input: RequestItemStockConditionAttachmentDTO,
    file: File,
    actor: RejectActor,
): Promise<ResponseItemStockConditionAttachmentUploadDTO> {
    const document = await prisma.itemStockConditionDocument.findFirst({
        where: { slug, item_type: "FG" },
        select: { id: true, from_condition: true, to_condition: true },
    });
    if (!document) throw documentNotFound();
    assertMoveKey(actor, document.from_condition, document.to_condition);
    const buffer = Buffer.from(await file.arrayBuffer());
    const key = input.idempotency_key.toLowerCase();
    const title = input.title.trim();
    const originalName = file.name.slice(0, 255);
    const requestHash = rejectAttachmentRequestHash({
        title,
        original_name: originalName,
        mime_type: file.type,
        size_bytes: file.size,
        content_sha256: createHash("sha256").update(buffer).digest("hex"),
    });
    // The replay runs first: a retry gets its first answer also after the cap changed (S11).
    const replay = await findRejectAttachmentReplay(prisma, document.id, key, requestHash);
    if (replay) return replay;
    // Checks before S3 (api.md → Attachments, advice): a refused file or a full document uses no object.
    const detected = assertDocumentFile(buffer, file.type, file.size);
    // An identical upload that committed while the checks ran answers first (S11). Only then the cap pre-check counts the files.
    const committed = await findRejectAttachmentReplay(prisma, document.id, key, requestHash);
    if (committed) return committed;
    await assertRejectAttachmentCap(prisma, document.id);

    // S3 first, outside the document lock: the row never points to a missing object (N8).
    const fileKey = generateKey("item-stock/reject", document.id, detected.extension);
    await putObject(fileKey, buffer, detected.mime);
    try {
        const outcome = await prisma.$transaction(async (tx): Promise<ResponseItemStockConditionAttachmentUploadDTO> => {
            // The document row FOR UPDATE first. The replay and the cap are read under this lock (D14, L233).
            const [locked] = await tx.$queryRaw<Array<{ id: string }>>`
                SELECT id FROM item_stock_condition_documents WHERE slug = ${slug} AND item_type = 'FG' FOR UPDATE
            `;
            if (!locked) throw documentNotFound();
            const concurrent = await findRejectAttachmentReplay(tx, locked.id, key, requestHash);
            if (concurrent) return concurrent;
            await assertRejectAttachmentCap(tx, locked.id);
            // No version bump: an upload changes no quantity and no document state (api.md → Attachments).
            const created = await tx.itemStockDocumentAttachment.create({
                data: {
                    slug: `isda-${randomUUID()}`,
                    document_id: locked.id,
                    title,
                    file_key: fileKey,
                    original_name: originalName,
                    mime_type: detected.mime,
                    size_bytes: file.size,
                    uploaded_by: actor.email,
                    idempotency_key: key,
                    request_hash: requestHash,
                },
                select: rejectAttachmentSelect,
            });
            return rejectAttachmentUploadOf(created, false);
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
    await deleteObject(fileKey).catch(() => logger.warn("orphan item stock condition attachment object", { key: fileKey }));
}

// Download of one attachment as a presigned link (api.md → Response shapes; AB23). The storage key never leaves the service.
export async function getAttachmentDownload(slug: string, attachmentSlug: string): Promise<ResponseItemStockConditionAttachmentDownloadDTO> {
    const attachment = await prisma.itemStockDocumentAttachment.findFirst({
        where: { slug: attachmentSlug, document: { slug, item_type: "FG" } },
        select: { file_key: true, original_name: true },
    });
    if (!attachment) throw new NotFoundError("Lampiran tidak ditemukan", "STOCK_DOCUMENT_NOT_FOUND");
    const ttl = env.S3_PRESIGNED_TTL_SEC;
    // RFC 5987 encoding keeps quotes, CR/LF and other control characters in original_name out of the header.
    const contentDisposition = `inline; filename*=UTF-8''${encodeURIComponent(attachment.original_name || "lampiran")}`;
    return { url: presignUrl(attachment.file_key, ttl, { contentDisposition }), expires_at: new Date(Date.now() + ttl * 1000) };
}
