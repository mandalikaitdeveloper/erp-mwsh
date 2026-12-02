import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { rejectDateBounds } from "@erp/shared/warehouse/item-stock/reject/reject-date";
import prisma from "../../../../../config/prisma.js";
import { AppError, BadRequestError, ConflictError, NotFoundError } from "../../../../../lib/errors.js";
import { assertItemStockCovers, lockItemStockItems, lockItemStockWarehouse, postItemStockEntries } from "../../../../../lib/item-stock-ledger.js";
import { isPrismaUniqueError } from "../../../../../lib/prisma-errors.js";
import { jakartaToday } from "../../../../../lib/outlet-safety-stock.js";
import { nextStockDocumentNumber } from "../../../../../lib/stock-document-number.js";
import { beginItemStockRead } from "../stock/stock-read.shared.js";
import type { RequestItemStockRejectDTO, ResponseItemStockRejectDocumentDTO } from "./reject.schema.js";
import {
    findRejectReplay,
    readRejectDocument,
    rejectCreateRequestHash,
    rejectCreateScope,
    type RejectActor,
} from "./reject-write.shared.js";

// FG reject create (api.md → Behavior rules; flow.md → Reject and reverse (S7b), reject checks 1–7). The reverse and the reads
// of the module follow in later tasks. The posting time is the database clock of the movement insert (BR4); the body has no time.

export type RejectCreateResult = { document: ResponseItemStockRejectDocumentDTO; replayed: boolean };

type TransactionOutcome = { replay: ResponseItemStockRejectDocumentDTO } | { documentId: string };

// Waits for a lock held by another posting (flow.md → Lock order), as the adjust does (stock.service.ts WRITE_TX).
const WRITE_TX = { maxWait: 10_000, timeout: 30_000 };

const itemNotFound = () => new NotFoundError("Item tidak ditemukan", "STOCK_ITEM_NOT_FOUND");
const locationNotFound = () => new NotFoundError("Gudang tidak ditemukan", "STOCK_LOCATION_NOT_FOUND");
const locationInvalid = () => new BadRequestError("Gudang tidak dapat dipakai untuk stok item", "STOCK_LOCATION_INVALID");

// The window of the document date (README BR15, AC98): one code, two messages (api.md → Error cases).
function assertDateWindow(occurredOn: string, now: Date): void {
    const bounds = rejectDateBounds(jakartaToday(now));
    if (occurredOn > bounds.max) {
        throw new BadRequestError("Tanggal tidak boleh melewati hari ini", "STOCK_DATE_INVALID");
    }
    if (occurredOn < bounds.min) {
        throw new BadRequestError("Tanggal kejadian maksimal 6 bulan ke belakang", "STOCK_DATE_INVALID");
    }
}

// Read-only pre-check before a number is used (flow.md → Reject and reverse, check 4). It takes no lock and is advice only:
// the posting checks again under its locks.
async function precheck(body: RequestItemStockRejectDTO): Promise<void> {
    const item = await prisma.item.findUnique({ where: { id: body.item_id }, select: { type: true, deleted_at: true } });
    if (!item || item.deleted_at || item.type !== "FG") throw itemNotFound();
    const warehouse = await prisma.warehouse.findUnique({
        where: { slug: body.location_slug },
        select: { id: true, stock_role: true, deleted_at: true },
    });
    if (!warehouse) throw locationNotFound();
    if (warehouse.deleted_at || warehouse.stock_role !== "STANDARD") throw locationInvalid();
    await assertItemStockCovers(prisma, [{
        item_id: body.item_id,
        item_type: "FG",
        warehouse_id: warehouse.id,
        stock_condition: "GOOD",
        delta: -body.qty,
    }]);
}

// The month key of the document number: the Asia/Jakarta month, `YYYYMM` (flow.md → Document number, SOP 36).
const jakartaMonthKey = (now: Date): string => jakartaToday(now).slice(0, 7).replace("-", "");

export async function create(body: RequestItemStockRejectDTO, actor: RejectActor): Promise<RejectCreateResult> {
    const now = new Date();
    const key = body.idempotency_key.toLowerCase();
    const scope = rejectCreateScope(actor.id);
    const requestHash = rejectCreateRequestHash(body);
    // The replay runs first: a retry gets its first answer also after the date or the Warehouse changed (S11).
    const replay = await findRejectReplay(prisma, scope, key, requestHash);
    if (replay) return { document: replay, replayed: true };

    assertDateWindow(body.occurred_on, now);
    await precheck(body);
    // Allocated outside the posting transaction (SOP 36): a race inside the transaction leaves a gap, as in every stock document.
    const documentNumber = await nextStockDocumentNumber("IRJ", prisma, jakartaMonthKey(now));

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
            if (!item || item.deleted_at || item.type !== "FG") throw itemNotFound();

            // The server sets GOOD → REJECT, the actor, the status, and the version (contract §6).
            const document = await tx.itemStockConditionDocument.create({
                data: {
                    slug: `icd-${randomUUID()}`,
                    document_number: documentNumber,
                    operation: "RECLASSIFY",
                    item_id: item.id,
                    item_type: "FG",
                    warehouse_id: place.id,
                    from_condition: "GOOD",
                    to_condition: "REJECT",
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
                { item_id: item.id, item_type: "FG", warehouse_id: place.id, stock_condition: "GOOD", delta: -body.qty },
                { item_id: item.id, item_type: "FG", warehouse_id: place.id, stock_condition: "REJECT", delta: body.qty },
            ], {
                posting_group_id: document.id,
                actor: actor.email,
                reason: `Reject FG ${documentNumber}`,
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
async function readCommittedDocument(documentId: string): Promise<ResponseItemStockRejectDocumentDTO> {
    return prisma.$transaction(async (tx) => {
        await beginItemStockRead(tx, "page");
        return readRejectDocument(tx, documentId);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

// A concurrent identical request commits first and wins the unique (scope, key): return its document (api.md → Behavior rules).
async function resolveConcurrent(err: unknown, scope: string, key: string, requestHash: string): Promise<RejectCreateResult> {
    if (!(err instanceof AppError) && isPrismaUniqueError(err)) {
        const concurrent = await findRejectReplay(prisma, scope, key, requestHash);
        if (concurrent) return { document: concurrent, replayed: true };
        throw new ConflictError("Posting stok bentrok, coba lagi", "STOCK_POSTING_CONFLICT");
    }
    throw err;
}
