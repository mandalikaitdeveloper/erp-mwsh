import { Prisma } from "@prisma/client";
import type { PurchaseOrderCategoryDTO } from "@erp/shared/enums";
import prisma from "../../../../config/prisma.js";
import { auditIdentityOf, type AuditIdentity } from "../../../../lib/activity-logger.js";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../../../../lib/errors.js";
import { IDEMPOTENCY_CONFLICT_MESSAGE, hashRequest } from "../../../../lib/idempotency.js";
import { warehouseDestinationKind } from "../../../../lib/warehouse-destination.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { RequestUser } from "../../../../types/index.js";
import {
    PURCHASE_ORDER_PERMISSIONS,
    lockPurchaseOrder,
    purchaseOrderCategoriesForAction,
    supplierCategoryWhere,
    derivePurchaseOrderCategory,
    supplierFromLockedPo,
} from "../internal/purchase-order.shared.js";
import { createArrivalIncoming, lockArrivalShipment } from "../../qc/incoming/internal/incoming-arrival.shared.js";
import {
    arrivalFilesHash,
    checkArrivalFiles,
    discardArrivalObjects,
    readArrivalFiles,
    storeArrivalFiles,
    type ArrivalFilesInput,
    type StoredArrivalFile,
} from "../../qc/incoming/internal/incoming-arrival-files.shared.js";
import { arrivalLockKey, withArrivalLock } from "../../qc/incoming/internal/incoming-arrival-lock.shared.js";
import { loadSupplierCoverage, loadSupplierCoverageForItems, type SupplierCoverageRow } from "../internal/purchase.coverage.shared.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import {
    PURCHASE_TRACKING_ACTIVE_STATUS,
    PURCHASE_TRACKING_ERROR_CODE,
    PURCHASE_TRACKING_HISTORY_STATUS,
    PURCHASE_TRACKING_STATUS,
    ResponsePurchaseTrackingArrivalSchema,
    ResponsePurchaseTrackingProductionSchema,
    ResponsePurchaseTrackingShipmentSchema,
    type QueryPurchaseTrackingChangeDTO,
    type QueryPurchaseTrackingDTO,
    type QueryPurchaseTrackingShipmentDTO,
    type RequestPurchaseTrackingArrivalDTO,
    type RequestPurchaseTrackingProductionDTO,
    type RequestPurchaseTrackingShipmentCreateDTO,
    type RequestPurchaseTrackingShipmentUpdateDTO,
    type ResponsePurchaseTrackingArrivalDTO,
    type ResponsePurchaseTrackingChangeListDTO,
    type ResponsePurchaseTrackingDestinationWarehouseListDTO,
    type ResponsePurchaseTrackingDetailDTO,
    type ResponsePurchaseTrackingListDTO,
    type ResponsePurchaseTrackingProductionDTO,
    type ResponsePurchaseTrackingShipmentDTO,
    type ResponsePurchaseTrackingShipmentListDTO,
} from "./tracking.schema.js";
import {
    arrivalRoomBySlug,
    buildDetail,
    buildRow,
    dayOrNull,
    emptyFacts,
    isActiveStatus,
    productionSnapshot,
    shipmentSnapshot,
    shippableQty,
    toChange,
    toProduction,
    toQty,
    toShipment,
    type ShipmentAllocation,
    type TrackingFacts,
    type TrackingPoRow,
    type TrackingProductionRow,
} from "./tracking.shared.js";

// Purchase Order Tracking read service. Tracking data and supplier coverage are read next to the PO;
// PO, QC and integration readers keep their own contracts (H06). Every read applies the PO category scope
// before it counts or pages (BR6, S01, S05).

type Actor = RequestUser;

const poSelect = {
    id: true,
    slug: true,
    po_number: true,
    status: true,
    payment_status: true,
    po_date: true,
    expected_delivery_date: true,
    supplier: { select: { slug: true, name: true, source: true, is_fragrance: true } },
    items: {
        orderBy: [{ created_at: "asc" }, { slug: "asc" }],
        select: {
            id: true,
            slug: true,
            rm_code_snapshot: true,
            rm_name_snapshot: true,
            rm_uom_snapshot: true,
            ordered_qty: true,
            cancelled_qty: true,
            rm: { select: { slug: true, paired_fg: { select: { slug: true, name: true, deleted_at: true } } } },
        },
    },
} satisfies Prisma.PurchaseOrderSelect;
type PoRecord = Prisma.PurchaseOrderGetPayload<{ select: typeof poSelect }>;

const shipmentSelect = {
    slug: true,
    transport_method: true,
    reference: true,
    shipped_on: true,
    eta_date: true,
    arrived_on: true,
    revision: true,
    created_by: true,
    updated_by: true,
    created_at: true,
    updated_at: true,
    // The arrival incoming (at most one per shipment) comes in the same query (D09).
    qc_incoming: { select: { slug: true, incoming_number: true, status: true } },
    items: {
        orderBy: [{ po_item: { created_at: "asc" } }, { po_item: { slug: "asc" } }],
        select: {
            quantity: true,
            po_item: {
                select: {
                    slug: true,
                    rm_code_snapshot: true,
                    rm_name_snapshot: true,
                    rm_uom_snapshot: true,
                    rm: { select: { paired_fg: { select: { slug: true, name: true, deleted_at: true } } } },
                },
            },
        },
    },
} satisfies Prisma.PurchaseTrackingShipmentSelect;

const isTrackedStatus = (status: string): status is TrackingPoRow["status"] =>
    (PURCHASE_TRACKING_STATUS as readonly string[]).includes(status);

const poNotFound = (): NotFoundError => new NotFoundError("Purchase Order tidak ditemukan");

/** The PO categories the actor can read. Without any, tracking data stays closed (BR6). */
const readableCategories = (actor: Actor): PurchaseOrderCategoryDTO[] => {
    const categories = purchaseOrderCategoriesForAction(actor, "read");
    if (categories.length === 0) throw new ForbiddenError("Akses baca kategori Purchase Order diperlukan");
    return categories;
};

const toPoRow = (po: PoRecord): TrackingPoRow => {
    if (!isTrackedStatus(po.status)) throw poNotFound();
    return { ...po, status: po.status };
};

type Db = Prisma.TransactionClient;

/**
 * One read-only RepeatableRead snapshot per tracking read (S05, BR6): the scoped parent, the page and its count, the
 * children and the supplier coverage all come from the same committed state. A status, category or quantity change
 * that commits mid-request cannot pair an old scope decision with newer data. Below the 60 s request timeout.
 */
const readSnapshot = <T>(read: (db: Db) => Promise<T>): Promise<T> =>
    prisma.$transaction(read, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, maxWait: 10_000, timeout: 30_000 });

/** A tracked PO of a readable category. A draft, a PO outside the scope and a missing PO all answer 404. */
const findScopedPo = async (db: Db, poSlug: string, actor: Actor): Promise<PoRecord> => {
    const categories = readableCategories(actor);
    const po = await db.purchaseOrder.findFirst({
        where: { slug: poSlug, status: { in: [...PURCHASE_TRACKING_STATUS] }, supplier: supplierCategoryWhere(categories) },
        select: poSelect,
    });
    if (!po) throw poNotFound();
    return po;
};

/** Tracking records, confirmed shipped quantities and supplier coverage of the given POs, in a fixed number of queries. */
type MutableFacts = {
    hasShipments: boolean;
    shippedByItem: Map<string, Prisma.Decimal>;
    openShippedByItem: Map<string, Prisma.Decimal>;
    earliestOpenEta: Date | null;
    hasOpenWithoutEta: boolean;
    productions: Map<string, TrackingProductionRow>;
    coverage: Map<string, SupplierCoverageRow>;
};
const mutableFacts = (): MutableFacts => ({
    hasShipments: false, shippedByItem: new Map(), openShippedByItem: new Map(), earliestOpenEta: null, hasOpenWithoutEta: false, productions: new Map(), coverage: new Map(),
});

/**
 * Quantity per PO Item of the shipments that have not arrived, planned or confirmed (BR31). One grouped query for read and
 * write. `excludeShipmentId` leaves the shipment that a PATCH edits out.
 */
const loadOpenShippedByItem = async (
    db: Db,
    where: { poIds: readonly string[]; itemIds?: readonly string[]; excludeShipmentId?: string | null },
): Promise<Array<{ po_id: string; po_item_id: string; quantity: Prisma.Decimal }>> => {
    const rows = await db.purchaseTrackingShipmentItem.groupBy({
        by: ["po_id", "po_item_id"],
        where: {
            po_id: { in: [...where.poIds] },
            ...(where.itemIds && { po_item_id: { in: [...where.itemIds] } }),
            shipment: { arrived_on: null, ...(where.excludeShipmentId && { id: { not: where.excludeShipmentId } }) },
        },
        _sum: { quantity: true },
    });
    return rows.flatMap((row) => (row._sum.quantity ? [{ po_id: row.po_id, po_item_id: row.po_item_id, quantity: row._sum.quantity }] : []));
};

const loadFacts = async (db: Db, poIds: readonly string[]): Promise<Map<string, TrackingFacts>> => {
    const facts = new Map<string, MutableFacts>(poIds.map((id) => [id, mutableFacts()]));
    if (poIds.length === 0) return facts;
    const inPos = { in: [...poIds] };
    // Sequential on purpose: one transaction connection runs one query at a time (concurrent queries on a single pg
    // client are deprecated), and the five reads stay a fixed number per page.
    const coverage = await loadSupplierCoverage(db, poIds);
    const shipped = await db.purchaseTrackingShipmentItem.groupBy({
        by: ["po_id", "po_item_id"],
        where: { po_id: inPos, shipment: { shipped_on: { not: null } } },
        _sum: { quantity: true },
    });
    const openShipped = await loadOpenShippedByItem(db, { poIds });
    const shipmentCounts = await db.purchaseTrackingShipment.groupBy({ by: ["po_id"], where: { po_id: inPos }, _count: { _all: true } });
    // One grouped row per PO: the earliest ETA of the open shipments and how many have an ETA.
    const open = await db.purchaseTrackingShipment.groupBy({
        by: ["po_id"],
        where: { po_id: inPos, arrived_on: null },
        _min: { eta_date: true },
        _count: { _all: true, eta_date: true },
    });
    const productions = await db.purchaseTrackingProduction.findMany({ where: { po_id: inPos } });
    for (const row of coverage) facts.get(row.po_id)?.coverage.set(row.po_item_id, row);
    for (const row of shipped) {
        if (row._sum.quantity) facts.get(row.po_id)?.shippedByItem.set(row.po_item_id, row._sum.quantity);
    }
    for (const row of openShipped) facts.get(row.po_id)?.openShippedByItem.set(row.po_item_id, row.quantity);
    for (const row of shipmentCounts) {
        const entry = facts.get(row.po_id);
        if (entry) entry.hasShipments = row._count._all > 0;
    }
    for (const row of open) {
        const entry = facts.get(row.po_id);
        if (!entry) continue;
        entry.earliestOpenEta = row._min.eta_date;
        entry.hasOpenWithoutEta = row._count._all > row._count.eta_date;
    }
    for (const row of productions) facts.get(row.po_id)?.productions.set(row.po_item_id, row);
    return facts;
};

// ─── List ────────────────────────────────────────────────────────────────────
export const list = async (
    query: QueryPurchaseTrackingDTO,
    actor: Actor,
    now: Date = new Date(),
): Promise<ResponsePurchaseTrackingListDTO> => {
    const categories = readableCategories(actor);
    const { skip, take } = GetPagination(query.page, query.take);
    const scoped = query.category ? categories.filter((category) => category === query.category) : categories;
    // A valid category filter outside the actor's scope is an empty list, not an error.
    if (scoped.length === 0) return { items: [], total: 0, page: query.page, take, query };
    const statuses = query.status ? [query.status] : [...(query.tab === "active" ? PURCHASE_TRACKING_ACTIVE_STATUS : PURCHASE_TRACKING_HISTORY_STATUS)];
    const where: Prisma.PurchaseOrderWhereInput = {
        status: { in: statuses },
        supplier: supplierCategoryWhere(scoped),
        ...(query.search && { po_number: { contains: query.search, mode: "insensitive" } }),
    };
    return readSnapshot(async (db) => {
        const rows = await db.purchaseOrder.findMany({ where, select: poSelect, orderBy: [{ po_date: "desc" }, { id: "desc" }], skip, take });
        const total = await db.purchaseOrder.count({ where });
        const facts = await loadFacts(db, rows.map((row) => row.id));
        return {
            items: rows.map((row) => buildRow(toPoRow(row), facts.get(row.id) ?? emptyFacts(), now)),
            total,
            page: query.page,
            take,
            query,
        };
    });
};

// ─── Destination options ─────────────────────────────────────────────────────
// The select of the Tandai Tiba dialog (BR12, BR13, AC29). It reads the Warehouse master without a Warehouse key:
// active STANDARD warehouses of type RAW_MATERIAL (kind RM) or FINISH_GOODS (kind FG). The route guards are the access
// check. The list feeds one select, so a hard cap bounds the read and there is no paging.
const DESTINATION_OPTION_LIMIT = 100;

export const listDestinationWarehouses = async (): Promise<ResponsePurchaseTrackingDestinationWarehouseListDTO> => {
    const rows = await prisma.warehouse.findMany({
        where: { stock_role: "STANDARD", deleted_at: null, type: { hasSome: ["RAW_MATERIAL", "FINISH_GOODS"] } },
        select: { slug: true, name: true, type: true, stock_role: true, deleted_at: true },
        orderBy: [{ name: "asc" }, { id: "asc" }],
        take: DESTINATION_OPTION_LIMIT,
    });
    return rows.flatMap((row) => {
        const kind = warehouseDestinationKind(row);
        return kind ? [{ slug: row.slug, name: row.name, kind }] : [];
    });
};

// ─── Detail ──────────────────────────────────────────────────────────────────
export const detail = async (poSlug: string, actor: Actor, now: Date = new Date()): Promise<ResponsePurchaseTrackingDetailDTO> => {
    return readSnapshot(async (db) => {
        const po = await findScopedPo(db, poSlug, actor);
        const facts = await loadFacts(db, [po.id]);
        return buildDetail(toPoRow(po), facts.get(po.id) ?? emptyFacts(), actor, now);
    });
};

// ─── Shipments ───────────────────────────────────────────────────────────────
export const listShipments = async (
    poSlug: string,
    query: QueryPurchaseTrackingShipmentDTO,
    actor: Actor,
    now: Date = new Date(),
): Promise<ResponsePurchaseTrackingShipmentListDTO> => {
    const { skip, take } = GetPagination(query.page, query.take);
    return readSnapshot(async (db) => {
        const po = await findScopedPo(db, poSlug, actor);
        const where: Prisma.PurchaseTrackingShipmentWhereInput = { po_id: po.id };
        const rows = await db.purchaseTrackingShipment.findMany({
            where, select: shipmentSelect, orderBy: [{ created_at: "desc" }, { id: "desc" }], skip, take,
        });
        const total = await db.purchaseTrackingShipment.count({ where });
        const room = arrivalRoomBySlug(po.items, await loadSupplierCoverage(db, [po.id]));
        return { items: rows.map((row) => toShipment(po.slug, po.status, row, now, room)), total, page: query.page, take };
    });
};

export const getShipment = async (
    poSlug: string,
    shipmentSlug: string,
    actor: Actor,
    now: Date = new Date(),
): Promise<ResponsePurchaseTrackingShipmentDTO> => {
    return readSnapshot(async (db) => {
        const po = await findScopedPo(db, poSlug, actor);
        const row = await db.purchaseTrackingShipment.findFirst({ where: { slug: shipmentSlug, po_id: po.id }, select: shipmentSelect });
        if (!row) throw new NotFoundError("Pengiriman tidak ditemukan");
        return toShipment(po.slug, po.status, row, now, arrivalRoomBySlug(po.items, await loadSupplierCoverage(db, [po.id])));
    });
};

// ─── Change journal ──────────────────────────────────────────────────────────
export const listChanges = async (
    poSlug: string,
    query: QueryPurchaseTrackingChangeDTO,
    actor: Actor,
): Promise<ResponsePurchaseTrackingChangeListDTO> => {
    const { skip, take } = GetPagination(query.page, query.take);
    return readSnapshot(async (db) => {
        const po = await findScopedPo(db, poSlug, actor);
        const where: Prisma.PurchaseTrackingChangeWhereInput = { po_id: po.id };
        const rows = await db.purchaseTrackingChange.findMany({
            where,
            select: {
                id: true, target: true, target_id: true, operation: true, created_by: true, act_as_target_email: true,
                reason: true, before: true, after: true, created_at: true,
            },
            orderBy: [{ created_at: "desc" }, { id: "desc" }],
            skip,
            take,
        });
        const total = await db.purchaseTrackingChange.count({ where });
        return { items: rows.map(toChange), total, page: query.page, take };
    });
};

// ─── Write ───────────────────────────────────────────────────────────────────
// Lock order of every write: the PO row (the existing Purchase order), then its tracking rows. The PO lock
// serializes tracking writers, receipts and cancellation of one PO. A command commits its tracking rows and
// one append-only change row together; the change row also stores the first result for replay (D03, D12–D14).
// `purchase_orders.version` stays PO-owned and never changes here.

export type ProductionResult = { production: ResponsePurchaseTrackingProductionDTO; replayed: boolean };
export type ShipmentResult = { shipment: ResponsePurchaseTrackingShipmentDTO; replayed: boolean };
export type ArrivalResult = { arrival: ResponsePurchaseTrackingArrivalDTO; replayed: boolean };

// Local codes: the shared PURCHASE_TRACKING_ERROR_CODE has no arrival entry yet (the contract lock owns that file).
const SHIPMENT_ALREADY_ARRIVED = "SHIPMENT_ALREADY_ARRIVED";
const ARRIVAL_IN_PROGRESS = "ARRIVAL_IN_PROGRESS";

const staleRevision = (): ConflictError =>
    new ConflictError("Data PO Tracking sudah berubah. Muat ulang lalu coba lagi", PURCHASE_TRACKING_ERROR_CODE.STALE_VERSION);
const notEditable = (): ConflictError =>
    new ConflictError("Status Purchase Order tidak mengizinkan perubahan PO Tracking", PURCHASE_TRACKING_ERROR_CODE.PO_NOT_EDITABLE);
const reasonRequired = (message: string): ValidationError =>
    new ValidationError(message, undefined, 422, PURCHASE_TRACKING_ERROR_CODE.REASON_REQUIRED);

/** A write needs the tracking write grant and the tracking read grant; the PO category grant follows per PO. */
const assertWriteAccess = (actor: Actor): void => {
    if (!actor.is_system && !(actor.perms.includes(PERMISSIONS.purchase.trackingRead) && actor.perms.includes(PERMISSIONS.purchase.trackingWrite))) {
        throw new ForbiddenError(`Permission required: ${PERMISSIONS.purchase.trackingWrite}`);
    }
};

const toJson = (value: unknown): Prisma.InputJsonValue => JSON.parse(JSON.stringify(value));

type ChangeDraft = {
    target: "PRODUCTION" | "SHIPMENT";
    target_id: string;
    operation: "SET" | "CREATE" | "UPDATE";
    reason?: string | undefined;
    before: Record<string, unknown> | null;
    after: Record<string, unknown>;
};

type Command<T> = {
    poSlug: string;
    actor: Actor;
    idempotencyKey: string;
    hash: string;
    /** Extra grants of the command, checked after the category scope and before a replay is returned. */
    authorize?: (category: PurchaseOrderCategoryDTO) => void;
    parse: (stored: unknown) => T;
    run: (tx: Prisma.TransactionClient, po: Awaited<ReturnType<typeof lockPurchaseOrder>>, identity: AuditIdentity) => Promise<{ result: T; change: ChangeDraft | null }>;
};

/** The first response of this actor and key (S11), or `found: false`. The same key with another hash is a conflict. */
async function findStoredResponse(
    db: Prisma.TransactionClient | typeof prisma,
    poId: string,
    command: Pick<Command<unknown>, "actor" | "idempotencyKey" | "hash">,
): Promise<{ found: true; response: Prisma.JsonValue } | { found: false }> {
    const stored = await db.purchaseTrackingChange.findUnique({
        where: { po_id_actor_id_idempotency_key: { po_id: poId, actor_id: command.actor.id, idempotency_key: command.idempotencyKey } },
        select: { request_hash: true, response: true },
    });
    if (!stored) return { found: false };
    if (stored.request_hash !== command.hash) throw new ConflictError(IDEMPOTENCY_CONFLICT_MESSAGE, PURCHASE_TRACKING_ERROR_CODE.IDEMPOTENCY_CONFLICT);
    return { found: true, response: stored.response };
}

const sameDay = (a: Date | null, b: Date | null): boolean => (a === null || b === null ? a === b : a.getTime() === b.getTime());

/**
 * One idempotent tracking command. Order: grants, scope, PO lock, replay under the current grants, then the
 * command's own lifecycle, ownership, revision and quantity checks, and the single journal row.
 */
async function executeCommand<T>(command: Command<T>): Promise<{ result: T; replayed: boolean }> {
    assertWriteAccess(command.actor);
    const categories = readableCategories(command.actor);
    const known = await prisma.purchaseOrder.findFirst({
        where: { slug: command.poSlug, supplier: supplierCategoryWhere(categories) },
        select: { id: true },
    });
    if (!known) throw poNotFound();
    const identity = auditIdentityOf(command.actor);
    return prisma.$transaction(async (tx) => {
        const po = await lockPurchaseOrder(tx, command.poSlug);
        const category = derivePurchaseOrderCategory(supplierFromLockedPo(po));
        if (!categories.includes(category)) throw poNotFound();
        command.authorize?.(category);
        const stored = await findStoredResponse(tx, po.id, command);
        if (stored.found) return { result: command.parse(stored.response), replayed: true };
        const { result, change } = await command.run(tx, po, identity);
        // A save that changes nothing writes no journal row and no revision (BR21, Q8). A replay re-runs the checks.
        if (change === null) return { result, replayed: false };
        await tx.purchaseTrackingChange.create({
            data: {
                po_id: po.id,
                target: change.target,
                target_id: change.target_id,
                operation: change.operation,
                idempotency_key: command.idempotencyKey,
                request_hash: command.hash,
                actor_id: command.actor.id,
                created_by: identity.email,
                act_as_target_email: identity.actAsTargetEmail ?? null,
                reason: change.reason ?? null,
                before: change.before === null ? Prisma.DbNull : toJson(change.before),
                after: toJson(change.after),
                response: toJson(result),
            },
        });
        return { result, replayed: false };
    }, { timeout: 15_000 });
}

type LockedPo = Awaited<ReturnType<typeof lockPurchaseOrder>>;

/** Active PO: edit. Completed PO: correction with a reason. Anything else (cancelled, unissued): rejected. */
const assertEditable = (po: LockedPo, input: { allowCompleted: boolean; reason: string | undefined }): void => {
    if (isActiveStatus(po.status)) return;
    if (po.status === "RECEIVED" && input.allowCompleted) {
        if (!input.reason) throw reasonRequired("Catatan wajib diisi untuk koreksi PO Tracking yang sudah selesai");
        return;
    }
    throw notEditable();
};

// ─── Production ──────────────────────────────────────────────────────────────
// The three commands run inside executeCommand, which owns the single prisma.$transaction. The private run*
// functions hold the work; the exported functions at the end of the file delegate to them.
const runSetProduction = async (
    poSlug: string,
    poItemSlug: string,
    body: RequestPurchaseTrackingProductionDTO,
    actor: Actor,
): Promise<ProductionResult> => {
    const reason = body.reason?.trim() || undefined;
    const data = {
        stage: body.stage,
        planned_start_date: dayOrNull(body.planned_start_date),
        planned_finish_date: dayOrNull(body.planned_finish_date),
        actual_start_date: dayOrNull(body.actual_start_date),
        actual_finish_date: dayOrNull(body.actual_finish_date),
        blocker_note: body.blocker_note?.trim() || null,
    };
    const outcome = await executeCommand<ResponsePurchaseTrackingProductionDTO>({
        poSlug,
        actor,
        idempotencyKey: body.idempotency_key,
        hash: hashRequest({
            action: "PRODUCTION_SET", po_slug: poSlug, po_item_slug: poItemSlug, expected_revision: body.expected_revision,
            stage: body.stage, planned_start_date: body.planned_start_date ?? null, planned_finish_date: body.planned_finish_date ?? null,
            actual_start_date: body.actual_start_date ?? null, actual_finish_date: body.actual_finish_date ?? null,
            blocker_note: data.blocker_note, reason: reason ?? null,
        }),
        parse: (stored) => ResponsePurchaseTrackingProductionSchema.parse(stored),
        run: async (tx, po, identity) => {
            if (!isActiveStatus(po.status) && po.status !== "RECEIVED") throw notEditable();
            const item = await tx.purchaseOrderItem.findFirst({ where: { slug: poItemSlug, po_id: po.id }, select: { id: true, slug: true } });
            if (!item) throw new NotFoundError("Item PO tidak ditemukan pada PO ini");
            const existing = await tx.purchaseTrackingProduction.findUnique({ where: { po_item_id: item.id } });
            if (po.status === "RECEIVED") {
                // A completed PO permits correction of existing progress only (BR20, flow.md): a first record is a new entry.
                if (!existing) throw notEditable();
                if (!reason) throw reasonRequired("Catatan wajib diisi untuk koreksi PO Tracking yang sudah selesai");
            }
            if (body.expected_revision !== (existing?.revision ?? 0)) throw staleRevision();
            if (
                existing &&
                existing.stage === data.stage &&
                existing.blocker_note === data.blocker_note &&
                sameDay(existing.planned_start_date, data.planned_start_date) &&
                sameDay(existing.planned_finish_date, data.planned_finish_date) &&
                sameDay(existing.actual_start_date, data.actual_start_date) &&
                sameDay(existing.actual_finish_date, data.actual_finish_date)
            ) {
                return { result: toProduction(item.slug, existing), change: null };
            }
            const row = existing
                ? await tx.purchaseTrackingProduction.update({
                    where: { id: existing.id },
                    data: { ...data, revision: existing.revision + 1, updated_by: identity.email },
                })
                : await tx.purchaseTrackingProduction.create({
                    data: { ...data, po_id: po.id, po_item_id: item.id, created_by: identity.email, updated_by: identity.email },
                });
            const result = toProduction(item.slug, row);
            return {
                result,
                change: {
                    target: "PRODUCTION",
                    target_id: row.id,
                    operation: "SET",
                    reason,
                    before: existing ? productionSnapshot(existing, item.slug) : null,
                    after: productionSnapshot(row, item.slug),
                },
            };
        },
    });
    return { production: outcome.result, replayed: outcome.replayed };
};

// ─── Shipments ───────────────────────────────────────────────────────────────
type ResolvedItem = { id: string; slug: string };

/** The PO Items of the request. An item outside the PO is a child outside the PO: 404 (AC12). */
const resolveItems = async (tx: Prisma.TransactionClient, poId: string, slugs: readonly string[]): Promise<ResolvedItem[]> => {
    if (slugs.length === 0) return [];
    const items = await tx.purchaseOrderItem.findMany({
        where: { po_id: poId, slug: { in: [...slugs] } },
        select: { id: true, slug: true },
    });
    if (items.length !== new Set(slugs).size) throw new NotFoundError("Item PO tidak ditemukan pada PO ini");
    return items;
};

/**
 * Shippable quantity rule (BR31). A quantity above the shippable quantity of its PO Item is refused at
 * `items.<n>.quantity`, every offending row in one 422. `previous` (PATCH only, by PO Item slug) holds the quantities of
 * the edited shipment: a kept or lowered quantity passes, so a shipment saved before BR31 stays editable (AC47). Runs
 * under the PO lock of the command, so two writers cannot spend one room (D14, S10). No reason allows an excess.
 */
const assertShippable = async (
    tx: Prisma.TransactionClient,
    input: {
        poId: string;
        items: readonly ResolvedItem[];
        requested: ReadonlyArray<{ po_item_slug: string; quantity: number }>;
        excludeShipmentId: string | null;
        previous?: ReadonlyMap<string, Prisma.Decimal>;
    },
): Promise<void> => {
    if (input.requested.length === 0) return;
    const idBySlug = new Map(input.items.map((item) => [item.slug, item.id]));
    const itemIds = [...idBySlug.values()];
    const coverage = new Map((await loadSupplierCoverageForItems(tx, itemIds)).map((row) => [row.po_item_id, row]));
    const others = new Map(
        (await loadOpenShippedByItem(tx, { poIds: [input.poId], itemIds, excludeShipmentId: input.excludeShipmentId })).map((row) => [row.po_item_id, row.quantity]),
    );
    const details = input.requested.flatMap((row, index) => {
        const id = idBySlug.get(row.po_item_slug);
        const quantity = new Prisma.Decimal(row.quantity);
        const before = input.previous?.get(row.po_item_slug);
        if (!id || (before && !quantity.greaterThan(before))) return [];
        const shippable = shippableQty(coverage.get(id), others.get(id));
        return quantity.greaterThan(shippable)
            ? [{ code: "custom", path: ["items", index, "quantity"], message: `Kuantitas melebihi sisa yang dapat dikirim (${toQty(shippable)})` }]
            : [];
    });
    if (details.length > 0) throw new ValidationError("Validasi gagal", details, 422);
};

const allocationMap = (items: readonly ResolvedItem[], requested: ReadonlyArray<{ po_item_slug: string; quantity: number }>): Map<string, Prisma.Decimal> =>
    new Map(requested.flatMap((row) => {
        const item = items.find((candidate) => candidate.slug === row.po_item_slug);
        return item ? [[item.id, new Prisma.Decimal(row.quantity)] as const] : [];
    }));

const canonicalItems = (items: ReadonlyArray<{ po_item_slug: string; quantity: number }> | undefined) =>
    items ? [...items].map((row) => ({ po_item_slug: row.po_item_slug, quantity: row.quantity })).sort((a, b) => a.po_item_slug.localeCompare(b.po_item_slug)) : null;

const runCreateShipment = async (
    poSlug: string,
    body: RequestPurchaseTrackingShipmentCreateDTO,
    actor: Actor,
    now: Date = new Date(),
): Promise<ShipmentResult> => {
    const reason = body.reason?.trim() || undefined;
    const transport = body.transport_method.trim();
    const reference = body.reference?.trim() || null;
    const outcome = await executeCommand<ResponsePurchaseTrackingShipmentDTO>({
        poSlug,
        actor,
        idempotencyKey: body.idempotency_key,
        hash: hashRequest({
            action: "SHIPMENT_CREATE", po_slug: poSlug, transport_method: transport, reference, shipped_on: body.shipped_on ?? null,
            eta_date: body.eta_date ?? null, items: canonicalItems(body.items), reason: reason ?? null,
        }),
        parse: (stored) => ResponsePurchaseTrackingShipmentSchema.parse(stored),
        run: async (tx, po, identity) => {
            // New entries need an active PO; a completed PO only corrects existing entries.
            assertEditable(po, { allowCompleted: false, reason });
            const items = await resolveItems(tx, po.id, body.items.map((row) => row.po_item_slug));
            const requested = allocationMap(items, body.items);
            await assertShippable(tx, { poId: po.id, items, requested: body.items, excludeShipmentId: null });
            const header = await tx.purchaseTrackingShipment.create({
                data: {
                    slug: `trk-${crypto.randomUUID()}`,
                    po_id: po.id,
                    transport_method: transport,
                    reference,
                    shipped_on: dayOrNull(body.shipped_on),
                    eta_date: dayOrNull(body.eta_date),
                    created_by: identity.email,
                    updated_by: identity.email,
                },
                select: { id: true },
            });
            await tx.purchaseTrackingShipmentItem.createMany({
                data: items.map((item) => ({ shipment_id: header.id, po_id: po.id, po_item_id: item.id, quantity: requested.get(item.id)! })),
            });
            const created = await tx.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: header.id }, select: { id: true, ...shipmentSelect } });
            const allocations: ShipmentAllocation[] = created.items.map((row) => ({ po_item_slug: row.po_item.slug, quantity: row.quantity }));
            return {
                result: toShipment(po.slug, po.status, created, now),
                change: {
                    target: "SHIPMENT",
                    target_id: created.id,
                    operation: "CREATE",
                    reason,
                    before: null,
                    after: shipmentSnapshot(created, allocations),
                },
            };
        },
    });
    return { shipment: outcome.result, replayed: outcome.replayed };
};

const runUpdateShipment = async (
    poSlug: string,
    shipmentSlug: string,
    body: RequestPurchaseTrackingShipmentUpdateDTO,
    actor: Actor,
    now: Date = new Date(),
): Promise<ShipmentResult> => {
    const reason = body.reason?.trim() || undefined;
    const transport = body.transport_method?.trim();
    const reference = body.reference === undefined ? undefined : body.reference?.trim() || null;
    const outcome = await executeCommand<ResponsePurchaseTrackingShipmentDTO>({
        poSlug,
        actor,
        idempotencyKey: body.idempotency_key,
        hash: hashRequest({
            action: "SHIPMENT_UPDATE", po_slug: poSlug, shipment_slug: shipmentSlug, expected_revision: body.expected_revision,
            transport_method: transport ?? null, reference: reference ?? null, reference_set: reference !== undefined,
            shipped_on: body.shipped_on ?? null, shipped_on_set: body.shipped_on !== undefined,
            eta_date: body.eta_date ?? null, eta_date_set: body.eta_date !== undefined,
            items: canonicalItems(body.items), reason: reason ?? null,
        }),
        parse: (stored) => ResponsePurchaseTrackingShipmentSchema.parse(stored),
        run: async (tx, po, identity) => {
            if (!isActiveStatus(po.status) && po.status !== "RECEIVED") throw notEditable();
            const existing = await tx.purchaseTrackingShipment.findFirst({
                where: { slug: shipmentSlug, po_id: po.id },
                select: { id: true, ...shipmentSelect },
            });
            if (!existing) throw new NotFoundError("Pengiriman tidak ditemukan");
            // The correction reason is asked once the shipment is known to belong to this PO (a child outside it is 404).
            if (po.status === "RECEIVED" && !reason) throw reasonRequired("Catatan wajib diisi untuk koreksi PO Tracking yang sudah selesai");
            if (body.expected_revision !== existing.revision) throw staleRevision();
            // Receipt flow D1: after Tandai Tiba the items, the quantities, and the shipping date are locked.
            if (existing.arrived_on !== null && (body.items !== undefined || body.shipped_on !== undefined)) {
                throw new ConflictError("Pengiriman sudah tiba; item, kuantitas, dan tanggal kirim tidak dapat diubah", SHIPMENT_ALREADY_ARRIVED);
            }

            const shippedOn = body.shipped_on === undefined ? existing.shipped_on : dayOrNull(body.shipped_on);

            const previousAllocations: ShipmentAllocation[] = existing.items.map((row) => ({ po_item_slug: row.po_item.slug, quantity: row.quantity }));
            const requestedItems = body.items ? await resolveItems(tx, po.id, body.items.map((row) => row.po_item_slug)) : null;
            const nextRequested = requestedItems && body.items ? allocationMap(requestedItems, body.items) : null;

            // The items touched by this command: the new set, or the existing set when only dates change.
            const existingItems = await tx.purchaseOrderItem.findMany({
                where: { po_id: po.id, slug: { in: previousAllocations.map((row) => row.po_item_slug) } },
                select: { id: true, slug: true },
            });
            const itemsInScope = new Map<string, ResolvedItem>([...existingItems, ...(requestedItems ?? [])].map((item) => [item.id, item]));
            const bySlug = new Map([...itemsInScope.values()].map((item) => [item.slug, item.id]));
            // BR31: only a raised quantity is checked; dates and a kept or lowered quantity always pass.
            if (body.items) {
                await assertShippable(tx, {
                    poId: po.id,
                    items: requestedItems ?? [],
                    requested: body.items,
                    excludeShipmentId: existing.id,
                    previous: new Map(previousAllocations.map((row) => [row.po_item_slug, row.quantity])),
                });
            }

            const sameAllocations = !nextRequested ||
                (nextRequested.size === previousAllocations.length &&
                    previousAllocations.every((row) => {
                        const id = bySlug.get(row.po_item_slug);
                        const next = id ? nextRequested.get(id) : undefined;
                        return next !== undefined && next.equals(row.quantity);
                    }));
            if (
                sameAllocations &&
                (transport === undefined || transport === existing.transport_method) &&
                (reference === undefined || reference === existing.reference) &&
                sameDay(shippedOn, existing.shipped_on) &&
                (body.eta_date === undefined || sameDay(dayOrNull(body.eta_date), existing.eta_date))
            ) {
                return { result: toShipment(po.slug, po.status, existing, now), change: null };
            }

            const updated = await tx.purchaseTrackingShipment.update({
                where: { id: existing.id },
                data: {
                    ...(transport !== undefined && { transport_method: transport }),
                    ...(reference !== undefined && { reference }),
                    ...(body.shipped_on !== undefined && { shipped_on: shippedOn }),
                    ...(body.eta_date !== undefined && { eta_date: dayOrNull(body.eta_date) }),
                    revision: existing.revision + 1,
                    updated_by: identity.email,
                },
                select: { id: true },
            });
            if (requestedItems && nextRequested) {
                await tx.purchaseTrackingShipmentItem.deleteMany({ where: { shipment_id: existing.id } });
                await tx.purchaseTrackingShipmentItem.createMany({
                    data: requestedItems.map((item) => ({ shipment_id: existing.id, po_id: po.id, po_item_id: item.id, quantity: nextRequested.get(item.id)! })),
                });
            }
            const saved = await tx.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: updated.id }, select: shipmentSelect });
            const allocations: ShipmentAllocation[] = saved.items.map((row) => ({ po_item_slug: row.po_item.slug, quantity: row.quantity }));
            return {
                result: toShipment(po.slug, po.status, saved, now),
                change: {
                    target: "SHIPMENT",
                    target_id: existing.id,
                    operation: "UPDATE",
                    reason,
                    before: shipmentSnapshot(existing, previousAllocations),
                    after: shipmentSnapshot(saved, allocations),
                },
            };
        },
    });
    return { shipment: outcome.result, replayed: outcome.replayed };
};

// ─── Arrival (Tandai Tiba) ───────────────────────────────────────────────────
/** The arrival also needs the PO category receive key and qc:incoming:create (api.md); the route holds the tracking keys. */
const assertArrivalAccess = (actor: Actor, category: PurchaseOrderCategoryDTO): void => {
    if (actor.is_system) return;
    for (const key of [PURCHASE_ORDER_PERMISSIONS[category].receive, PERMISSIONS.qc.incomingCreate]) {
        if (!actor.perms.includes(key)) throw new ForbiddenError(`Permission required: ${key}`);
    }
};

/** The access checks the arrival runs first: tracking write grant, the scoped PO lookup (404), the arrival grants (403). */
const findArrivalPo = async (poSlug: string, actor: Actor) => {
    assertWriteAccess(actor);
    const known = await prisma.purchaseOrder.findFirst({
        where: { slug: poSlug, supplier: supplierCategoryWhere(readableCategories(actor)) },
        select: { id: true, status: true, supplier: { select: { source: true, is_fragrance: true } } },
    });
    if (!known) throw poNotFound();
    assertArrivalAccess(actor, derivePurchaseOrderCategory(known.supplier));
    return known;
};

/**
 * Early access answer for the arrival route (RW-SF2): the controller calls it before the multipart body is parsed, so a
 * caller without access never makes the server buffer the body. The command repeats the checks and stays the authority.
 */
export const assertArrivalAllowed = async (poSlug: string, actor: Actor): Promise<void> => {
    await findArrivalPo(poSlug, actor);
};

/**
 * One transaction (PO lock, then the shipment lock, then the new incoming; N2): sets `arrived_on`, sets `shipped_on`
 * when empty (BR13), creates the QC incoming from the shipment items through the QC primitive (BR2, BR9), and writes
 * the change row. The quantities come from the shipment; a quantity above the arrival room answers 422 (BR5, AC6).
 */
const parseArrival = (stored: unknown): ResponsePurchaseTrackingArrivalDTO => ({ ...ResponsePurchaseTrackingArrivalSchema.parse(stored), replayed: true });

/**
 * The arrival with its files (BR2, BR9, plan N9, review r2). Order of work: counts and sizes; permission and PO category;
 * read and hash the files; the Redis lock of the actor and key (RW-SF3: a parallel identical request waits and answers
 * with the replay); replay lookup (S11: a retry after a success answers before any state guard and stores nothing);
 * the unlocked shipment read (arrived, revision); store the objects; the transaction, which checks replay, arrived, and
 * revision again under the locks. Every failure after the store deletes the stored objects, also a replay found inside
 * the transaction. The delete is best effort: a failed delete is logged and never changes the answer.
 */
const runArriveShipment = async (
    poSlug: string,
    shipmentSlug: string,
    body: RequestPurchaseTrackingArrivalDTO,
    actor: Actor,
    files: ArrivalFilesInput,
): Promise<ArrivalResult> => {
    const sjNumber = body.sj_number?.trim() || null;
    const notes = body.notes?.trim() || undefined;
    const entries = checkArrivalFiles(files);

    const known = await findArrivalPo(poSlug, actor);

    const read = await readArrivalFiles(entries);
    const hash = hashRequest({
        action: "SHIPMENT_ARRIVE", po_slug: poSlug, shipment_slug: shipmentSlug, expected_revision: body.expected_revision,
        arrived_on: body.arrived_on, destination_warehouse_slug: body.destination_warehouse_slug, destinations: destinationsOf(body),
        sj_number: sjNumber, sj_date: body.sj_date, notes: notes ?? null, files: arrivalFilesHash(read),
    });
    const lookup = async (): Promise<ArrivalResult | undefined> => {
        const replay = await findStoredResponse(prisma, known.id, { actor, idempotencyKey: body.idempotency_key, hash });
        return replay.found ? { arrival: parseArrival(replay.response), replayed: true } : undefined;
    };
    // RW-SF3: identical parallel requests take turns; a loser answers with the replay of the first and stores nothing.
    return withArrivalLock(arrivalLockKey(known.id, actor.id, body.idempotency_key), {
        settled: lookup,
        timeout: () => new ConflictError("Permintaan yang sama sedang diproses. Tunggu sebentar lalu coba lagi", ARRIVAL_IN_PROGRESS),
        run: async () => {
            const replayed = await lookup();
            if (replayed) return replayed;
            return storeAndArrive(known, poSlug, shipmentSlug, body, actor, { hash, sjNumber, notes, read });
        },
    });
};

type KnownArrivalPo = Awaited<ReturnType<typeof findArrivalPo>>;

// The destinations of the request for the replay hash, sorted by item, so the order of the items does not change the hash (S11).
const destinationsOf = (body: RequestPurchaseTrackingArrivalDTO) =>
    (body.items ?? [])
        .map((row) => ({ po_item_slug: row.po_item_slug, destination_warehouse_slug: row.destination_warehouse_slug }))
        .sort((a, b) => a.po_item_slug.localeCompare(b.po_item_slug));

const storeAndArrive = async (
    known: KnownArrivalPo,
    poSlug: string,
    shipmentSlug: string,
    body: RequestPurchaseTrackingArrivalDTO,
    actor: Actor,
    input: { hash: string; sjNumber: string | null; notes: string | undefined; read: Awaited<ReturnType<typeof readArrivalFiles>> },
): Promise<ArrivalResult> => {
    const { hash, sjNumber, notes, read } = input;
    // The unlocked read keeps a closed PO, a missing, arrived, or changed shipment away from storage. The checks under the
    // shipment lock in `run` stay the authority (D12, D14).
    if (!isActiveStatus(known.status)) throw notEditable();
    const current = await prisma.purchaseTrackingShipment.findFirst({ where: { slug: shipmentSlug, po_id: known.id }, select: { arrived_on: true, revision: true } });
    if (!current) throw new NotFoundError("Pengiriman tidak ditemukan");
    if (current.arrived_on !== null) throw new ConflictError("Pengiriman ini sudah ditandai tiba", SHIPMENT_ALREADY_ARRIVED);
    if (body.expected_revision !== current.revision) throw staleRevision();

    const incomingId = crypto.randomUUID();
    const storedFiles = await storeArrivalFiles(incomingId, read);
    let outcome: Awaited<ReturnType<typeof executeCommand<ResponsePurchaseTrackingArrivalDTO>>>;
    try {
        outcome = await executeArrival(poSlug, shipmentSlug, body, actor, { hash, sjNumber, notes, incomingId, storedFiles });
    } catch (error) {
        await discardArrivalObjects(storedFiles.map((item) => item.key));
        throw error;
    }
    if (outcome.replayed) await discardArrivalObjects(storedFiles.map((item) => item.key));
    return { arrival: outcome.result, replayed: outcome.replayed };
};

type ArrivalRun = { hash: string; sjNumber: string | null; notes: string | undefined; incomingId: string; storedFiles: readonly StoredArrivalFile[] };

const executeArrival = (poSlug: string, shipmentSlug: string, body: RequestPurchaseTrackingArrivalDTO, actor: Actor, input: ArrivalRun) => {
    const { sjNumber, notes } = input;
    return executeCommand<ResponsePurchaseTrackingArrivalDTO>({
        poSlug,
        actor,
        idempotencyKey: body.idempotency_key,
        hash: input.hash,
        authorize: (category) => assertArrivalAccess(actor, category),
        parse: parseArrival,
        run: async (tx, po, identity) => {
            if (!isActiveStatus(po.status)) throw notEditable();
            const found = await tx.purchaseTrackingShipment.findFirst({ where: { slug: shipmentSlug, po_id: po.id }, select: { id: true } });
            if (!found) throw new NotFoundError("Pengiriman tidak ditemukan");
            const shipment = await lockArrivalShipment(tx, found.id);
            if (shipment.arrived_on !== null) {
                throw new ConflictError("Pengiriman ini sudah ditandai tiba", SHIPMENT_ALREADY_ARRIVED);
            }
            if (body.expected_revision !== shipment.revision) throw staleRevision();
            const arrivedOn = dayOrNull(body.arrived_on)!;
            if (shipment.shipped_on && arrivedOn < shipment.shipped_on) {
                throw new ValidationError("Tanggal tiba tidak boleh sebelum tanggal konfirmasi pengiriman");
            }

            const before = await tx.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: shipment.id }, select: { id: true, ...shipmentSelect } });
            if (before.items.length === 0) throw new ValidationError("Pengiriman tidak memiliki item");
            const allocations: ShipmentAllocation[] = before.items.map((row) => ({ po_item_slug: row.po_item.slug, quantity: row.quantity }));
            const shippedOnSet = shipment.shipped_on ? null : body.arrived_on;
            const incoming = await createArrivalIncoming(tx, {
                poId: po.id,
                shipment,
                items: allocations.map((row) => ({ po_item_slug: row.po_item_slug, quantity: new Prisma.Decimal(row.quantity) })),
                destination_warehouse_slug: body.destination_warehouse_slug,
                destination_overrides: body.items ?? [],
                sj_number: sjNumber,
                sj_date: body.sj_date ?? null,
                notes,
                shipped_on_set: shippedOnSet,
                actor: { id: actor.id, email: identity.email },
                incomingId: input.incomingId,
                files: input.storedFiles,
            });
            const saved = await tx.purchaseTrackingShipment.update({
                where: { id: shipment.id },
                data: { arrived_on: arrivedOn, ...(shippedOnSet && { shipped_on: arrivedOn }), revision: shipment.revision + 1, updated_by: identity.email },
                select: { id: true, ...shipmentSelect },
            });
            return {
                result: {
                    slug: saved.slug,
                    arrived_on: arrivedOn,
                    shipped_on: saved.shipped_on!,
                    revision: saved.revision,
                    qc_incoming: { slug: incoming.slug, code: incoming.incoming_number, status: incoming.status },
                    replayed: false,
                },
                change: {
                    target: "SHIPMENT",
                    target_id: shipment.id,
                    operation: "UPDATE",
                    before: shipmentSnapshot(before, allocations),
                    after: { ...shipmentSnapshot(saved, allocations), qc_incoming_slug: incoming.slug },
                },
            };
        },
    });
};

/** The files come last: T27 wires the multipart parts of the route to them. */
export const arriveShipment = (
    poSlug: string,
    shipmentSlug: string,
    body: RequestPurchaseTrackingArrivalDTO,
    actor: Actor,
    files: ArrivalFilesInput,
): Promise<ArrivalResult> => runArriveShipment(poSlug, shipmentSlug, body, actor, files);

export const setProduction = (
    poSlug: string,
    poItemSlug: string,
    body: RequestPurchaseTrackingProductionDTO,
    actor: Actor,
): Promise<ProductionResult> => runSetProduction(poSlug, poItemSlug, body, actor);

export const createShipment = (
    poSlug: string,
    body: RequestPurchaseTrackingShipmentCreateDTO,
    actor: Actor,
    now?: Date,
): Promise<ShipmentResult> => runCreateShipment(poSlug, body, actor, now);

export const updateShipment = (
    poSlug: string,
    shipmentSlug: string,
    body: RequestPurchaseTrackingShipmentUpdateDTO,
    actor: Actor,
    now?: Date,
): Promise<ShipmentResult> => runUpdateShipment(poSlug, shipmentSlug, body, actor, now);
