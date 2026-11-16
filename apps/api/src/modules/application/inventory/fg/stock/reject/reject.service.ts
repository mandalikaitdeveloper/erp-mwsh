import { createHash, randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import prisma from "../../../../../../config/prisma.js";
import { env } from "../../../../../../config/env.js";
import { assertDocumentFile } from "../../../../../../lib/document-file.js";
import { AppError, BadRequestError, ConflictError, NotFoundError } from "../../../../../../lib/errors.js";
import { logger } from "../../../../../../lib/logger.js";
import { isPrismaUniqueError } from "../../../../../../lib/prisma-errors.js";
import { deleteObject, presignUrl, putObject } from "../../../../../../lib/s3.js";
import {
    integrationManagedLocationError, lockOutletsForStockWrite, lockStockWarehouse, postStockEntries, stockRequestHash,
} from "../../../../../../lib/stock-ledger.js";
import { GetPagination } from "../../../../../../lib/utils/pagination.js";
import { lockItems } from "../../../../../../lib/item-lock.js";
import { itemNotFound } from "../../../shared/item-access.shared.js";
import { resolveItemId } from "../../../shared/item-resolve.shared.js";
import type { PaginatedResponse, RequestUser } from "../../../../../../types/index.js";
import {
    DOCUMENT_ATTACHMENT_MAX_ACTIVE,
    DOCUMENT_ATTACHMENT_MAX_TOTAL,
    ResponseDocumentAttachmentSchema,
    type QueryRejectFGDTO,
    type RequestRejectFGDTO,
    type ResponseDocumentAttachmentDTO,
    type ResponseDocumentAttachmentDownloadDTO,
    type ResponseRejectFGDTO,
} from "./reject.schema.js";

type RejectActor = Pick<RequestUser, "id" | "email">;
type Client = Prisma.TransactionClient;

export type RejectFGResult = { document: ResponseRejectFGDTO; replayed: boolean };
type TransactionOutcome = { replay: ResponseRejectFGDTO } | { documentId: string };
export type RejectAttachmentResult = { attachment: ResponseDocumentAttachmentDTO; replayed: boolean };
export type ReverseRejectFGInput = { expected_version: number; idempotency_key: string; reason: string };
export type UploadRejectAttachmentInput = { title: string; expected_version: number; idempotency_key: string };
export type RemoveRejectAttachmentInput = { expected_version: number; idempotency_key: string; reason: string };

// Idempotency scopes are per actor (contract §4): the same key from another actor is a new request.
const CREATE_SCOPE = "FG_STOCK_REJECT";
const REVERSE_SCOPE = "FG_STOCK_REJECT_REVERSE";

const documentInclude = {
    movements: { orderBy: { id: "asc" }, select: { stock_condition: true, qty_before: true, qty_after: true } },
    attachments: { orderBy: { created_at: "asc" } },
    reversal_of: { select: { slug: true, document_number: true } },
    reversed_by: { select: { slug: true, document_number: true } },
} satisfies Prisma.StockConditionDocumentInclude;
type DocumentRow = Prisma.StockConditionDocumentGetPayload<{ include: typeof documentInclude }>;
type AttachmentRow = DocumentRow["attachments"][number];

const documentNotFound = () => new NotFoundError("Dokumen reject FG tidak ditemukan", "STOCK_DOCUMENT_NOT_FOUND");
const staleVersion = () => new ConflictError("Versi dokumen sudah berubah, muat ulang data", "STALE_VERSION");
const idempotencyConflict = () => new ConflictError("Idempotency key sudah dipakai untuk payload lain", "IDEMPOTENCY_CONFLICT");

// Same window as the stock adjustments: up to 6 months back, never a later month.
const MAX_CORRECTION_MONTHS_BACK = 6;

// One Asia/Jakarta calendar for the "not after today" limit and the correction window (SEC-BE-05).
function jakartaCalendar(): { today: string; currentPeriod: Date } {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    return { today, currentPeriod: new Date(`${today.slice(0, 7)}-01T00:00:00.000Z`) };
}

// Business date: not after today and inside the stock correction window, both in Asia/Jakarta.
function resolveOccurredOn(value: string): { date: Date; period: Date } {
    const { today, currentPeriod } = jakartaCalendar();
    if (value > today) {
        throw new BadRequestError("Tanggal tidak boleh melewati hari ini", "STOCK_DATE_INVALID");
    }
    const date = new Date(`${value}T00:00:00.000Z`);
    const period = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
    const monthsBack =
        (currentPeriod.getUTCFullYear() - period.getUTCFullYear()) * 12 +
        (currentPeriod.getUTCMonth() - period.getUTCMonth());
    if (monthsBack < 0 || monthsBack > MAX_CORRECTION_MONTHS_BACK) {
        throw new BadRequestError("Bulan di luar jangkauan koreksi (maks 6 bulan ke belakang, tidak boleh bulan depan)");
    }
    return { date, period };
}

// Plan 2 (BR6): outlet share lock (lock level 2), then 409 when an integration client writes the outlet.
// Callers check their replay before this, so a retry never gets 409 (plan N10).
async function assertOutletNotManaged(tx: Client, outletId: string): Promise<void> {
    const owners = await lockOutletsForStockWrite(tx, [outletId]);
    if (owners.get(outletId)) throw integrationManagedLocationError();
}

// Same rule without the outlet lock, for the read-only pre-check before the number allocation (#135).
// The posting transaction repeats the locked check, so this read only keeps a refused request from using a number.
async function assertOutletNotManagedUnlocked(client: Client, outletId: string): Promise<void> {
    const active = await client.integrationStockLocation.findFirst({ where: { outlet_id: outletId, removed_at: null }, select: { id: true } });
    if (active) throw integrationManagedLocationError();
}

async function resolveLocation(
    tx: Client,
    type: RequestRejectFGDTO["location_type"],
    slug: string,
    { lock }: { lock: boolean } = { lock: true },
): Promise<{ id: string; type: RequestRejectFGDTO["location_type"]; slug: string; name: string }> {
    if (type === "WAREHOUSE") {
        const warehouse = await tx.warehouse.findFirst({
            where: { slug, type: { has: "FINISH_GOODS" }, deleted_at: null },
            select: { id: true, slug: true, name: true, stock_role: true },
        });
        if (!warehouse) throw new NotFoundError("Lokasi tidak ditemukan", "STOCK_LOCATION_NOT_FOUND");
        // Lock order (lib/stock-ledger.ts): warehouse share lock, then the role committed at lock time (review r1 F2).
        // The unlocked read serves only the pre-check before the number allocation; the posting locks again.
        const role = lock ? await lockStockWarehouse(tx, warehouse.id) : warehouse.stock_role;
        if (role === null) throw new NotFoundError("Lokasi tidak ditemukan", "STOCK_LOCATION_NOT_FOUND");
        if (role === "QC_INCOMING") {
            throw new BadRequestError("Gudang QC_INCOMING tidak menyimpan stok FG", "WAREHOUSE_STOCK_ROLE_INVALID");
        }
        return { id: warehouse.id, type, slug: warehouse.slug, name: warehouse.name };
    }
    const outlet = await tx.outlet.findFirst({ where: { slug, deleted_at: null }, select: { id: true, slug: true, name: true } });
    if (!outlet) throw new NotFoundError("Lokasi tidak ditemukan", "STOCK_LOCATION_NOT_FOUND");
    if (lock) await assertOutletNotManaged(tx, outlet.id);
    else await assertOutletNotManagedUnlocked(tx, outlet.id);
    return { id: outlet.id, type, slug: outlet.slug, name: outlet.name };
}

// Monthly sequence per prefix (#135). One statement allocates the number and commits on its own,
// before the posting transaction, so a slow posting never blocks the numbers of other documents.
// A posting that fails after this call leaves a gap; document_number @unique still guards the value.
async function nextDocumentNumber(prefix: "RJF" | "RJR"): Promise<string> {
    const now = new Date();
    const periodKey = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
    const [row] = await prisma.$queryRaw<Array<{ sequence_value: number }>>`
        INSERT INTO stock_document_sequences (document_type, period_key, next_value, updated_at)
        VALUES (${prefix}::"StockDocumentSequenceType", ${periodKey}, 2, NOW() AT TIME ZONE 'UTC')
        ON CONFLICT (document_type, period_key)
        DO UPDATE SET next_value = stock_document_sequences.next_value + 1, updated_at = NOW() AT TIME ZONE 'UTC'
        WHERE stock_document_sequences.next_value <= 99999
        RETURNING next_value - 1 AS sequence_value
    `;
    if (!row) throw new ConflictError("Nomor dokumen bulanan sudah habis", "STOCK_DOCUMENT_SEQUENCE_EXHAUSTED");
    return `${prefix}-${periodKey}-${String(row.sequence_value).padStart(5, "0")}`;
}

const insufficientBalance = () => new BadRequestError("Saldo kondisi stok tidak mencukupi", "STOCK_INSUFFICIENT");

// Necessary, not sufficient: the balance in effect for the period must cover the quantity. The ledger
// still decides inside the posting transaction; this read only keeps a refused request from using a number.
async function assertBalanceCovers(
    itemId: string, locationId: string, condition: "GOOD" | "REJECT", period: Date, qty: number,
): Promise<void> {
    const row = await prisma.itemStock.findFirst({
        where: { item_id: itemId, location_id: locationId, stock_condition: condition, period_month: { lte: period } },
        orderBy: { period_month: "desc" },
        select: { qty: true },
    });
    if (!row || row.qty.lessThan(qty)) throw insufficientBalance();
}

// The item of a document: item_id, or entity_id for a posted row the backfill left without one (RC6).
const itemIdOf = (row: { item_id: string | null; entity_id: string }) => row.item_id ?? row.entity_id;

const FG_NOT_FOUND = "FG tidak ditemukan";

type ReversibleDocument = { operation: string; version: number; status: string; reversed_by: { id: string } | null };

function assertReversible(document: ReversibleDocument, expectedVersion: number): void {
    if (document.operation !== "RECLASSIFY") {
        throw new BadRequestError("Dokumen pembalik tidak dapat dibalik lagi", "STOCK_DOCUMENT_STATE_INVALID");
    }
    if (document.version !== expectedVersion) throw staleVersion();
    if (document.status === "REVERSED" || document.reversed_by) {
        throw new ConflictError("Dokumen reject sudah dibalik", "STOCK_DOCUMENT_REVERSED");
    }
}

const toAttachment = (row: AttachmentRow): ResponseDocumentAttachmentDTO =>
    ResponseDocumentAttachmentSchema.parse({
        slug: row.slug, title: row.title, original_name: row.original_name, mime_type: row.mime_type,
        size_bytes: row.size_bytes, uploaded_by: row.uploaded_by, created_at: row.created_at, deleted_at: row.deleted_at,
    });

const balanceOf = (row: DocumentRow, condition: "GOOD" | "REJECT") => {
    const movement = row.movements.find((m) => m.stock_condition === condition);
    return { before: Number(movement?.qty_before ?? 0), after: Number(movement?.qty_after ?? 0) };
};

// Inventory-only projection: FG identity, location identity, balances, references, and attachments.
async function toResponses(client: Client, rows: DocumentRow[]): Promise<ResponseRejectFGDTO[]> {
    const ids = (type: "WAREHOUSE" | "OUTLET") => [...new Set(rows.filter((r) => r.location_type === type).map((r) => r.location_id))];
    const [fgs, warehouses, outlets] = await Promise.all([
        client.item.findMany({ where: { id: { in: [...new Set(rows.map(itemIdOf))] } }, select: { id: true, slug: true, sku: true, name: true } }),
        client.warehouse.findMany({ where: { id: { in: ids("WAREHOUSE") } }, select: { id: true, slug: true, name: true } }),
        client.outlet.findMany({ where: { id: { in: ids("OUTLET") } }, select: { id: true, slug: true, name: true } }),
    ]);
    const fgById = new Map(fgs.map((fg) => [fg.id, fg]));
    const locationById = new Map([...warehouses, ...outlets].map((location) => [location.id, location]));
    return rows.map((row) => {
        const fg = fgById.get(itemIdOf(row));
        const location = locationById.get(row.location_id);
        return {
            slug: row.slug,
            document_number: row.document_number,
            version: row.version,
            status: row.status,
            operation: row.operation,
            fg: { slug: fg?.slug ?? "", sku: fg?.sku ?? "", name: fg?.name ?? "" },
            location: { type: row.location_type, slug: location?.slug ?? "", name: location?.name ?? "" },
            occurred_on: row.occurred_on.toISOString().slice(0, 10),
            qty: Number(row.qty),
            reason: row.reason,
            notes: row.notes,
            balances: { good: balanceOf(row, "GOOD"), reject: balanceOf(row, "REJECT") },
            posting_group_id: row.posting_group_id,
            created_by: row.created_by,
            created_at: row.created_at,
            reversal_of: row.reversal_of,
            reversed_by: row.reversed_by,
            attachments: row.attachments.map(toAttachment),
        };
    });
}

async function loadDocument(client: Client, where: Prisma.StockConditionDocumentWhereInput): Promise<ResponseRejectFGDTO> {
    const row = await client.stockConditionDocument.findFirst({ where: { ...where, entity_type: "FG" }, include: documentInclude });
    if (!row) throw documentNotFound();
    return (await toResponses(client, [row]))[0]!;
}

// Returns the first document for an identical retry; the same key with another payload is a conflict.
async function findReplay(client: Client, scope: string, key: string, requestHash: string): Promise<ResponseRejectFGDTO | null> {
    const row = await client.stockConditionDocument.findFirst({
        where: { idempotency_scope: scope, idempotency_key: key },
        include: documentInclude,
    });
    if (!row) return null;
    if (row.request_hash !== requestHash) throw idempotencyConflict();
    return (await toResponses(client, [row]))[0]!;
}

// A concurrent identical request commits first and wins the unique (scope, key); return its document.
async function resolveConcurrent(err: unknown, scope: string, key: string, requestHash: string): Promise<RejectFGResult> {
    if (!(err instanceof AppError) && isPrismaUniqueError(err)) {
        const concurrent = await findReplay(prisma, scope, key, requestHash);
        if (concurrent) return { document: concurrent, replayed: true };
        throw new ConflictError("Posting stok bentrok, coba lagi", "STOCK_POSTING_CONFLICT");
    }
    throw err;
}

export const create = async (data: RequestRejectFGDTO, actor: RejectActor): Promise<RejectFGResult> => {
    const scope = `${CREATE_SCOPE}:${actor.id}`;
    const reason = data.reason.trim();
    const notes = data.notes?.trim() || null;
    const requestHash = stockRequestHash({
        fg_slug: data.fg_slug, location_type: data.location_type, location_slug: data.location_slug,
        occurred_on: data.occurred_on, qty: data.qty, reason, notes,
    });
    // The replay lookup runs before the date, version, and balance checks.
    const replay = await findReplay(prisma, scope, data.idempotency_key, requestHash);
    if (replay) return { document: replay, replayed: true };
    const { date, period } = resolveOccurredOn(data.occurred_on);
    // Read-only pre-check: a request that cannot post never uses a number (security review, sequence burn).
    const targetId = await resolveItemId(prisma, data.fg_slug, "FG");
    const target = targetId
        ? await prisma.item.findFirst({ where: { id: targetId, deleted_at: null, fg_detail: { is: { removed_at: null } } }, select: { id: true } })
        : null;
    if (!target) throw itemNotFound(FG_NOT_FOUND);
    const targetLocation = await resolveLocation(prisma, data.location_type, data.location_slug, { lock: false });
    await assertBalanceCovers(target.id, targetLocation.id, "GOOD", period, data.qty);
    // Allocated outside the posting transaction (#135); only a race or a replay found below leaves a gap.
    const documentNumber = await nextDocumentNumber("RJF");

    try {
        const outcome = await prisma.$transaction(async (tx): Promise<TransactionOutcome> => {
            // Check the replay again before any balance check: a concurrent identical create may have committed (review r1 F3).
            const concurrent = await findReplay(tx, scope, data.idempotency_key, requestHash);
            if (concurrent) return { replay: concurrent };
            // Lock order (lib/stock-ledger.ts): warehouse or outlet share lock, then the item (N3), then balance rows.
            const location = await resolveLocation(tx, data.location_type, data.location_slug);
            const fg = (await lockItems(tx, [target.id])).get(target.id);
            if (!fg || fg.deleted_at !== null || !fg.fg_role) throw itemNotFound(FG_NOT_FOUND);
            const postingGroupId = randomUUID();
            // The server sets GOOD -> REJECT, the actor, and the status (contract §6).
            const document = await tx.stockConditionDocument.create({
                data: {
                    slug: `scd-${randomUUID()}`, document_number: documentNumber, operation: "RECLASSIFY",
                    entity_type: "FG", entity_id: fg.id, item_id: fg.id, location_type: location.type, location_id: location.id,
                    from_condition: "GOOD", to_condition: "REJECT", qty: data.qty, occurred_on: date, reason, notes,
                    posting_group_id: postingGroupId, idempotency_scope: scope, idempotency_key: data.idempotency_key,
                    request_hash: requestHash, created_by: actor.email,
                },
                select: { id: true },
            });
            // One atomic posting at the same location: no physical transfer and no automatic return (ST-13).
            await postStockEntries(tx, [
                { entity_type: "FG", entity_id: fg.id, location_id: location.id, stock_condition: "GOOD", period_month: period, delta: -data.qty },
                { entity_type: "FG", entity_id: fg.id, location_id: location.id, stock_condition: "REJECT", period_month: period, delta: data.qty },
            ], { posting_group_id: postingGroupId, actor: actor.email, reason: `Reject FG ${documentNumber}`, condition_document_id: document.id });
            return { documentId: document.id };
        });
        if ("replay" in outcome) return { document: outcome.replay, replayed: true };
        return { document: await loadDocument(prisma, { id: outcome.documentId }), replayed: false };
    } catch (err) {
        return resolveConcurrent(err, scope, data.idempotency_key, requestHash);
    }
};

export const reverse = async (slug: string, data: ReverseRejectFGInput, actor: RejectActor): Promise<RejectFGResult> => {
    const scope = `${REVERSE_SCOPE}:${actor.id}`;
    const reason = data.reason.trim();
    const requestHash = stockRequestHash({ slug, expected_version: data.expected_version, reason });
    // Replay first: a retry after the version changed still returns the first reversal (contract §4).
    const replay = await findReplay(prisma, scope, data.idempotency_key, requestHash);
    if (replay) return { document: replay, replayed: true };
    const { date, period } = resolveOccurredOn(jakartaCalendar().today);
    // Read-only pre-check: a reverse that cannot post never uses a number (security review, sequence burn).
    const target = await prisma.stockConditionDocument.findFirst({
        where: { slug, entity_type: "FG" },
        select: { entity_id: true, item_id: true, location_id: true, location_type: true, qty: true, operation: true, version: true, status: true, reversed_by: { select: { id: true } } },
    });
    if (!target) throw documentNotFound();
    assertReversible(target, data.expected_version);
    if (target.location_type === "OUTLET") await assertOutletNotManagedUnlocked(prisma, target.location_id);
    await assertBalanceCovers(itemIdOf(target), target.location_id, "REJECT", period, target.qty.toNumber());
    // Allocated outside the posting transaction (#135); only a race leaves a gap.
    const documentNumber = await nextDocumentNumber("RJR");

    try {
        const outcome = await prisma.$transaction(async (tx): Promise<TransactionOutcome> => {
            // Document lock first, then the stock locks inside the ledger.
            const [locked] = await tx.$queryRaw<Array<{ id: string }>>`
                SELECT id FROM stock_condition_documents WHERE slug = ${slug} AND entity_type = 'FG' FOR UPDATE
            `;
            if (!locked) throw documentNotFound();
            // A concurrent identical reverse committed while this one waited: replay before the version check (review r1 F3).
            const concurrent = await findReplay(tx, scope, data.idempotency_key, requestHash);
            if (concurrent) return { replay: concurrent };
            const original = await tx.stockConditionDocument.findUniqueOrThrow({
                where: { id: locked.id },
                include: { reversed_by: { select: { id: true } } },
            });
            assertReversible(original, data.expected_version);
            if (original.location_type === "OUTLET") await assertOutletNotManaged(tx, original.location_id);

            const postingGroupId = randomUUID();
            const itemId = itemIdOf(original);
            const reversal = await tx.stockConditionDocument.create({
                data: {
                    slug: `scd-${randomUUID()}`, document_number: documentNumber, operation: "REVERSAL",
                    entity_type: "FG", entity_id: original.entity_id, item_id: itemId, location_type: original.location_type, location_id: original.location_id,
                    from_condition: "REJECT", to_condition: "GOOD", qty: original.qty, occurred_on: date, reason, notes: null,
                    posting_group_id: postingGroupId, idempotency_scope: scope, idempotency_key: data.idempotency_key,
                    request_hash: requestHash, reversal_of_id: original.id, created_by: actor.email,
                },
                select: { id: true },
            });
            // The full document is reversed once; a missing REJECT balance refuses the reversal.
            await postStockEntries(tx, [
                { entity_type: "FG", entity_id: itemId, location_id: original.location_id, stock_condition: "REJECT", period_month: period, delta: original.qty.negated() },
                { entity_type: "FG", entity_id: itemId, location_id: original.location_id, stock_condition: "GOOD", period_month: period, delta: original.qty },
            ], { posting_group_id: postingGroupId, actor: actor.email, reason: `Pembalik reject FG ${documentNumber}`, condition_document_id: reversal.id });
            const updated = await tx.stockConditionDocument.updateMany({
                where: { id: original.id, version: data.expected_version },
                data: { status: "REVERSED", version: { increment: 1 } },
            });
            if (updated.count !== 1) throw staleVersion();
            return { documentId: reversal.id };
        });
        if ("replay" in outcome) return { document: outcome.replay, replayed: true };
        return { document: await loadDocument(prisma, { id: outcome.documentId }), replayed: false };
    } catch (err) {
        return resolveConcurrent(err, scope, data.idempotency_key, requestHash);
    }
};

export const detail = async (slug: string): Promise<ResponseRejectFGDTO> => loadDocument(prisma, { slug });

export const list = async (query: QueryRejectFGDTO): Promise<PaginatedResponse<ResponseRejectFGDTO, QueryRejectFGDTO>> => {
    const { skip, take } = GetPagination(query.page, query.take);
    const and: Prisma.StockConditionDocumentWhereInput[] = [{ entity_type: "FG" }];
    if (query.status) and.push({ status: query.status });
    if (query.date_from || query.date_to) {
        and.push({ occurred_on: {
            ...(query.date_from && { gte: new Date(`${query.date_from}T00:00:00.000Z`) }),
            ...(query.date_to && { lte: new Date(`${query.date_to}T00:00:00.000Z`) }),
        } });
    }
    if (query.fg_slug) {
        const fgId = await resolveItemId(prisma, query.fg_slug, "FG");
        and.push({ OR: [{ item_id: fgId ?? "" }, { item_id: null, entity_id: fgId ?? "" }] });
    }
    if (query.location_type) and.push({ location_type: query.location_type });
    if (query.location_slug) {
        const [warehouse, outlet] = await Promise.all([
            query.location_type === "OUTLET" ? null : prisma.warehouse.findFirst({ where: { slug: query.location_slug }, select: { id: true } }),
            query.location_type === "WAREHOUSE" ? null : prisma.outlet.findFirst({ where: { slug: query.location_slug }, select: { id: true } }),
        ]);
        and.push({ location_id: { in: [warehouse?.id, outlet?.id].filter((id): id is string => id !== undefined) } });
    }
    if (query.search) {
        const fgs = await prisma.item.findMany({
            where: { OR: [{ sku: { contains: query.search, mode: "insensitive" } }, { name: { contains: query.search, mode: "insensitive" } }] },
            select: { id: true },
            take: 500,
        });
        const fgIds = fgs.map((fg) => fg.id);
        and.push({ OR: [
            { document_number: { startsWith: query.search.toUpperCase() } },
            { item_id: { in: fgIds } },
            { item_id: null, entity_id: { in: fgIds } },
        ] });
    }
    const where: Prisma.StockConditionDocumentWhereInput = { AND: and };
    const [rows, total] = await Promise.all([
        prisma.stockConditionDocument.findMany({
            where, include: documentInclude, skip, take,
            orderBy: [{ [query.sortBy]: query.sortOrder }, { created_at: query.sortOrder }],
        }),
        prisma.stockConditionDocument.count({ where }),
    ]);
    return { items: await toResponses(prisma, rows), total, page: query.page, take, query };
};

// ─── Attachments ──────────────────────────────────────────────────────

async function lockDocument(tx: Client, slug: string): Promise<{ id: string; version: number }> {
    const [locked] = await tx.$queryRaw<Array<{ id: string; version: number }>>`
        SELECT id, version FROM stock_condition_documents WHERE slug = ${slug} AND entity_type = 'FG' FOR UPDATE
    `;
    if (!locked) throw documentNotFound();
    return locked;
}

// Two caps: active attachments, and every row of the document. A deleted attachment keeps its S3
// object until the purge job runs, so upload and delete churn counts toward the total (#136).
async function attachmentLimitError(client: Client, documentId: string): Promise<BadRequestError | null> {
    const [active, total] = await Promise.all([
        client.stockDocumentAttachment.count({ where: { document_id: documentId, deleted_at: null } }),
        client.stockDocumentAttachment.count({ where: { document_id: documentId } }),
    ]);
    if (total >= DOCUMENT_ATTACHMENT_MAX_TOTAL) {
        return new BadRequestError(
            `Maksimal ${DOCUMENT_ATTACHMENT_MAX_TOTAL} lampiran per dokumen, termasuk yang sudah dihapus`,
            "DOCUMENT_ATTACHMENT_TOTAL_REACHED",
        );
    }
    if (active >= DOCUMENT_ATTACHMENT_MAX_ACTIVE) {
        return new BadRequestError(`Maksimal ${DOCUMENT_ATTACHMENT_MAX_ACTIVE} lampiran aktif per dokumen`, "DOCUMENT_LIMIT_REACHED");
    }
    return null;
}

async function findAttachmentReplay(client: Client, documentId: string, key: string, requestHash: string): Promise<ResponseDocumentAttachmentDTO | null> {
    const row = await client.stockDocumentAttachment.findFirst({ where: { document_id: documentId, idempotency_key: key } });
    if (!row) return null;
    if (row.request_hash !== requestHash) throw idempotencyConflict();
    return toAttachment(row);
}

export const uploadAttachment = async (
    slug: string,
    input: UploadRejectAttachmentInput,
    file: File,
    actor: RejectActor,
): Promise<RejectAttachmentResult> => {
    const document = await prisma.stockConditionDocument.findFirst({ where: { slug, entity_type: "FG" }, select: { id: true } });
    if (!document) throw documentNotFound();
    const buffer = Buffer.from(await file.arrayBuffer());
    const title = input.title.trim();
    const originalName = file.name.slice(0, 255);
    const requestHash = stockRequestHash({
        title, expected_version: input.expected_version, original_name: originalName, mime_type: file.type,
        size_bytes: file.size, content_sha256: createHash("sha256").update(buffer).digest("hex"),
    });
    const replay = await findAttachmentReplay(prisma, document.id, input.idempotency_key, requestHash);
    if (replay) return { attachment: replay, replayed: true };
    // Pre-checks outside the lock keep obvious rejections away from S3; the lock repeats the limit check.
    const detected = assertDocumentFile(buffer, file.type, file.size);
    const limit = await attachmentLimitError(prisma, document.id);
    if (limit) {
        // A concurrent identical upload can fill the last slot after the first replay lookup:
        // return its replay instead of the limit error, without an S3 upload (review r2 F1).
        const concurrent = await findAttachmentReplay(prisma, document.id, input.idempotency_key, requestHash);
        if (concurrent) return { attachment: concurrent, replayed: true };
        throw limit;
    }

    // S3 first (outside the document lock); metadata must never point at a missing object.
    const key = `stock-condition-documents/${document.id}/${randomUUID()}.${detected.extension}`;
    await putObject(key, buffer, detected.mime);
    try {
        const outcome = await prisma.$transaction(async (tx): Promise<{ replay: ResponseDocumentAttachmentDTO } | { created: AttachmentRow }> => {
            const locked = await lockDocument(tx, slug);
            // A concurrent identical upload committed while this one waited: replay before the version check (review r1 F3).
            const concurrent = await findAttachmentReplay(tx, locked.id, input.idempotency_key, requestHash);
            if (concurrent) return { replay: concurrent };
            if (locked.version !== input.expected_version) throw staleVersion();
            const lockedLimit = await attachmentLimitError(tx, locked.id);
            if (lockedLimit) throw lockedLimit;
            const created = await tx.stockDocumentAttachment.create({ data: {
                slug: `sda-${randomUUID()}`, document_id: locked.id, title, file_key: key, original_name: originalName,
                mime_type: detected.mime, size_bytes: file.size, uploaded_by: actor.email,
                idempotency_key: input.idempotency_key, request_hash: requestHash,
            } });
            // An attachment changes the owner version, not its quantity (contract §10).
            await tx.stockConditionDocument.update({ where: { id: locked.id }, data: { version: { increment: 1 } } });
            return { created };
        });
        if ("replay" in outcome) {
            // The first request owns the stored object; remove the object of this retry.
            await deleteObject(key).catch(() => logger.warn("orphan stock document attachment object", { key }));
            return { attachment: outcome.replay, replayed: true };
        }
        return { attachment: toAttachment(outcome.created), replayed: false };
    } catch (error) {
        await deleteObject(key).catch(() => logger.warn("orphan stock document attachment object", { key }));
        if (!(error instanceof AppError) && isPrismaUniqueError(error)) {
            const concurrent = await findAttachmentReplay(prisma, document.id, input.idempotency_key, requestHash);
            if (concurrent) return { attachment: concurrent, replayed: true };
        }
        throw error;
    }
};

export const getAttachmentDownload = async (slug: string, attachmentSlug: string): Promise<ResponseDocumentAttachmentDownloadDTO> => {
    const attachment = await prisma.stockDocumentAttachment.findFirst({
        where: { slug: attachmentSlug, deleted_at: null, document: { slug, entity_type: "FG" } },
        select: { file_key: true, original_name: true },
    });
    if (!attachment) throw new NotFoundError("Lampiran tidak ditemukan", "STOCK_DOCUMENT_NOT_FOUND");
    const ttl = env.S3_PRESIGNED_TTL_SEC;
    // RFC 5987 encoding keeps quotes, CR/LF and other control characters in original_name out of the header.
    const contentDisposition = `inline; filename*=UTF-8''${encodeURIComponent(attachment.original_name || "lampiran")}`;
    return { url: presignUrl(attachment.file_key, ttl, { contentDisposition }), expires_at: new Date(Date.now() + ttl * 1000) };
};

export const removeAttachment = async (
    slug: string,
    attachmentSlug: string,
    input: RemoveRejectAttachmentInput,
    actor: RejectActor,
): Promise<RejectAttachmentResult> => {
    const reason = input.reason.trim();
    const requestHash = stockRequestHash({ slug, attachment_slug: attachmentSlug, expected_version: input.expected_version, reason });
    try {
        return await prisma.$transaction(async (tx) => {
            const locked = await lockDocument(tx, slug);
            const attachment = await tx.stockDocumentAttachment.findFirst({ where: { slug: attachmentSlug, document_id: locked.id } });
            if (!attachment) throw new NotFoundError("Lampiran tidak ditemukan", "STOCK_DOCUMENT_NOT_FOUND");
            if (attachment.delete_idempotency_key === input.idempotency_key) {
                if (attachment.delete_request_hash !== requestHash) throw idempotencyConflict();
                return { attachment: toAttachment(attachment), replayed: true };
            }
            if (locked.version !== input.expected_version) throw staleVersion();
            if (attachment.deleted_at) throw new NotFoundError("Lampiran tidak ditemukan", "STOCK_DOCUMENT_NOT_FOUND");
            // Tombstone only: the metadata stays for audit; the object follows the retention policy.
            const updated = await tx.stockDocumentAttachment.update({
                where: { id: attachment.id },
                data: {
                    deleted_at: new Date(), deleted_by: actor.email, delete_reason: reason,
                    delete_idempotency_key: input.idempotency_key, delete_request_hash: requestHash,
                },
            });
            await tx.stockConditionDocument.update({ where: { id: locked.id }, data: { version: { increment: 1 } } });
            return { attachment: toAttachment(updated), replayed: false };
        });
    } catch (err) {
        // The delete key is unique per document; reusing it on another attachment is a conflict.
        if (!(err instanceof AppError) && isPrismaUniqueError(err)) throw idempotencyConflict();
        throw err;
    }
};
