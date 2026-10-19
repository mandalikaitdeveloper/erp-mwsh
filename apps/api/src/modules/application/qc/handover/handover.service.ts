import { Prisma, type QCHandoverStatus } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { BadRequestError } from "../../../../lib/errors.js";
import { lockStockWarehouse } from "../../../../lib/stock-ledger.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import {
    approvalActorInvalid,
    assertLotCategories,
    assertPermission,
    resolveActorName,
    dateOnly,
    destinationMismatch,
    findQcReplay,
    insufficientBalance,
    isConcurrentUniqueViolation,
    lockLots,
    lotReferenceSelect,
    nextQcNumbers,
    postingConflict,
    qcNotFound,
    qcRequestHash,
    qcScope,
    readablePurchaseCategories,
    resolveBusinessDate,
    staleVersion,
    stateInvalid,
    sumDecimal,
    supplierCategoryWhere,
    toLotReference,
    toQcAttachment,
    toQty,
    writeAuditEvents,
    type LockedLot,
    type QCActor,
    type QCClient,
    type QCIdempotency,
} from "../internal/qc.shared.js";
import type { QueryQCHandoverDTO, ResponseQCHandoverDTO } from "./handover.schema.js";

// Handover of GOOD lots from one QC warehouse to one RM warehouse (direct handover, no IN_TRANSIT).
// Draft, submit, and approval reserve GOOD on the lots; REJECTED and CANCELLED release it; RECEIVED consumes it.
// Lock order: lots, the handover row, the number lock, the warehouse share lock, then the ledger.

export type HandoverResult = { handover: ResponseQCHandoverDTO; replayed: boolean };
type HandoverItemInput = { lot_slug: string; expected_lot_version: number; qty: number };
export type CreateHandoverInput = {
    source_warehouse_slug: string;
    destination_warehouse_slug: string;
    occurred_on: string;
    notes?: string | undefined;
    idempotency_key: string;
    items: HandoverItemInput[];
};
export type ReviseHandoverInput = {
    expected_version: number;
    idempotency_key: string;
    source_warehouse_slug?: string | undefined;
    destination_warehouse_slug?: string | undefined;
    occurred_on?: string | undefined;
    notes?: string | undefined;
    items?: HandoverItemInput[] | undefined;
};
export type SubmitHandoverInput = { expected_version: number; idempotency_key: string };
export type CancelHandoverInput = { expected_version: number; idempotency_key: string; reason: string };
export type DecideHandoverInput = { expected_version: number; expected_revision: number; idempotency_key: string; reason?: string | undefined };

const TX_OPTIONS = { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 30_000 } as const;
// Statuses that keep the GOOD allocation of the document.
const ALLOCATING: readonly QCHandoverStatus[] = ["DRAFT", "PENDING_QC_APPROVAL", "PENDING_RM_APPROVAL", "APPROVED"];
const REVISABLE: readonly QCHandoverStatus[] = [...ALLOCATING, "REJECTED"];

// ─── Response projection ─────────────────────────────────────────────────────
const handoverInclude = {
    source_warehouse: { select: { slug: true, name: true } },
    destination_warehouse: { select: { slug: true, name: true } },
    items: { orderBy: [{ created_at: "asc" }, { id: "asc" }], include: { lot: { select: lotReferenceSelect } } },
    approvals: { orderBy: [{ created_at: "asc" }, { id: "asc" }] },
    audit_events: {
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        select: { slug: true, event_type: true, actor_email: true, created_at: true, lot: { select: { slug: true } } },
    },
    attachments: { orderBy: [{ created_at: "asc" }, { id: "asc" }] },
} satisfies Prisma.QCHandoverInclude;
type HandoverRow = Prisma.QCHandoverGetPayload<{ include: typeof handoverInclude }>;

const pendingStage = (status: QCHandoverStatus) => (status === "PENDING_QC_APPROVAL" ? "QC" : status === "PENDING_RM_APPROVAL" ? "RM" : null);

function mapHandover(row: HandoverRow, detail: boolean): ResponseQCHandoverDTO {
    return {
        slug: row.slug,
        handover_number: row.handover_number,
        status: row.status,
        version: row.version,
        revision: row.revision,
        source_warehouse: row.source_warehouse,
        destination_warehouse: row.destination_warehouse,
        occurred_on: dateOnly(row.occurred_on),
        notes: row.notes,
        created_by: row.created_by,
        created_at: row.created_at,
        updated_at: row.updated_at,
        cancel_reason: row.cancel_reason,
        cancelled_by: row.cancelled_by,
        cancelled_at: row.cancelled_at,
        surrendered_by: row.surrendered_by_id ? { id: row.surrendered_by_id, name: row.surrendered_by_name ?? "" } : null,
        received_by: row.received_by_id ? { id: row.received_by_id, email: row.received_by ?? "", name: row.received_by_name ?? "" } : null,
        received_at: row.received_at,
        receive_posting_group_id: row.receive_posting_group_id,
        // reversed_by keeps the actor email as the display name (no name snapshot column).
        reversed_by: row.reversed_by_id ? { id: row.reversed_by_id, email: row.reversed_by ?? "", name: row.reversed_by ?? "" } : null,
        reversed_at: row.reversed_at,
        reverse_reason: row.reverse_reason,
        reverse_posting_group_id: row.reverse_posting_group_id,
        pending_stage: pendingStage(row.status),
        summary: { item_count: row.items.length, total_qty: toQty(sumDecimal(row.items, (item) => item.qty)) },
        ...(detail && {
            items: row.items.map((item) => ({ slug: item.slug, lot: toLotReference(item.lot), qty: toQty(item.qty) })),
            approvals: row.approvals.map((approval) => ({
                slug: approval.slug,
                revision: approval.revision,
                stage: approval.stage,
                decision: approval.decision,
                reason: approval.reason,
                actor: { id: approval.actor_id, email: approval.actor_email, name: approval.actor_name },
                created_at: approval.created_at,
                // Approvals of an older revision stay visible as history but no longer count.
                effective: approval.revision === row.revision,
            })),
            timeline: row.audit_events.map((event) => ({
                slug: event.slug, event_type: event.event_type, lot_slug: event.lot?.slug ?? null,
                actor_email: event.actor_email, created_at: event.created_at,
            })),
            attachments: row.attachments.map((attachment) => toQcAttachment(attachment)),
        }),
    };
}

async function loadHandoverRow(client: QCClient, where: Prisma.QCHandoverWhereUniqueInput): Promise<HandoverRow> {
    const row = await client.qCHandover.findUnique({ where, include: handoverInclude });
    if (!row) throw qcNotFound("Dokumen penyerahan tidak ditemukan");
    return row;
}

const loadHandover = async (client: QCClient, id: string): Promise<ResponseQCHandoverDTO> => mapHandover(await loadHandoverRow(client, { id }), true);

// ─── Transaction helpers ─────────────────────────────────────────────────────
type Outcome = { id: string; replayed: boolean };

async function settleMutation(idempotency: QCIdempotency, run: () => Promise<Outcome>): Promise<HandoverResult> {
    try {
        const outcome = await run();
        return { handover: await loadHandover(prisma, outcome.id), replayed: outcome.replayed };
    } catch (err) {
        if (isConcurrentUniqueViolation(err)) {
            const replay = await findQcReplay(prisma, idempotency);
            if (replay?.handover_id) return { handover: await loadHandover(prisma, replay.handover_id), replayed: true };
            throw postingConflict();
        }
        throw err;
    }
}

async function replayBeforeTransaction(idempotency: QCIdempotency): Promise<HandoverResult | null> {
    const replay = await findQcReplay(prisma, idempotency);
    return replay?.handover_id ? { handover: await loadHandover(prisma, replay.handover_id), replayed: true } : null;
}

type LockedHandover = {
    id: string; status: QCHandoverStatus; version: number; revision: number; created_by_id: string;
    source_warehouse_id: string; destination_warehouse_id: string;
};

async function lockHandoverRow(tx: QCClient, id: string): Promise<LockedHandover> {
    const [row] = await tx.$queryRaw<LockedHandover[]>`
        SELECT id, status, version, revision, created_by_id, source_warehouse_id, destination_warehouse_id
        FROM qc_handovers WHERE id = ${id}::uuid FOR UPDATE
    `;
    if (!row) throw qcNotFound("Dokumen penyerahan tidak ditemukan");
    return row;
}

/** Locks the lots of the handover (and extra lots), then the handover row: the global lock order. */
async function lockHandoverWithLots(tx: QCClient, id: string, extraLotIds: readonly string[] = []): Promise<{ handover: LockedHandover; lots: Map<string, LockedLot> }> {
    const items = await tx.qCHandoverItem.findMany({ where: { handover_id: id }, select: { lot_id: true } });
    const lots = await lockLots(tx, [...items.map((item) => item.lot_id), ...extraLotIds]);
    const handover = await lockHandoverRow(tx, id);
    return { handover, lots: new Map(lots.map((lot) => [lot.id, lot])) };
}

async function findHandoverIdentity(slug: string): Promise<{ id: string }> {
    const identity = await prisma.qCHandover.findUnique({ where: { slug }, select: { id: true } });
    if (!identity) throw qcNotFound("Dokumen penyerahan tidak ditemukan");
    return identity;
}

async function assertHandoverCategories(tx: QCClient, lotIds: readonly string[], actor: QCActor): Promise<void> {
    const lots = await tx.qCLot.findMany({ where: { id: { in: [...lotIds] } }, select: lotReferenceSelect });
    assertLotCategories(actor, lots);
}

/** QC source (QC_INCOMING, RAW_MATERIAL) and RM destination (STANDARD, RAW_MATERIAL), both under the share lock. */
async function resolveHandoverWarehouses(tx: QCClient, sourceSlug: string, destinationSlug: string): Promise<{ sourceId: string; destinationId: string }> {
    const rows = await tx.warehouse.findMany({ where: { slug: { in: [sourceSlug, destinationSlug] } }, select: { id: true, slug: true } });
    const source = rows.find((row) => row.slug === sourceSlug);
    const destination = rows.find((row) => row.slug === destinationSlug);
    if (!source || !destination) throw qcNotFound("Gudang penyerahan tidak ditemukan");
    for (const id of [source.id, destination.id].sort()) await lockStockWarehouse(tx, id);
    const locked = await tx.warehouse.findMany({
        where: { id: { in: [source.id, destination.id] } },
        select: { id: true, type: true, stock_role: true, deleted_at: true },
    });
    const sourceRow = locked.find((row) => row.id === source.id);
    const destinationRow = locked.find((row) => row.id === destination.id);
    if (!sourceRow || sourceRow.deleted_at !== null || sourceRow.stock_role !== "QC_INCOMING" || !sourceRow.type.includes("RAW_MATERIAL")) {
        throw new BadRequestError("Gudang asal wajib gudang QC_INCOMING bertipe RAW_MATERIAL", "WAREHOUSE_STOCK_ROLE_INVALID");
    }
    if (!destinationRow || destinationRow.deleted_at !== null || destinationRow.stock_role !== "STANDARD" || !destinationRow.type.includes("RAW_MATERIAL")) {
        throw destinationMismatch("Gudang tujuan wajib gudang RM STANDARD bertipe RAW_MATERIAL");
    }
    return { sourceId: source.id, destinationId: destination.id };
}

type PlannedItem = { lot: LockedLot; qty: Prisma.Decimal };

/**
 * Validates the planned items against one QC source and one RM destination. Only free GOOD can be
 * allocated: GOOD − allocations of other documents (the caller adds back the own allocation first).
 */
function planItems(
    items: readonly HandoverItemInput[],
    lotsBySlug: Map<string, LockedLot>,
    warehouses: { sourceId: string; destinationId: string },
    ownAllocation: Map<string, Prisma.Decimal>,
    checkVersion: (lot: LockedLot, item: HandoverItemInput) => boolean,
): PlannedItem[] {
    return items.map((item) => {
        const lot = lotsBySlug.get(item.lot_slug);
        if (!lot) throw qcNotFound("Lot tidak ditemukan");
        if (lot.receive_corrections.length > 0) throw stateInvalid(`Lot ${lot.lot_code} sudah dikoreksi penerimaannya`);
        if (lot.qc_warehouse_id !== warehouses.sourceId) throw stateInvalid(`Lot ${lot.lot_code} tidak berada di gudang QC asal`);
        if (lot.destination_warehouse_id !== warehouses.destinationId) throw destinationMismatch(`Tujuan lot ${lot.lot_code} tidak sesuai gudang tujuan PO`);
        if (checkVersion(lot, item) && lot.version !== item.expected_lot_version) throw staleVersion();
        const qty = new Prisma.Decimal(item.qty);
        const free = lot.good_qty.minus(lot.allocated_good_qty).plus(ownAllocation.get(lot.id) ?? 0);
        if (qty.gt(free)) throw insufficientBalance(`GOOD bebas lot ${lot.lot_code} tidak mencukupi`);
        return { lot, qty };
    });
}

/** Applies signed allocation changes per lot in one statement and increments each lot version. */
async function applyAllocationChanges(tx: QCClient, changes: Map<string, Prisma.Decimal>): Promise<void> {
    const rows = [...changes.entries()].map(([lotId, delta]) => Prisma.sql`(${lotId}::uuid, ${delta.toFixed(2)}::numeric)`);
    if (rows.length === 0) return;
    await tx.$executeRaw`
        UPDATE qc_lots AS lot
        SET allocated_good_qty = lot.allocated_good_qty + change.delta, version = lot.version + 1, updated_at = NOW()
        FROM (VALUES ${Prisma.join(rows)}) AS change(id, delta)
        WHERE lot.id = change.id
    `;
}

const itemsHash = (items: readonly HandoverItemInput[] | undefined) =>
    items?.map((item) => ({ lot_slug: item.lot_slug, expected_lot_version: item.expected_lot_version, qty: new Prisma.Decimal(item.qty).toFixed(2) }))
        .sort((left, right) => left.lot_slug.localeCompare(right.lot_slug));

async function lotIdsBySlug(slugs: readonly string[]): Promise<Map<string, string>> {
    const rows = await prisma.qCLot.findMany({ where: { slug: { in: [...slugs] } }, select: { id: true, slug: true } });
    if (rows.length !== new Set(slugs).size) throw qcNotFound("Lot tidak ditemukan");
    return new Map(rows.map((row) => [row.slug, row.id]));
}

// ─── Read ────────────────────────────────────────────────────────────────────
export const list = async (query: QueryQCHandoverDTO, actor: QCActor): Promise<PaginatedResponse<ResponseQCHandoverDTO, QueryQCHandoverDTO>> => {
    const { skip, take } = GetPagination(query.page, query.take);
    const categories = readablePurchaseCategories(actor);
    if (categories.length === 0) return { items: [], total: 0, page: query.page, take, query };
    const and: Prisma.QCHandoverWhereInput[] = [{ items: { every: { lot: { incoming: { po: { supplier: supplierCategoryWhere(categories) } } } } } }];
    if (query.status) and.push({ status: query.status });
    if (query.pending_stage) and.push({ status: query.pending_stage === "QC" ? "PENDING_QC_APPROVAL" : "PENDING_RM_APPROVAL" });
    if (query.source_warehouse_slug) and.push({ source_warehouse: { slug: query.source_warehouse_slug } });
    if (query.destination_warehouse_slug) and.push({ destination_warehouse: { slug: query.destination_warehouse_slug } });
    if (query.date_from || query.date_to) {
        and.push({ occurred_on: {
            ...(query.date_from && { gte: new Date(`${query.date_from}T00:00:00.000Z`) }),
            ...(query.date_to && { lte: new Date(`${query.date_to}T00:00:00.000Z`) }),
        } });
    }
    if (query.search) and.push({ handover_number: { startsWith: query.search.toUpperCase() } });
    const where: Prisma.QCHandoverWhereInput = { AND: and };
    const [rows, total] = await Promise.all([
        prisma.qCHandover.findMany({ where, include: handoverInclude, skip, take, orderBy: [{ [query.sortBy]: query.sortOrder }, { id: "asc" }] }),
        prisma.qCHandover.count({ where }),
    ]);
    return { items: rows.map((row) => mapHandover(row, false)), total, page: query.page, take, query };
};

export const detail = async (slug: string, actor: QCActor): Promise<ResponseQCHandoverDTO> => {
    const row = await loadHandoverRow(prisma, { slug });
    assertLotCategories(actor, row.items.map((item) => item.lot));
    return mapHandover(row, true);
};

// ─── Draft, revise, submit, cancel (Q09) ─────────────────────────────────────
export const create = async (data: CreateHandoverInput, actor: QCActor): Promise<HandoverResult> => {
    const idempotency: QCIdempotency = {
        scope: qcScope("QC_HANDOVER_CREATE", actor.id),
        key: data.idempotency_key,
        hash: qcRequestHash({
            source_warehouse_slug: data.source_warehouse_slug, destination_warehouse_slug: data.destination_warehouse_slug,
            occurred_on: data.occurred_on, notes: data.notes?.trim() || null, items: itemsHash(data.items),
        }),
    };
    const replay = await replayBeforeTransaction(idempotency);
    if (replay) return replay;
    const documentDate = resolveBusinessDate(data.occurred_on);
    const ids = await lotIdsBySlug(data.items.map((item) => item.lot_slug));

    return settleMutation(idempotency, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        const lots = await lockLots(tx, [...ids.values()]);
        await assertHandoverCategories(tx, [...ids.values()], actor);
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.handover_id) return { id: concurrent.handover_id, replayed: true };
        const [handoverNumber] = await nextQcNumbers(tx, "QCH");
        const warehouses = await resolveHandoverWarehouses(tx, data.source_warehouse_slug, data.destination_warehouse_slug);
        const planned = planItems(data.items, new Map(lots.map((lot) => [lot.slug, lot])), warehouses, new Map(), () => true);

        const handover = await tx.qCHandover.create({
            data: {
                slug: `qch-${crypto.randomUUID()}`,
                handover_number: handoverNumber!,
                source_warehouse_id: warehouses.sourceId,
                destination_warehouse_id: warehouses.destinationId,
                occurred_on: documentDate.date,
                notes: data.notes?.trim() || null,
                created_by: actor.email,
                created_by_id: actor.id,
            },
            select: { id: true },
        });
        await tx.qCHandoverItem.createMany({
            data: planned.map(({ lot, qty }) => ({
                slug: `qchi-${crypto.randomUUID()}`, handover_id: handover.id, lot_id: lot.id,
                source_warehouse_id: warehouses.sourceId, destination_warehouse_id: warehouses.destinationId, qty,
            })),
        });
        await applyAllocationChanges(tx, new Map(planned.map(({ lot, qty }) => [lot.id, qty])));
        await writeAuditEvents(tx, [{
            event_type: "HANDOVER_CREATED", owner: { handover_id: handover.id }, actor, idempotency,
            payload: { items: itemsHash(data.items) ?? [] },
        }]);
        return { id: handover.id, replayed: false };
    }, TX_OPTIONS));
};

/**
 * Revises a document before receive. A change of quantity, lot, or warehouse (or any revision of a
 * REJECTED document) returns it to DRAFT, increments the revision, and re-allocates GOOD atomically;
 * older approvals stay as history but no longer count. A notes or date change keeps the revision.
 */
export const revise = async (slug: string, data: ReviseHandoverInput, actor: QCActor): Promise<HandoverResult> => {
    const idempotency: QCIdempotency = {
        scope: qcScope("QC_HANDOVER_REVISE", actor.id),
        key: data.idempotency_key,
        hash: qcRequestHash({
            slug, expected_version: data.expected_version, source_warehouse_slug: data.source_warehouse_slug,
            destination_warehouse_slug: data.destination_warehouse_slug, occurred_on: data.occurred_on,
            notes: data.notes?.trim(), items: itemsHash(data.items),
        }),
    };
    const replay = await replayBeforeTransaction(idempotency);
    if (replay) return replay;
    const documentDate = data.occurred_on !== undefined ? resolveBusinessDate(data.occurred_on) : null;
    const identity = await findHandoverIdentity(slug);
    const newIds = data.items ? await lotIdsBySlug(data.items.map((item) => item.lot_slug)) : new Map<string, string>();

    return settleMutation(idempotency, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        const { handover, lots } = await lockHandoverWithLots(tx, identity.id, [...newIds.values()]);
        await assertHandoverCategories(tx, [...lots.keys()], actor);
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.handover_id) return { id: concurrent.handover_id, replayed: true };
        if (!REVISABLE.includes(handover.status)) throw stateInvalid("Dokumen penyerahan tidak dapat direvisi pada status ini");
        if (handover.version !== data.expected_version) throw staleVersion();

        const current = await tx.qCHandoverItem.findMany({ where: { handover_id: handover.id }, include: { lot: { select: { slug: true } } } });
        const material = data.items !== undefined || data.source_warehouse_slug !== undefined
            || data.destination_warehouse_slug !== undefined || handover.status === "REJECTED";
        if (material) {
            const holding = ALLOCATING.includes(handover.status);
            const ownAllocation = new Map<string, Prisma.Decimal>();
            if (holding) for (const item of current) ownAllocation.set(item.lot_id, (ownAllocation.get(item.lot_id) ?? new Prisma.Decimal(0)).plus(item.qty));
            const currentSlugs = await tx.warehouse.findMany({ where: { id: { in: [handover.source_warehouse_id, handover.destination_warehouse_id] } }, select: { id: true, slug: true } });
            const slugOf = (id: string) => currentSlugs.find((row) => row.id === id)!.slug;
            const warehouses = await resolveHandoverWarehouses(
                tx,
                data.source_warehouse_slug ?? slugOf(handover.source_warehouse_id),
                data.destination_warehouse_slug ?? slugOf(handover.destination_warehouse_id),
            );
            const items: HandoverItemInput[] = data.items
                ?? current.map((item) => ({ lot_slug: item.lot.slug, expected_lot_version: 0, qty: item.qty.toNumber() }));
            const planned = planItems(items, new Map([...lots.values()].map((lot) => [lot.slug, lot])), warehouses, ownAllocation, () => data.items !== undefined);

            // Net allocation change per lot: release the own allocation, then reserve the new plan.
            const changes = new Map<string, Prisma.Decimal>();
            for (const [lotId, qty] of ownAllocation) changes.set(lotId, qty.negated());
            for (const { lot, qty } of planned) changes.set(lot.id, (changes.get(lot.id) ?? new Prisma.Decimal(0)).plus(qty));
            await tx.qCHandoverItem.deleteMany({ where: { handover_id: handover.id } });
            await tx.qCHandover.update({
                where: { id: handover.id },
                data: {
                    status: "DRAFT",
                    revision: { increment: 1 },
                    version: { increment: 1 },
                    source_warehouse_id: warehouses.sourceId,
                    destination_warehouse_id: warehouses.destinationId,
                    ...(documentDate && { occurred_on: documentDate.date }),
                    ...(data.notes !== undefined && { notes: data.notes.trim() || null }),
                },
            });
            await tx.qCHandoverItem.createMany({
                data: planned.map(({ lot, qty }) => ({
                    slug: `qchi-${crypto.randomUUID()}`, handover_id: handover.id, lot_id: lot.id,
                    source_warehouse_id: warehouses.sourceId, destination_warehouse_id: warehouses.destinationId, qty,
                })),
            });
            await applyAllocationChanges(tx, changes);
        } else {
            await tx.qCHandover.update({
                where: { id: handover.id },
                data: {
                    version: { increment: 1 },
                    ...(documentDate && { occurred_on: documentDate.date }),
                    ...(data.notes !== undefined && { notes: data.notes.trim() || null }),
                },
            });
        }
        await writeAuditEvents(tx, [{
            event_type: "HANDOVER_REVISED", owner: { handover_id: handover.id }, actor, idempotency,
            payload: { material, expected_version: data.expected_version, items: itemsHash(data.items) ?? null },
        }]);
        return { id: handover.id, replayed: false };
    }, TX_OPTIONS));
};

export const submit = async (slug: string, data: SubmitHandoverInput, actor: QCActor): Promise<HandoverResult> => {
    const idempotency: QCIdempotency = {
        scope: qcScope("QC_HANDOVER_SUBMIT", actor.id),
        key: data.idempotency_key,
        hash: qcRequestHash({ slug, expected_version: data.expected_version }),
    };
    const replay = await replayBeforeTransaction(idempotency);
    if (replay) return replay;
    const identity = await findHandoverIdentity(slug);

    return settleMutation(idempotency, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        const { handover, lots } = await lockHandoverWithLots(tx, identity.id);
        await assertHandoverCategories(tx, [...lots.keys()], actor);
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.handover_id) return { id: concurrent.handover_id, replayed: true };
        if (handover.status !== "DRAFT") throw stateInvalid("Hanya draft yang dapat diajukan");
        if (handover.version !== data.expected_version) throw staleVersion();
        await tx.qCHandover.update({ where: { id: handover.id }, data: { status: "PENDING_QC_APPROVAL", version: { increment: 1 } } });
        await writeAuditEvents(tx, [{ event_type: "HANDOVER_SUBMITTED", owner: { handover_id: handover.id }, actor, idempotency, payload: { revision: handover.revision } }]);
        return { id: handover.id, replayed: false };
    }, TX_OPTIONS));
};

export const cancel = async (slug: string, data: CancelHandoverInput, actor: QCActor): Promise<HandoverResult> => {
    const reason = data.reason.trim();
    const idempotency: QCIdempotency = {
        scope: qcScope("QC_HANDOVER_CANCEL", actor.id),
        key: data.idempotency_key,
        hash: qcRequestHash({ slug, expected_version: data.expected_version, reason }),
    };
    const replay = await replayBeforeTransaction(idempotency);
    if (replay) return replay;
    const identity = await findHandoverIdentity(slug);

    return settleMutation(idempotency, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        const { handover, lots } = await lockHandoverWithLots(tx, identity.id);
        await assertHandoverCategories(tx, [...lots.keys()], actor);
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.handover_id) return { id: concurrent.handover_id, replayed: true };
        if (!REVISABLE.includes(handover.status)) throw stateInvalid("Dokumen penyerahan tidak dapat dibatalkan pada status ini");
        if (handover.version !== data.expected_version) throw staleVersion();
        if (ALLOCATING.includes(handover.status)) await releaseAllocation(tx, handover.id);
        await tx.qCHandover.update({
            where: { id: handover.id },
            data: { status: "CANCELLED", cancel_reason: reason, cancelled_by: actor.email, cancelled_at: new Date(), version: { increment: 1 } },
        });
        await writeAuditEvents(tx, [{ event_type: "HANDOVER_CANCELLED", owner: { handover_id: handover.id }, actor, idempotency, payload: { reason } }]);
        return { id: handover.id, replayed: false };
    }, TX_OPTIONS));
};

/** Releases the GOOD allocation of all items of a handover (REJECTED or CANCELLED). */
async function releaseAllocation(tx: QCClient, handoverId: string): Promise<void> {
    const items = await tx.qCHandoverItem.findMany({ where: { handover_id: handoverId }, select: { lot_id: true, qty: true } });
    const changes = new Map<string, Prisma.Decimal>();
    for (const item of items) changes.set(item.lot_id, (changes.get(item.lot_id) ?? new Prisma.Decimal(0)).minus(item.qty));
    await applyAllocationChanges(tx, changes);
}

// ─── Sequential approval (Q10) ───────────────────────────────────────────────
type ApprovalAction = "APPROVE_QC" | "APPROVE_RM" | "REJECT";

/**
 * Records one immutable approval decision for the current revision with an actor snapshot and server time.
 * Order: QC before RM. The maker never decides its own document and the two stages need different actors;
 * is_system skips permission keys only, never these guards. A rejection releases the allocation.
 */
async function decide(action: ApprovalAction, slug: string, data: DecideHandoverInput, actor: QCActor): Promise<HandoverResult> {
    const reason = data.reason?.trim() || null;
    if (action === "REJECT" && !reason) throw stateInvalid("Alasan penolakan wajib diisi");
    const idempotency: QCIdempotency = {
        scope: qcScope(`QC_HANDOVER_${action}`, actor.id),
        key: data.idempotency_key,
        hash: qcRequestHash({ slug, expected_version: data.expected_version, expected_revision: data.expected_revision, reason }),
    };
    const replay = await replayBeforeTransaction(idempotency);
    if (replay) return replay;
    const identity = await findHandoverIdentity(slug);

    return settleMutation(idempotency, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        const { handover, lots } = await lockHandoverWithLots(tx, identity.id);
        await assertHandoverCategories(tx, [...lots.keys()], actor);
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.handover_id) return { id: concurrent.handover_id, replayed: true };

        const stage = handover.status === "PENDING_QC_APPROVAL" ? "QC" : handover.status === "PENDING_RM_APPROVAL" ? "RM" : null;
        if (action === "APPROVE_QC" && stage !== "QC") throw stateInvalid("Dokumen tidak menunggu approval Kepala QC");
        if (action === "APPROVE_RM" && stage !== "RM") throw stateInvalid("Approval Kepala Gudang RM menunggu approval Kepala QC");
        if (action === "REJECT" && stage === null) throw stateInvalid("Dokumen tidak berada pada tahap approval");
        if (handover.version !== data.expected_version || handover.revision !== data.expected_revision) throw staleVersion();
        // The reject uses the permission of the active stage (contract §9).
        if (action === "REJECT") assertPermission(actor, stage === "QC" ? PERMISSIONS.qc.handoverApproveQc : PERMISSIONS.qc.handoverApproveRm);
        if (actor.id === handover.created_by_id) throw approvalActorInvalid("Pembuat dokumen tidak dapat memutuskan dokumennya sendiri");
        if (stage === "RM") {
            const qcApproval = await tx.qCApproval.findUnique({
                where: { handover_id_revision_stage: { handover_id: handover.id, revision: handover.revision, stage: "QC" } },
                select: { actor_id: true },
            });
            if (action === "APPROVE_RM" && qcApproval?.actor_id === actor.id) throw approvalActorInvalid("Actor tahap QC dan RM harus berbeda");
        }

        await tx.qCApproval.create({
            data: {
                slug: `qcap-${crypto.randomUUID()}`,
                handover_id: handover.id,
                revision: handover.revision,
                stage: stage!,
                decision: action === "REJECT" ? "REJECTED" : "APPROVED",
                reason,
                actor_id: actor.id,
                actor_email: actor.email,
                actor_name: await resolveActorName(tx, actor.id, actor.email),
            },
        });
        const next: QCHandoverStatus = action === "REJECT" ? "REJECTED" : stage === "QC" ? "PENDING_RM_APPROVAL" : "APPROVED";
        // Approval moves no stock; a rejection releases the GOOD allocation.
        if (action === "REJECT") await releaseAllocation(tx, handover.id);
        await tx.qCHandover.update({ where: { id: handover.id }, data: { status: next, version: { increment: 1 } } });
        await writeAuditEvents(tx, [{
            event_type: action === "REJECT" ? "HANDOVER_REJECTED" : stage === "QC" ? "HANDOVER_QC_APPROVED" : "HANDOVER_RM_APPROVED",
            owner: { handover_id: handover.id }, actor, idempotency,
            payload: { revision: handover.revision, stage: stage!, reason },
        }]);
        return { id: handover.id, replayed: false };
    }, TX_OPTIONS));
}

export const approveQc = (slug: string, data: DecideHandoverInput, actor: QCActor): Promise<HandoverResult> => decide("APPROVE_QC", slug, data, actor);
export const approveRm = (slug: string, data: DecideHandoverInput, actor: QCActor): Promise<HandoverResult> => decide("APPROVE_RM", slug, data, actor);
export const reject = (slug: string, data: DecideHandoverInput, actor: QCActor): Promise<HandoverResult> => decide("REJECT", slug, data, actor);
