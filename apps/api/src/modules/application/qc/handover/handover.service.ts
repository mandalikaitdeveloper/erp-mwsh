import { Prisma, type QCDestinationKind, type QCHandoverStatus } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { BadRequestError, ValidationError } from "../../../../lib/errors.js";
import { assertFgDestinationLots } from "./internal/fg-pair.shared.js";
import { resolvePairedFgs } from "../internal/fg-pair.shared.js";
import { warehouseDestinationKind } from "../../../../lib/warehouse-destination.js";
import { lockStockWarehouse, postStockEntries } from "../../../../lib/stock-ledger.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import {
    assertFgWholeQuantities,
    approvalActorInvalid,
    assertLotCategories,
    quantityMismatch,
    serverBusinessDate,
    assertPermission,
    assertWarehouseNotArchived,
    resolveActorName,
    dateOnly,
    findQcReplay,
    insufficientBalance,
    isConcurrentUniqueViolation,
    lockLots,
    lotReferenceSelect,
    receivedSjOf,
    nextQcNumbers,
    postingConflict,
    qcNotFound,
    qcRequestHash,
    qcScope,
    readablePurchaseCategories,
    readsEveryPurchaseCategory,
    resolveBusinessDate,
    staleVersion,
    stateInvalid,
    storeQcResult,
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
    type QCReplay,
} from "../internal/qc.shared.js";
import {
    QC_HANDOVER_SIGNATURE_POSITIONS,
    ResponseQCHandoverSchema,
    type QueryQCHandoverDTO,
    type ResponseQCHandoverDTO,
    type ResponseQCHandoverPrintDataDTO,
} from "./handover.schema.js";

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
export type ReceiveHandoverInput = {
    expected_version: number;
    expected_revision: number;
    idempotency_key: string;
    surrendered_by_user_slug: string;
    // Optional physical verification: when present it must match the document exactly (spec A5).
    items?: HandoverItemInput[] | undefined;
};
export type ReverseHandoverInput = { expected_version: number; idempotency_key: string; reason: string; physical_return_confirmed: true };
export type DecideHandoverInput = { expected_version: number; expected_revision: number; idempotency_key: string; reason?: string | undefined };

const TX_OPTIONS = { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 30_000 } as const;
// Statuses that keep the GOOD allocation of the document.
const ALLOCATING: readonly QCHandoverStatus[] = ["DRAFT", "PENDING_QC_APPROVAL", "PENDING_RM_APPROVAL", "APPROVED"];
const REVISABLE: readonly QCHandoverStatus[] = [...ALLOCATING, "REJECTED"];

// ─── Response projection ─────────────────────────────────────────────────────
const handoverInclude = {
    source_warehouse: { select: { slug: true, name: true } },
    destination_warehouse: { select: { slug: true, name: true } },
    items: { orderBy: [{ created_at: "asc" }, { id: "asc" }], include: { lot: { select: lotReferenceSelect }, fg: { select: { code: true, name: true } } } },
    approvals: { orderBy: [{ created_at: "asc" }, { id: "asc" }] },
    audit_events: {
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        select: { slug: true, event_type: true, actor_email: true, created_at: true, lot: { select: { slug: true } } },
    },
    attachments: { orderBy: [{ created_at: "asc" }, { id: "asc" }] },
} satisfies Prisma.QCHandoverInclude;
type HandoverRow = Prisma.QCHandoverGetPayload<{ include: typeof handoverInclude }>;

// The list row reads only the columns it shows plus the item quantities of its summary: no lot chain, approvals, audit events, or attachments.
const handoverListSelect = {
    slug: true, handover_number: true, status: true, version: true, revision: true, destination_kind: true, occurred_on: true, notes: true,
    created_by: true, created_at: true, updated_at: true, cancel_reason: true, cancelled_by: true, cancelled_at: true,
    surrendered_by_id: true, surrendered_by_name: true, received_by_id: true, received_by: true, received_by_name: true, received_at: true,
    receive_posting_group_id: true, reversed_by_id: true, reversed_by: true, reversed_at: true, reverse_reason: true, reverse_posting_group_id: true,
    source_warehouse: { select: { slug: true, name: true } },
    destination_warehouse: { select: { slug: true, name: true } },
    items: { select: { qty: true } },
} satisfies Prisma.QCHandoverSelect;
type HandoverListRow = Prisma.QCHandoverGetPayload<{ select: typeof handoverListSelect }>;

const pendingStage = (status: QCHandoverStatus) => (status === "PENDING_QC_APPROVAL" ? "QC" : status === "PENDING_RM_APPROVAL" ? "RM" : null);

function mapHandoverListRow(row: HandoverListRow): ResponseQCHandoverDTO {
    return {
        slug: row.slug,
        handover_number: row.handover_number,
        status: row.status,
        version: row.version,
        revision: row.revision,
        source_warehouse: row.source_warehouse,
        destination_warehouse: row.destination_warehouse,
        destination_kind: row.destination_kind,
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
    };
}

function mapHandover(row: HandoverRow): ResponseQCHandoverDTO {
    return {
        ...mapHandoverListRow(row),
        // README BR5: after receive, the FG the item posted; before receive, the FG the lot becomes.
        items: row.items.map((item) => {
            const lot = toLotReference(item.lot);
            return { slug: item.slug, lot, qty: toQty(item.qty), fg: item.fg ?? lot.fg ?? null };
        }),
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
    };
}

async function loadHandoverRow(client: QCClient, where: Prisma.QCHandoverWhereUniqueInput): Promise<HandoverRow> {
    const row = await client.qCHandover.findUnique({ where, include: handoverInclude });
    if (!row) throw qcNotFound("Dokumen penyerahan tidak ditemukan");
    return row;
}

const loadHandover = async (client: QCClient, id: string): Promise<ResponseQCHandoverDTO> => mapHandover(await loadHandoverRow(client, { id }));

// ─── Transaction helpers ─────────────────────────────────────────────────────
/** The first result of the mutation, or null when a concurrent identical request committed first. */
type Outcome = ResponseQCHandoverDTO | null;

/** Loads the result in the mutation transaction and stores it with the idempotency key (contract §4). */
async function storeResult(tx: QCClient, idempotency: QCIdempotency, id: string): Promise<Outcome> {
    const result = await loadHandover(tx, id);
    await storeQcResult(tx, idempotency, result);
    return result;
}

const lotCategorySelect = { incoming: { select: { po: { select: { supplier: { select: { is_fragrance: true, source: true } } } } } } } as const;

/**
 * The stored first result returns only while the actor still holds the Purchase category read key of the
 * current lots and of the lots in that result. A revision can replace the lots of the document (QC-24).
 */
async function loadReplay(replay: QCReplay & { handover_id: string }, actor: QCActor): Promise<HandoverResult> {
    const handover = ResponseQCHandoverSchema.parse(replay.result);
    const [row, storedLots] = await Promise.all([
        prisma.qCHandover.findUnique({ where: { id: replay.handover_id }, select: { items: { select: { lot: { select: lotCategorySelect } } } } }),
        prisma.qCLot.findMany({ where: { slug: { in: (handover.items ?? []).map((item) => item.lot.slug) } }, select: lotCategorySelect }),
    ]);
    if (!row) throw qcNotFound("Dokumen penyerahan tidak ditemukan");
    assertLotCategories(actor, [...row.items.map((item) => item.lot), ...storedLots]);
    return { handover, replayed: true };
}

/** Settles one mutation; a concurrent identical request that committed first becomes a replay of its stored result. */
async function settleMutation(idempotency: QCIdempotency, actor: QCActor, run: () => Promise<Outcome>): Promise<HandoverResult> {
    let handover: Outcome;
    try {
        handover = await run();
    } catch (err) {
        if (!isConcurrentUniqueViolation(err)) throw err;
        handover = null;
    }
    if (handover) return { handover, replayed: false };
    const replay = await storedReplay(idempotency, actor);
    if (!replay) throw postingConflict();
    return replay;
}

async function storedReplay(idempotency: QCIdempotency, actor: QCActor): Promise<HandoverResult | null> {
    const replay = await findQcReplay(prisma, idempotency);
    return replay?.handover_id ? loadReplay({ ...replay, handover_id: replay.handover_id }, actor) : null;
}

type LockedHandover = {
    id: string; status: QCHandoverStatus; version: number; revision: number; created_by_id: string;
    source_warehouse_id: string; destination_warehouse_id: string; destination_kind: QCDestinationKind;
};

async function lockHandoverRow(tx: QCClient, id: string): Promise<LockedHandover> {
    const [row] = await tx.$queryRaw<LockedHandover[]>`
        SELECT id, status, version, revision, created_by_id, source_warehouse_id, destination_warehouse_id, destination_kind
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

/** Part B: a DIRECT lot is already GOOD at its destination, so it has no Penyerahan RM (data.md → Postings per rule). */
function assertNotDirectSource(lots: readonly LockedLot[]): void {
    if (!lots.some((lot) => lot.incoming.coverage_rule === "DIRECT")) return;
    const message = "Lot ini sudah masuk gudang tujuan saat diterima; tidak perlu Penyerahan RM.";
    throw new ValidationError(message, [{ path: ["items"], message }], 422, "HANDOVER_SOURCE_DIRECT");
}

type HandoverWarehouses = { sourceId: string; destinationId: string; destinationKind: QCDestinationKind };

/**
 * QC source (QC_INCOMING, RAW_MATERIAL) and the destination QC picked (STANDARD, RM or FG), both under the
 * share lock. The kind comes from the destination warehouse (BR7); the lots no longer pin it.
 */
async function resolveHandoverWarehouses(tx: QCClient, sourceSlug: string, destinationSlug: string): Promise<HandoverWarehouses> {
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
    // BR7: an RM warehouse, or an FG-only warehouse (BR8 checks the lots in assertDestinationAcceptsLots).
    const destinationKind = destinationRow ? warehouseDestinationKind(destinationRow) : null;
    if (destinationKind === null) {
        throw new ValidationError(
            "Gudang tujuan wajib gudang STANDARD bertipe RAW_MATERIAL atau FG",
            [{ path: ["destination_warehouse_slug"], message: "Gudang tujuan tidak diizinkan" }],
            422,
            "HANDOVER_DESTINATION_INVALID",
        );
    }
    return { sourceId: source.id, destinationId: destination.id, destinationKind };
}

type PlannedItem = { lot: LockedLot; qty: Prisma.Decimal };

/** BR8: an FG destination accepts only lots of a Kertas Tester RM with an active paired FG. */
async function assertDestinationAcceptsLots(
    tx: QCClient,
    kind: QCDestinationKind,
    lotsBySlug: ReadonlyMap<string, LockedLot>,
    items: readonly HandoverItemInput[],
): Promise<void> {
    if (kind !== "FG") return;
    await assertFgDestinationLots(tx, items.flatMap((item) => {
        const lot = lotsBySlug.get(item.lot_slug);
        return lot ? [lot.rm_id] : [];
    }));
}

/**
 * Validates the planned items against one QC source and one RM destination. Only free GOOD can be
 * allocated: GOOD − allocations of other documents (the caller adds back the own allocation first).
 */
function planItems(
    items: readonly HandoverItemInput[],
    lotsBySlug: Map<string, LockedLot>,
    warehouses: HandoverWarehouses,
    ownAllocation: Map<string, Prisma.Decimal>,
    checkVersion: (lot: LockedLot, item: HandoverItemInput) => boolean,
): PlannedItem[] {
    return items.map((item) => {
        const lot = lotsBySlug.get(item.lot_slug);
        if (!lot) throw qcNotFound("Lot tidak ditemukan");
        if (lot.receive_corrections.length > 0) throw stateInvalid(`Lot ${lot.lot_code} sudah dikoreksi penerimaannya`);
        if (lot.qc_warehouse_id !== warehouses.sourceId) throw stateInvalid(`Lot ${lot.lot_code} tidak berada di gudang QC asal`);
        if (checkVersion(lot, item) && lot.version !== item.expected_lot_version) throw staleVersion();
        const qty = new Prisma.Decimal(item.qty);
        assertFgWholeQuantities(warehouses.destinationKind, [qty]);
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
        SET allocated_good_qty = lot.allocated_good_qty + change.delta, version = lot.version + 1, updated_at = NOW() AT TIME ZONE 'UTC'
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
    const and: Prisma.QCHandoverWhereInput[] = [];
    // ADR 0026 §3 (Q1): with every category readable the filter is a tautology, so skip it.
    if (!readsEveryPurchaseCategory(categories)) {
        and.push({ items: { every: { lot: { incoming: { po: { supplier: supplierCategoryWhere(categories) } } } } } });
    }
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
        prisma.qCHandover.findMany({ where, select: handoverListSelect, skip, take, orderBy: [{ [query.sortBy]: query.sortOrder }, { id: "asc" }] }),
        prisma.qCHandover.count({ where }),
    ]);
    return { items: rows.map(mapHandoverListRow), total, page: query.page, take, query };
};

export const detail = async (slug: string, actor: QCActor): Promise<ResponseQCHandoverDTO> => {
    const row = await loadHandoverRow(prisma, { slug });
    assertLotCategories(actor, row.items.map((item) => item.lot));
    return mapHandover(row);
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
    const replay = await storedReplay(idempotency, actor);
    if (replay) return replay;
    const documentDate = resolveBusinessDate(data.occurred_on);
    const ids = await lotIdsBySlug(data.items.map((item) => item.lot_slug));

    return settleMutation(idempotency, actor, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        const lots = await lockLots(tx, [...ids.values()]);
        assertNotDirectSource(lots);
        await assertHandoverCategories(tx, [...ids.values()], actor);
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.handover_id) return null;
        const [handoverNumber] = await nextQcNumbers(tx, "QCH");
        const warehouses = await resolveHandoverWarehouses(tx, data.source_warehouse_slug, data.destination_warehouse_slug);
        const lotsBySlug = new Map(lots.map((lot) => [lot.slug, lot]));
        await assertDestinationAcceptsLots(tx, warehouses.destinationKind, lotsBySlug, data.items);
        const planned = planItems(data.items, lotsBySlug, warehouses, new Map(), () => true);

        const handover = await tx.qCHandover.create({
            data: {
                slug: `qch-${crypto.randomUUID()}`,
                handover_number: handoverNumber!,
                source_warehouse_id: warehouses.sourceId,
                destination_warehouse_id: warehouses.destinationId,
                // README BR4: the kind of the destination warehouse, stored once; receive and reverse use it.
                destination_kind: warehouses.destinationKind,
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
        return storeResult(tx, idempotency, handover.id);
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
    const replay = await storedReplay(idempotency, actor);
    if (replay) return replay;
    const documentDate = data.occurred_on !== undefined ? resolveBusinessDate(data.occurred_on) : null;
    const identity = await findHandoverIdentity(slug);
    const newIds = data.items ? await lotIdsBySlug(data.items.map((item) => item.lot_slug)) : new Map<string, string>();

    return settleMutation(idempotency, actor, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        const { handover, lots } = await lockHandoverWithLots(tx, identity.id, [...newIds.values()]);
        assertNotDirectSource([...lots.values()]);
        await assertHandoverCategories(tx, [...lots.keys()], actor);
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.handover_id) return null;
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
            const lotsBySlug = new Map([...lots.values()].map((lot) => [lot.slug, lot]));
            await assertDestinationAcceptsLots(tx, warehouses.destinationKind, lotsBySlug, items);
            const planned = planItems(items, lotsBySlug, warehouses, ownAllocation, () => data.items !== undefined);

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
                    destination_kind: warehouses.destinationKind,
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
        return storeResult(tx, idempotency, handover.id);
    }, TX_OPTIONS));
};

export const submit = async (slug: string, data: SubmitHandoverInput, actor: QCActor): Promise<HandoverResult> => {
    const idempotency: QCIdempotency = {
        scope: qcScope("QC_HANDOVER_SUBMIT", actor.id),
        key: data.idempotency_key,
        hash: qcRequestHash({ slug, expected_version: data.expected_version }),
    };
    const replay = await storedReplay(idempotency, actor);
    if (replay) return replay;
    const identity = await findHandoverIdentity(slug);

    return settleMutation(idempotency, actor, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        const { handover, lots } = await lockHandoverWithLots(tx, identity.id);
        await assertHandoverCategories(tx, [...lots.keys()], actor);
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.handover_id) return null;
        if (handover.status !== "DRAFT") throw stateInvalid("Hanya draft yang dapat diajukan");
        if (handover.version !== data.expected_version) throw staleVersion();
        await tx.qCHandover.update({ where: { id: handover.id }, data: { status: "PENDING_QC_APPROVAL", version: { increment: 1 } } });
        await writeAuditEvents(tx, [{ event_type: "HANDOVER_SUBMITTED", owner: { handover_id: handover.id }, actor, idempotency, payload: { revision: handover.revision } }]);
        return storeResult(tx, idempotency, handover.id);
    }, TX_OPTIONS));
};

export const cancel = async (slug: string, data: CancelHandoverInput, actor: QCActor): Promise<HandoverResult> => {
    const reason = data.reason.trim();
    const idempotency: QCIdempotency = {
        scope: qcScope("QC_HANDOVER_CANCEL", actor.id),
        key: data.idempotency_key,
        hash: qcRequestHash({ slug, expected_version: data.expected_version, reason }),
    };
    const replay = await storedReplay(idempotency, actor);
    if (replay) return replay;
    const identity = await findHandoverIdentity(slug);

    return settleMutation(idempotency, actor, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        const { handover, lots } = await lockHandoverWithLots(tx, identity.id);
        await assertHandoverCategories(tx, [...lots.keys()], actor);
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.handover_id) return null;
        if (!REVISABLE.includes(handover.status)) throw stateInvalid("Dokumen penyerahan tidak dapat dibatalkan pada status ini");
        if (handover.version !== data.expected_version) throw staleVersion();
        if (ALLOCATING.includes(handover.status)) await releaseAllocation(tx, handover.id);
        await tx.qCHandover.update({
            where: { id: handover.id },
            data: { status: "CANCELLED", cancel_reason: reason, cancelled_by: actor.email, cancelled_at: new Date(), version: { increment: 1 } },
        });
        await writeAuditEvents(tx, [{ event_type: "HANDOVER_CANCELLED", owner: { handover_id: handover.id }, actor, idempotency, payload: { reason } }]);
        return storeResult(tx, idempotency, handover.id);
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
 * The author of the current revision: the actor of the latest material revision, else the maker (revision 1).
 * The caller holds the handover lock; revisions commit in lock order, so created_at follows the revision order.
 */
async function revisionAuthorId(tx: QCClient, handover: LockedHandover): Promise<string> {
    const event = await tx.qCAuditEvent.findFirst({
        where: { handover_id: handover.id, event_type: "HANDOVER_REVISED", payload: { path: ["material"], equals: true } },
        orderBy: { created_at: "desc" },
        select: { actor_id: true },
    });
    return event?.actor_id ?? handover.created_by_id;
}

/**
 * Records one immutable approval decision for the current revision with an actor snapshot and server time.
 * Order: QC before RM. The maker and the author of the current revision never decide it, and the two stages need different actors;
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
    const replay = await storedReplay(idempotency, actor);
    if (replay) return replay;
    const identity = await findHandoverIdentity(slug);

    return settleMutation(idempotency, actor, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        const { handover, lots } = await lockHandoverWithLots(tx, identity.id);
        await assertHandoverCategories(tx, [...lots.keys()], actor);
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.handover_id) return null;

        const stage = handover.status === "PENDING_QC_APPROVAL" ? "QC" : handover.status === "PENDING_RM_APPROVAL" ? "RM" : null;
        if (action === "APPROVE_QC" && stage !== "QC") throw stateInvalid("Dokumen tidak menunggu approval Kepala QC");
        if (action === "APPROVE_RM" && stage !== "RM") throw stateInvalid("Approval Kepala Gudang RM menunggu approval Kepala QC");
        if (action === "REJECT" && stage === null) throw stateInvalid("Dokumen tidak berada pada tahap approval");
        if (handover.version !== data.expected_version || handover.revision !== data.expected_revision) throw staleVersion();
        // The reject uses the permission of the active stage (contract §9).
        if (action === "REJECT") assertPermission(actor, stage === "QC" ? PERMISSIONS.qc.handoverApproveQc : PERMISSIONS.qc.handoverApproveRm);
        if (actor.id === handover.created_by_id) throw approvalActorInvalid("Pembuat dokumen tidak dapat memutuskan dokumennya sendiri");
        if (actor.id === await revisionAuthorId(tx, handover)) throw approvalActorInvalid("Penyusun revisi tidak dapat memutuskan revisinya sendiri");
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
        return storeResult(tx, idempotency, handover.id);
    }, TX_OPTIONS));
}

export const approveQc = (slug: string, data: DecideHandoverInput, actor: QCActor): Promise<HandoverResult> => decide("APPROVE_QC", slug, data, actor);
export const approveRm = (slug: string, data: DecideHandoverInput, actor: QCActor): Promise<HandoverResult> => decide("APPROVE_RM", slug, data, actor);
export const reject = (slug: string, data: DecideHandoverInput, actor: QCActor): Promise<HandoverResult> => decide("REJECT", slug, data, actor);

// ─── Receive into RM, reverse, print-data (Q11) ──────────────────────────────
/** The surrendering officer: an active account (wire field surrendered_by_user_slug holds the account id). */
async function resolveSurrenderer(tx: QCClient, accountId: string): Promise<{ id: string; name: string }> {
    const account = await tx.account.findUnique({ where: { id: accountId }, select: { id: true, email: true, status: true, user: { select: { deleted_at: true } } } });
    if (!account || account.status !== "ACTIVE" || account.user?.deleted_at) throw stateInvalid("Petugas penyerah tidak ditemukan atau tidak aktif");
    return { id: account.id, name: await resolveActorName(tx, account.id, account.email) };
}

/**
 * Confirms the full physical handover of an APPROVED revision in one transaction: QC GOOD out of the
 * lots and the QC warehouse, RM GOOD into the destination, one posting group, the consumed allocation,
 * the receiver snapshot, and the audit. Either side failing rolls back everything; a retry replays.
 */
export const receive = async (slug: string, data: ReceiveHandoverInput, actor: QCActor): Promise<HandoverResult> => {
    const idempotency: QCIdempotency = {
        scope: qcScope("QC_HANDOVER_RECEIVE", actor.id),
        key: data.idempotency_key,
        hash: qcRequestHash({
            slug, expected_version: data.expected_version, expected_revision: data.expected_revision,
            surrendered_by_user_slug: data.surrendered_by_user_slug, items: itemsHash(data.items),
        }),
    };
    const replay = await storedReplay(idempotency, actor);
    if (replay) return replay;
    const posting = serverBusinessDate();
    const identity = await findHandoverIdentity(slug);

    return settleMutation(idempotency, actor, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        const { handover, lots } = await lockHandoverWithLots(tx, identity.id);
        await assertHandoverCategories(tx, [...lots.keys()], actor);
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.handover_id) return null;
        if (handover.status !== "APPROVED") throw stateInvalid("Hanya dokumen yang sudah disetujui dua tahap yang dapat diterima");
        if (handover.version !== data.expected_version || handover.revision !== data.expected_revision) throw staleVersion();
        const items = await tx.qCHandoverItem.findMany({ where: { handover_id: handover.id }, include: { lot: { select: { slug: true } } } });
        if (data.items) {
            const physical = new Map(data.items.map((item) => [item.lot_slug, new Prisma.Decimal(item.qty)]));
            const matches = physical.size === items.length && items.every((item) => physical.get(item.lot.slug)?.equals(item.qty));
            // A different physical quantity needs a revised and re-approved document; a partial handover uses another document.
            if (!matches) throw quantityMismatch("Jumlah fisik berbeda dari dokumen; revisi dokumen dan ajukan approval ulang");
        }
        for (const item of items) {
            const lot = lots.get(item.lot_id)!;
            if (lot.allocated_good_qty.lt(item.qty) || lot.good_qty.lt(item.qty)) throw insufficientBalance(`Alokasi GOOD lot ${lot.lot_code} tidak mencukupi`);
        }
        const surrenderer = await resolveSurrenderer(tx, data.surrendered_by_user_slug);
        // README BR5, BR7: an FG handover posts the paired FG of each lot RM, read once under the lot locks.
        const fgByRm = handover.destination_kind === "FG" ? await resolvePairedFgs(tx, items.map((item) => lots.get(item.lot_id)!.rm_id)) : new Map<string, string>();
        for (const id of [handover.source_warehouse_id, handover.destination_warehouse_id].sort()) await lockStockWarehouse(tx, id);
        const postingGroupId = crypto.randomUUID();
        await postStockEntries(tx, items.flatMap((item) => {
            const lot = lots.get(item.lot_id)!;
            const inbound = handover.destination_kind === "FG"
                ? { entity_type: "FG" as const, entity_id: fgByRm.get(lot.rm_id)! }
                : { entity_type: "RM" as const, entity_id: lot.rm_id };
            return [
                { entity_type: "RM" as const, entity_id: lot.rm_id, location_id: handover.source_warehouse_id, stock_condition: "GOOD" as const, period_month: posting.period, delta: item.qty.negated() },
                { ...inbound, location_id: handover.destination_warehouse_id, stock_condition: "GOOD" as const, period_month: posting.period, delta: item.qty },
            ];
        }), { posting_group_id: postingGroupId, actor: actor.email, reason: "QC handover receive" });
        if (handover.destination_kind === "FG") {
            // One statement for every item (D09, L145); items are capped at 100 by the shared schema.
            const fgRows = items.map((item) => Prisma.sql`(${item.id}::uuid, ${fgByRm.get(lots.get(item.lot_id)!.rm_id)!})`);
            await tx.$executeRaw`
                UPDATE qc_handover_items AS item
                SET fg_id = paired.fg_id, updated_at = NOW() AT TIME ZONE 'UTC'
                FROM (VALUES ${Prisma.join(fgRows)}) AS paired(id, fg_id)
                WHERE item.id = paired.id
            `;
        }
        const changes = items.map((item) => Prisma.sql`(${item.lot_id}::uuid, ${item.qty.toFixed(2)}::numeric)`);
        await tx.$executeRaw`
            UPDATE qc_lots AS lot
            SET good_qty = lot.good_qty - change.qty, allocated_good_qty = lot.allocated_good_qty - change.qty,
                handed_over_qty = lot.handed_over_qty + change.qty, version = lot.version + 1, updated_at = NOW() AT TIME ZONE 'UTC'
            FROM (VALUES ${Prisma.join(changes)}) AS change(id, qty)
            WHERE lot.id = change.id
        `;
        await tx.qCHandover.update({
            where: { id: handover.id },
            data: {
                status: "RECEIVED",
                surrendered_by_id: surrenderer.id,
                surrendered_by_name: surrenderer.name,
                received_by: actor.email,
                received_by_id: actor.id,
                received_by_name: await resolveActorName(tx, actor.id, actor.email),
                received_at: new Date(),
                receive_posting_group_id: postingGroupId,
                version: { increment: 1 },
            },
        });
        await writeAuditEvents(tx, [{
            event_type: "HANDOVER_RECEIVED", owner: { handover_id: handover.id }, actor, idempotency, posting_group_id: postingGroupId,
            payload: { revision: handover.revision, surrendered_by: surrenderer.id },
        }]);
        return storeResult(tx, idempotency, handover.id);
    }, TX_OPTIONS));
};

/**
 * Reverses a RECEIVED transfer once after the officer confirms the physical return: RM GOOD out of the
 * destination (the ledger refuses a used balance), GOOD back to the QC lots. REVERSED is terminal and the
 * supplier coverage of the PO does not change.
 */
export const reverse = async (slug: string, data: ReverseHandoverInput, actor: QCActor): Promise<HandoverResult> => {
    if (data.physical_return_confirmed !== true) throw stateInvalid("Konfirmasi barang kembali fisik wajib");
    const reason = data.reason.trim();
    const idempotency: QCIdempotency = {
        scope: qcScope("QC_HANDOVER_REVERSE", actor.id),
        key: data.idempotency_key,
        hash: qcRequestHash({ slug, expected_version: data.expected_version, reason, physical_return_confirmed: true }),
    };
    const replay = await storedReplay(idempotency, actor);
    if (replay) return replay;
    const posting = serverBusinessDate();
    const identity = await findHandoverIdentity(slug);

    return settleMutation(idempotency, actor, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        const { handover, lots } = await lockHandoverWithLots(tx, identity.id);
        await assertHandoverCategories(tx, [...lots.keys()], actor);
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.handover_id) return null;
        if (handover.status !== "RECEIVED") throw stateInvalid("Hanya dokumen yang sudah diterima yang dapat dibalik, satu kali");
        if (handover.version !== data.expected_version) throw staleVersion();
        const items = await tx.qCHandoverItem.findMany({ where: { handover_id: handover.id } });
        for (const id of [handover.source_warehouse_id, handover.destination_warehouse_id].sort()) await lockStockWarehouse(tx, id);
        await assertWarehouseNotArchived(tx, handover.source_warehouse_id);
        const postingGroupId = crypto.randomUUID();
        await postStockEntries(tx, items.flatMap((item) => {
            const lot = lots.get(item.lot_id)!;
            // README BR8: an FG handover takes back the FG it posted (stored), never the current pair.
            if (handover.destination_kind === "FG" && !item.fg_id) throw stateInvalid("Penyerahan FG tanpa FG tercatat tidak dapat dibalik");
            const outbound = handover.destination_kind === "FG"
                ? { entity_type: "FG" as const, entity_id: item.fg_id! }
                : { entity_type: "RM" as const, entity_id: lot.rm_id };
            return [
                { ...outbound, location_id: handover.destination_warehouse_id, stock_condition: "GOOD" as const, period_month: posting.period, delta: item.qty.negated() },
                { entity_type: "RM" as const, entity_id: lot.rm_id, location_id: handover.source_warehouse_id, stock_condition: "GOOD" as const, period_month: posting.period, delta: item.qty },
            ];
        }), { posting_group_id: postingGroupId, actor: actor.email, reason: "QC handover reversal" });
        const changes = items.map((item) => Prisma.sql`(${item.lot_id}::uuid, ${item.qty.toFixed(2)}::numeric)`);
        await tx.$executeRaw`
            UPDATE qc_lots AS lot
            SET good_qty = lot.good_qty + change.qty, handed_over_qty = lot.handed_over_qty - change.qty,
                version = lot.version + 1, updated_at = NOW() AT TIME ZONE 'UTC'
            FROM (VALUES ${Prisma.join(changes)}) AS change(id, qty)
            WHERE lot.id = change.id
        `;
        await tx.qCHandover.update({
            where: { id: handover.id },
            data: {
                status: "REVERSED", reversed_by: actor.email, reversed_by_id: actor.id, reversed_at: new Date(),
                reverse_reason: reason, reverse_posting_group_id: postingGroupId, version: { increment: 1 },
            },
        });
        await writeAuditEvents(tx, [{
            event_type: "HANDOVER_REVERSED", owner: { handover_id: handover.id }, actor, idempotency, posting_group_id: postingGroupId,
            payload: { reason },
        }]);
        return storeResult(tx, idempotency, handover.id);
    }, TX_OPTIONS));
};

const WATERMARK: Partial<Record<QCHandoverStatus, ResponseQCHandoverPrintDataDTO["watermark"]>> = {
    DRAFT: "NOT_APPROVED",
    PENDING_QC_APPROVAL: "NOT_APPROVED",
    PENDING_RM_APPROVAL: "NOT_APPROVED",
    REJECTED: "REJECTED",
    CANCELLED: "CANCELLED",
    REVERSED: "REVERSED",
};

/**
 * Server print data of the current revision: five signature positions from server actors and times,
 * suppliers, references, and the status watermark. A GET of this data is not proof of a physical print.
 */
export const printData = async (slug: string, actor: QCActor): Promise<ResponseQCHandoverPrintDataDTO> => {
    const row = await loadHandoverRow(prisma, { slug });
    assertLotCategories(actor, row.items.map((item) => item.lot));
    const effective = (stage: "QC" | "RM") =>
        row.approvals.find((approval) => approval.revision === row.revision && approval.stage === stage && approval.decision === "APPROVED") ?? null;
    const qc = effective("QC");
    const rm = effective("RM");
    const creatorName = await resolveActorName(prisma, row.created_by_id, row.created_by);
    const signer = (name: string | null, email: string | null, signedAt: Date | null) => ({ name, email, signed_at: signedAt });
    const byPosition = {
        CREATED_BY: signer(creatorName, row.created_by, row.created_at),
        QC_APPROVER: qc ? signer(qc.actor_name, qc.actor_email, qc.created_at) : signer(null, null, null),
        RM_APPROVER: rm ? signer(rm.actor_name, rm.actor_email, rm.created_at) : signer(null, null, null),
        SURRENDERED_BY: row.surrendered_by_id ? signer(row.surrendered_by_name, null, row.received_at) : signer(null, null, null),
        RECEIVED_BY: row.received_by_id ? signer(row.received_by_name, row.received_by, row.received_at) : signer(null, null, null),
    };
    const suppliers = new Map(row.items.map((item) => {
        const supplier = item.lot.incoming.po.supplier;
        return [supplier.slug, { slug: supplier.slug, code: supplier.code, name: supplier.name }];
    }));
    const references = new Map(row.items.map((item) => [item.lot.incoming.slug, {
        po_slug: item.lot.incoming.po.slug,
        po_number: item.lot.incoming.po.po_number,
        incoming_slug: item.lot.incoming.slug,
        incoming_number: item.lot.incoming.incoming_number,
        sj_number: receivedSjOf(item.lot.incoming).sj_number,
        sj_date: dateOnly(receivedSjOf(item.lot.incoming).sj_date),
    }]));
    return {
        handover: mapHandover(row),
        suppliers: [...suppliers.values()],
        references: [...references.values()],
        signatures: QC_HANDOVER_SIGNATURE_POSITIONS.map((position) => ({ position, ...byPosition[position] })),
        watermark: WATERMARK[row.status] ?? null,
        generated_at: new Date(),
    };
};
