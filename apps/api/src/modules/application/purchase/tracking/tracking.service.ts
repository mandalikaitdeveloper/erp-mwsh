import { Prisma } from "@prisma/client";
import type { PurchaseOrderCategoryDTO } from "@erp/shared/enums";
import prisma from "../../../../config/prisma.js";
import { auditIdentityOf, type AuditIdentity } from "../../../../lib/activity-logger.js";
import { AppError, ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../../../../lib/errors.js";
import { IDEMPOTENCY_CONFLICT_MESSAGE, hashRequest } from "../../../../lib/idempotency.js";
import { listDestinationWarehouseOptions } from "../../qc/incoming/internal/incoming-destination.shared.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import { escapeLike } from "../../../../lib/sql-like.js";
import type { RequestUser } from "../../../../types/index.js";
import {
    PURCHASE_ORDER_PERMISSIONS,
    lockPurchaseOrder,
    purchaseOrderCategoriesForAction,
    supplierCategoryWhere,
    derivePurchaseOrderCategory,
    jakartaDay,
    supplierFromLockedPo,
    addDays,
} from "../internal/purchase-order.shared.js";
import { productionRowItemFields, readProductionItemPage, readProductionItemTotals } from "./production-items.shared.js";
import { lockArrivalShipment, syncShipmentIncoming } from "../../qc/incoming/internal/incoming-arrival.shared.js";
import {
    arrivalFilesHash,
    checkArrivalFiles,
    discardArrivalObjects,
    readArrivalFiles,
    storeArrivalFiles,
    type ArrivalFile,
    type ArrivalFilesInput,
    type StoredArrivalFile,
} from "../../qc/incoming/internal/incoming-arrival-files.shared.js";
import { arrivalLockKey, withArrivalLock } from "../../qc/incoming/internal/incoming-arrival-lock.shared.js";
import { loadSupplierCoverage, loadSupplierCoverageForItems, type SupplierCoverageRow } from "../../../../lib/purchase-coverage/coverage.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { purchaseTrackingArrival } from "@erp/shared/purchase/tracking/tracking-arrival";
import { purchaseTrackingTimeline } from "@erp/shared/purchase/tracking/tracking-timeline";
import {
    PURCHASE_TRACKING_ACTIVE_STATUS,
    PURCHASE_TRACKING_ERROR_CODE,
    PURCHASE_TRACKING_HISTORY_STATUS,
    PURCHASE_TRACKING_STATUS,
    ResponsePurchaseTrackingProductionSchema,
    ResponsePurchaseTrackingRemarkSchema,
    TrackingShipmentSaveResultSchema,
    type QueryPurchaseTrackingChangeDTO,
    type QueryPurchaseTrackingDeliveryDTO,
    type QueryPurchaseTrackingDTO,
    type QueryPurchaseTrackingProductionItemDTO,
    type QueryPurchaseTrackingShipmentDTO,
    type RequestPurchaseTrackingProductionDTO,
    type RequestPurchaseTrackingRemarkDTO,
    type RequestPurchaseTrackingShipmentCreateDTO,
    type RequestPurchaseTrackingShipmentUpdateDTO,
    type ResponsePurchaseTrackingChangeListDTO,
    type ResponsePurchaseTrackingDeliveryDTO,
    type ResponsePurchaseTrackingDeliveryListDTO,
    type ResponsePurchaseTrackingDestinationWarehouseListDTO,
    type ResponsePurchaseTrackingDetailDTO,
    type ResponsePurchaseTrackingListDTO,
    type ResponsePurchaseTrackingProductionDTO,
    type ResponsePurchaseTrackingProductionItemDTO,
    type ResponsePurchaseTrackingProductionItemListDTO,
    type ResponsePurchaseTrackingRemarkDTO,
    type ResponsePurchaseTrackingShipmentDTO,
    type ResponsePurchaseTrackingShipmentListDTO,
    type TrackingShipmentSaveResultDTO,
} from "./tracking.schema.js";
import {
    arrivalRoomBySlug,
    buildDetail,
    buildRow,
    dayOrNull,
    emptyFacts,
    isActiveStatus,
    lineIdentitySelect,
    lineItemFields,
    productionSnapshot,
    shipmentSnapshot,
    shippableQty,
    toChange,
    toProduction,
    toQty,
    trackingCapabilities,
    toSavedShipment,
    toShipment,
    type ShipmentAllocation,
    type TrackingFacts,
    type TrackingShipmentRow,
    type TrackingPoRow,
    type TrackingProductionRow,
    type TrackingRemarkRow,
    toRemark,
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
            ...lineIdentitySelect,
            ordered_qty: true,
            cancelled_qty: true,
        },
    },
} satisfies Prisma.PurchaseOrderSelect;
type PoRecord = Prisma.PurchaseOrderGetPayload<{ select: typeof poSelect }>;

const shipmentSelect = {
    slug: true,
    note: true,
    transport_method: true,
    reference: true,
    shipped_on: true,
    eta_date: true,
    transit_days: true,
    arrived_on: true,
    revision: true,
    created_by: true,
    updated_by: true,
    created_at: true,
    updated_at: true,
    // The arrival incoming (at most one per shipment) comes in the same query (D09).
    // The SJ data, destinations, and active documents of that incoming come in the same query, one per list (D09).
    qc_incoming: {
        select: {
            slug: true,
            incoming_number: true,
            status: true,
            version: true,
            sj_number: true,
            sj_date: true,
            items: {
                select: { destination_kind: true, destination_warehouse: { select: { slug: true, name: true } }, po_item: { select: { slug: true } } },
            },
            attachments: {
                where: { deleted_at: null },
                orderBy: [{ created_at: "asc" }, { id: "asc" }],
                select: { slug: true, original_name: true, document_type: true, size_bytes: true },
            },
        },
    },
    items: {
        orderBy: [{ po_item: { created_at: "asc" } }, { po_item: { slug: "asc" } }],
        select: {
            quantity: true,
            po_item: {
                select: {
                    slug: true,
                    ...lineIdentitySelect,
                    // An old row (the legacy path) keeps its paired FG; an item line has no `rm`.
                    rm: { select: { paired_fg: { select: { slug: true, name: true, deleted_at: true } } } },
                },
            },
        },
    },
} satisfies Prisma.PurchaseTrackingShipmentSelect;

const isTrackedStatus = (status: string): status is TrackingPoRow["status"] =>
    (PURCHASE_TRACKING_STATUS as readonly string[]).includes(status);

const poNotFound = (): NotFoundError => new NotFoundError("Purchase Order tidak ditemukan");

/**
 * BR3: a PO with one old line (`item_id` null) never shows, counts, or changes in PO Tracking until S12. The detail, the
 * shipment reads, and the change journal answer 404 for it. N14 (ARC): the shipment save keeps the old row until S4-2,
 * because it is the legacy entry of the old QC flow (flow.md → Legacy paths kept).
 */
const itemPoOnly: Prisma.PurchaseOrderWhereInput = { items: { none: { item_id: null } } };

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
const findScopedPo = async (db: Db, poSlug: string, actor: Actor, scope: { itemLinesOnly: boolean }): Promise<PoRecord> => {
    const categories = readableCategories(actor);
    const po = await db.purchaseOrder.findFirst({
        where: {
            slug: poSlug,
            status: { in: [...PURCHASE_TRACKING_STATUS] },
            supplier: supplierCategoryWhere(categories),
            ...(scope.itemLinesOnly && itemPoOnly),
        },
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
    latestArrivedOn: Date | null;
    remark: TrackingRemarkRow | null;
    productions: Map<string, TrackingProductionRow>;
    coverage: Map<string, SupplierCoverageRow>;
};
const mutableFacts = (): MutableFacts => ({
    hasShipments: false, shippedByItem: new Map(), openShippedByItem: new Map(), earliestOpenEta: null, hasOpenWithoutEta: false,
    latestArrivedOn: null, remark: null, productions: new Map(), coverage: new Map(),
});

/**
 * Quantity per PO Item of the shipments that have not arrived, planned or confirmed (BR31), without a shipment that
 * has an AWAITING_RECEIPT incoming (shipment-arrival BR13). One grouped query for read and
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
            // BR13: a shipment with an AWAITING_RECEIPT incoming counts in the active incoming quantity, not here.
            shipment: {
                arrived_on: null,
                NOT: { qc_incoming: { is: { status: "AWAITING_RECEIPT" } } },
                ...(where.excludeShipmentId && { id: { not: where.excludeShipmentId } }),
            },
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
    // The latest receive date per PO is the ATA of the list (BR18, BR16).
    const shipmentCounts = await db.purchaseTrackingShipment.groupBy({
        by: ["po_id"], where: { po_id: inPos }, _count: { _all: true }, _max: { arrived_on: true },
    });
    // One grouped row per PO: the earliest ETA of the open shipments and how many have an ETA.
    const open = await db.purchaseTrackingShipment.groupBy({
        by: ["po_id"],
        where: { po_id: inPos, arrived_on: null },
        _min: { eta_date: true },
        _count: { _all: true, eta_date: true },
    });
    const productions = await db.purchaseTrackingProduction.findMany({ where: { po_id: inPos } });
    const remarks = await db.purchaseTrackingPoRemark.findMany({ where: { po_id: inPos } });
    for (const row of remarks) {
        const entry = facts.get(row.po_id);
        if (entry) entry.remark = row;
    }
    for (const row of coverage) facts.get(row.po_id)?.coverage.set(row.po_item_id, row);
    for (const row of shipped) {
        if (row._sum.quantity) facts.get(row.po_id)?.shippedByItem.set(row.po_item_id, row._sum.quantity);
    }
    for (const row of openShipped) facts.get(row.po_id)?.openShippedByItem.set(row.po_item_id, row.quantity);
    for (const row of shipmentCounts) {
        const entry = facts.get(row.po_id);
        if (!entry) continue;
        entry.hasShipments = row._count._all > 0;
        entry.latestArrivedOn = row._max.arrived_on;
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
        ...itemPoOnly,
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

// ─── Production items (PO Tracking, tab Produksi; BR21–BR24) ──────────────────
const dayTextOf = (value: Date | null): string | null => (value ? value.toISOString().slice(0, 10) : null);

/**
 * Outstanding PO items of active PO (shipped − net ordered < 0), the BR21 timeline status of each, and the BR24 totals
 * over every filtered row. The page and the totals share one snapshot, so a total never disagrees with its rows. The
 * category scope applies before the page and the totals (S01, S05, AB4).
 */
export const listProductionItems = async (
    query: QueryPurchaseTrackingProductionItemDTO,
    actor: Actor,
    now: Date = new Date(),
): Promise<ResponsePurchaseTrackingProductionItemListDTO> => {
    const categories = readableCategories(actor);
    const { skip, take } = GetPagination(query.page, query.take);
    const scoped = query.category ? categories.filter((category) => category === query.category) : categories;
    // A valid category filter outside the actor's scope is an empty list, not an error.
    if (scoped.length === 0) {
        return { items: [], total: 0, page: query.page, take, summary: { po_count: 0, item_count: 0, supplier_count: 0, outstanding_by_unit: [] } };
    }
    const filter = { categories: scoped, search: query.search };
    const today = dayTextOf(jakartaDay(now))!;
    return readSnapshot(async (db) => {
        const rows = await readProductionItemPage(db, filter, { skip, take });
        const totals = await readProductionItemTotals(db, filter);
        const items = rows.map((row): ResponsePurchaseTrackingProductionItemDTO => {
            const timeline = purchaseTrackingTimeline({
                start: dayTextOf(row.prod_planned_start_date),
                eta: dayTextOf(row.prod_planned_finish_date),
                ata: dayTextOf(row.prod_actual_finish_date),
                today,
            });
            // BR33: ATA − ETA of the production row; the dates are already in the row (no extra query).
            const finish = purchaseTrackingArrival(dayTextOf(row.prod_planned_finish_date), dayTextOf(row.prod_actual_finish_date));
            return {
                po: {
                    slug: row.po_slug,
                    po_number: row.po_number,
                    po_date: row.po_date,
                    category: derivePurchaseOrderCategory({ is_fragrance: row.supplier_is_fragrance, source: row.supplier_source }),
                    supplier: { slug: row.supplier_slug, name: row.supplier_name },
                },
                po_item_slug: row.item_slug,
                unit: row.unit,
                // BR26: the item fields of the line, as a PO Tracking item has them (BR18); no RM object.
                ...productionRowItemFields(row),
                net_ordered_qty: toQty(new Prisma.Decimal(row.net_qty)),
                shipped_qty: toQty(new Prisma.Decimal(row.shipped_qty)),
                outstanding_qty: toQty(new Prisma.Decimal(row.outstanding_qty)),
                production: row.prod_stage === null ? null : {
                    ...toProduction(row.item_slug, {
                        po_item_id: row.item_slug,
                        stage: row.prod_stage,
                        planned_start_date: row.prod_planned_start_date,
                        planned_finish_date: row.prod_planned_finish_date,
                        actual_start_date: row.prod_actual_start_date,
                        actual_finish_date: row.prod_actual_finish_date,
                        production_days: row.prod_days,
                        check_required: row.prod_check_required ?? false,
                        blocker_note: row.prod_blocker_note,
                        revision: row.prod_revision!,
                        updated_by: row.prod_updated_by!,
                        updated_at: row.prod_updated_at!,
                    }),
                },
                timeline_status: timeline.status,
                days_left: timeline.days_left,
                finish_deviation_days: finish?.days ?? null,
                finish_status: finish?.status ?? null,
                can_edit_production: trackingCapabilities(row.po_status, actor).can_write,
            };
        });
        return {
            items,
            total: totals.item_count,
            page: query.page,
            take,
            summary: {
                po_count: totals.po_count,
                item_count: totals.item_count,
                supplier_count: totals.supplier_count,
                outstanding_by_unit: (totals.by_unit ?? []).map((entry) => ({ unit: entry.unit, qty: new Prisma.Decimal(entry.qty).toFixed() })),
            },
        };
    });
};

// ─── Deliveries (PO Delivery; BR25) ───────────────────────────────────────────
// Both dates are UTC-midnight calendar days, so the division is exact.
const daysBetween = (later: Date, earlier: Date): number => (later.getTime() - earlier.getTime()) / MS_PER_DAY;

/** BR25 status and late days of one shipment. Late days: ATA − ETA with an ATA, today − ETA without; 0 when on time; null without ETA. */
const deliveryFlags = (
    row: { shipped_on: Date | null; eta_date: Date | null; arrived_on: Date | null },
    today: Date,
): Pick<ResponsePurchaseTrackingDeliveryDTO, "status" | "late_days"> => {
    const lateDays = row.eta_date === null ? null : Math.max(0, daysBetween(row.arrived_on ?? today, row.eta_date));
    if (row.arrived_on !== null) return { status: "ARRIVED", late_days: lateDays };
    if (row.shipped_on === null) return { status: "NOT_SHIPPED", late_days: lateDays };
    return { status: lateDays !== null && lateDays > 0 ? "LATE" : "IN_TRANSIT", late_days: lateDays };
};

/**
 * One row per shipment of the PO in the tracking scope. The tab, the search, the page and its count come from one snapshot.
 * The category scope applies before the page and the count (S01, S05, AB4).
 */
export const listDeliveries = async (
    query: QueryPurchaseTrackingDeliveryDTO,
    actor: Actor,
    now: Date = new Date(),
): Promise<ResponsePurchaseTrackingDeliveryListDTO> => {
    const categories = readableCategories(actor);
    const { skip, take } = GetPagination(query.page, query.take);
    const scoped = query.category ? categories.filter((category) => category === query.category) : categories;
    // A valid category filter outside the actor's scope is an empty list, not an error.
    if (scoped.length === 0) return { items: [], total: 0, page: query.page, take };
    const inTransit = query.tab === "in_transit";
    const where: Prisma.PurchaseTrackingShipmentWhereInput = {
        po: { status: { in: [...PURCHASE_TRACKING_STATUS] }, supplier: supplierCategoryWhere(scoped), ...itemPoOnly },
        ...(inTransit &&{ shipped_on: { not: null }, arrived_on: null }),
        // Prisma `contains` does not escape `%` and `_`: the term is escaped so it matches as plain text.
        ...(query.search && {
            OR: [
                { reference: { contains: escapeLike(query.search), mode: "insensitive" } },
                { po: { po_number: { contains: escapeLike(query.search), mode: "insensitive" } } },
            ],
        }),
    };
    const orderBy: Prisma.PurchaseTrackingShipmentOrderByWithRelationInput[] = inTransit
        ? [{ eta_date: { sort: "asc", nulls: "last" } }, { id: "asc" }]
        : [{ created_at: "desc" }, { id: "desc" }];
    const today = jakartaDay(now);
    return readSnapshot(async (db) => {
        const rows = await db.purchaseTrackingShipment.findMany({
            where,
            orderBy,
            skip,
            take,
            select: {
                slug: true, transport_method: true, reference: true, shipped_on: true, eta_date: true, transit_days: true, arrived_on: true,
                po: { select: { slug: true, po_number: true, status: true, supplier: { select: { slug: true, name: true, source: true, is_fragrance: true } } } },
                _count: { select: { items: true } },
            },
        });
        const total = await db.purchaseTrackingShipment.count({ where });
        return {
            items: rows.map((row): ResponsePurchaseTrackingDeliveryDTO => {
                // BR34: ATA − ETA; a stored legacy ETA without transit days counts (no extra query).
                const arrival = purchaseTrackingArrival(dayTextOf(row.eta_date), dayTextOf(row.arrived_on));
                return {
                slug: row.slug,
                transport_method: row.transport_method,
                reference: row.reference,
                shipped_on: row.shipped_on,
                eta_date: row.eta_date,
                transit_days: row.transit_days,
                arrived_on: row.arrived_on,
                po: {
                    slug: row.po.slug,
                    po_number: row.po.po_number,
                    category: derivePurchaseOrderCategory(row.po.supplier),
                    status: row.po.status as ResponsePurchaseTrackingDeliveryDTO["po"]["status"],
                    supplier: { slug: row.po.supplier.slug, name: row.po.supplier.name },
                },
                item_count: row._count.items,
                ...deliveryFlags(row, today),
                arrival_deviation_days: arrival?.days ?? null,
                arrival_status: arrival?.status ?? null,
                };
            }),
            total,
            page: query.page,
            take,
        };
    });
};

// ─── Destination options ─────────────────────────────────────────────────────
// The select of the shipment form destination (BR12, BR13, AC29). The list is shared with the QC lookup (FS01-B1).
export const listDestinationWarehouses = (): Promise<ResponsePurchaseTrackingDestinationWarehouseListDTO> =>
    listDestinationWarehouseOptions(prisma);

// ─── Detail ──────────────────────────────────────────────────────────────────
export const detail = async (poSlug: string, actor: Actor, now: Date = new Date()): Promise<ResponsePurchaseTrackingDetailDTO> => {
    return readSnapshot(async (db) => {
        const po = await findScopedPo(db, poSlug, actor, { itemLinesOnly: true });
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
        const po = await findScopedPo(db, poSlug, actor, { itemLinesOnly: true });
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
        const po = await findScopedPo(db, poSlug, actor, { itemLinesOnly: true });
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
        const po = await findScopedPo(db, poSlug, actor, { itemLinesOnly: true });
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
/** `changed` is true when the save wrote a journal row; the activity log follows it (BE-SEC-03). */
/** The save result may hold old-row lines of the legacy save (N14) until S4-2. */
export type ShipmentResult = { shipment: TrackingShipmentSaveResultDTO; replayed: boolean; changed: boolean };

// Local codes: the shared PURCHASE_TRACKING_ERROR_CODE has no arrival entry yet (the contract lock owns that file).
const ARRIVAL_IN_PROGRESS = "ARRIVAL_IN_PROGRESS";

const staleRevision = (): ConflictError =>
    new ConflictError("Data PO Tracking sudah berubah. Muat ulang lalu coba lagi", PURCHASE_TRACKING_ERROR_CODE.STALE_VERSION);
const notEditable = (): ConflictError =>
    new ConflictError("Status Purchase Order tidak mengizinkan perubahan PO Tracking", PURCHASE_TRACKING_ERROR_CODE.PO_NOT_EDITABLE);
const itemFlowPending = (): ConflictError =>
    new ConflictError("Pengiriman PO item belum bisa disimpan sampai alur QC item tersedia (S4-2).", PURCHASE_TRACKING_ERROR_CODE.QC_ITEM_FLOW_PENDING);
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
    target: "PRODUCTION" | "SHIPMENT" | "REMARK";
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
    /** BR3: the command refuses a PO with an old line (404). The shipment save does not set it (N14). */
    itemLinesOnly?: boolean;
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
async function executeCommand<T>(command: Command<T>): Promise<{ result: T; replayed: boolean; changed: boolean }> {
    assertWriteAccess(command.actor);
    const categories = readableCategories(command.actor);
    const known = await prisma.purchaseOrder.findFirst({
        where: { slug: command.poSlug, supplier: supplierCategoryWhere(categories), ...(command.itemLinesOnly && itemPoOnly) },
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
        if (stored.found) return { result: command.parse(stored.response), replayed: true, changed: false };
        const { result, change } = await command.run(tx, po, identity);
        // A save that changes nothing writes no journal row and no revision (BR21, Q8). A replay re-runs the checks.
        if (change === null) return { result, replayed: false, changed: false };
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
        return { result, replayed: false, changed: true };
    }, { timeout: 15_000 });
}

type LockedPo = Awaited<ReturnType<typeof lockPurchaseOrder>>;

/** Active PO: edit. Completed PO: correction with a reason. Anything else (cancelled, unissued): rejected. */
const assertEditable = (po: Pick<LockedPo, "status">, input: { allowCompleted: boolean; reason: string | undefined }): void => {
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
    now: Date = new Date(),
): Promise<ProductionResult> => {
    const reason = body.reason?.trim() || undefined;
    const today = jakartaDay(now);
    const days = body.production_days ?? null;
    const blockerNote = body.blocker_note?.trim() || null;
    const outcome = await executeCommand<ResponsePurchaseTrackingProductionDTO>({
        poSlug,
        itemLinesOnly: true,
        actor,
        idempotencyKey: body.idempotency_key,
        hash: hashRequest({
            action: "PRODUCTION_SET", po_slug: poSlug, po_item_slug: poItemSlug, expected_revision: body.expected_revision,
            stage: body.stage, production_days: days, finished: body.finished ?? null,
            blocker_note: blockerNote, reason: reason ?? null,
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
            // BR35: the system sets the start, the actual start, and the ATA. The start is set once: a stored start stays,
            // an empty one becomes today when the days are set (the first save, when no payment started the row).
            const planned_start_date = existing?.planned_start_date ?? (days !== null ? today : null);
            const actual_start_date = existing?.actual_start_date ?? planned_start_date;
            // BR17: the server owns the finish. BR19: a row from before the release (days null) keeps its stored finish.
            const keepsLegacyFinish = existing !== null && days === null && existing.production_days === null;
            const planned_finish_date = planned_start_date && days !== null
                ? addDays(planned_start_date, days)
                : keepsLegacyFinish ? existing.planned_finish_date : null;
            // Tandai Selesai (A22): ATA = today and the stage READY_TO_SHIP, kept when the ATA is already set.
            // Batalkan Selesai (A21): the ATA is cleared and the stage returns to IN_PRODUCTION. Absent: unchanged.
            let actual_finish_date = existing?.actual_finish_date ?? null;
            let stage = body.stage;
            if (body.finished === true && actual_finish_date === null) {
                const floor = actual_start_date ?? planned_start_date;
                if (floor !== null && today < floor) {
                    throw fieldRefused([{ path: ["finished"], message: "Tanggal mulai produksi belum tiba" }]);
                }
                actual_finish_date = today;
                stage = "READY_TO_SHIP";
            } else if (body.finished === false) {
                actual_finish_date = null;
                stage = "IN_PRODUCTION";
            }
            const data = { stage, production_days: days, planned_start_date, actual_start_date, actual_finish_date, blocker_note: blockerNote };
            if (
                existing &&
                !existing.check_required &&
                existing.stage === data.stage &&
                existing.blocker_note === data.blocker_note &&
                existing.production_days === data.production_days &&
                sameDay(existing.planned_start_date, data.planned_start_date) &&
                sameDay(existing.planned_finish_date, planned_finish_date) &&
                sameDay(existing.actual_start_date, data.actual_start_date) &&
                sameDay(existing.actual_finish_date, data.actual_finish_date)
            ) {
                return { result: toProduction(item.slug, existing), change: null };
            }
            const row = existing
                ? await tx.purchaseTrackingProduction.update({
                    where: { id: existing.id },
                    data: { ...data, planned_finish_date, check_required: false, revision: existing.revision + 1, updated_by: identity.email },
                })
                : await tx.purchaseTrackingProduction.create({
                    data: { ...data, planned_finish_date, po_id: po.id, po_item_id: item.id, created_by: identity.email, updated_by: identity.email },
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
const resolveItems = async (tx: Prisma.TransactionClient | typeof prisma, poId: string, slugs: readonly string[]): Promise<ResolvedItem[]> => {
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
        /** The quantity of the own incoming per PO Item slug: the coverage counts it as active, so it is added back (BR13). */
        ownIncoming?: ReadonlyMap<string, Prisma.Decimal>;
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
        const shippable = shippableQty(coverage.get(id), others.get(id)).plus(input.ownIncoming?.get(row.po_item_slug) ?? 0);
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

// ─── Shipment save with documents (shipment-arrival T8) ──────────────────────
type ShipmentSaveFields = {
    destination_warehouse_slug?: string | undefined;
    sj_number?: string | null | undefined;
    sj_date?: string | null | undefined;
    items?: ReadonlyArray<{ destination_warehouse_slug?: string | undefined }> | undefined;
};

/** True when the save writes to the incoming: a file, a destination, or SJ data (BR4; an edit of a linked shipment adds to it). */
const touchesIncoming = (body: ShipmentSaveFields, fileCount: number): boolean =>
    fileCount > 0 ||
    body.destination_warehouse_slug !== undefined ||
    body.sj_number !== undefined ||
    body.sj_date !== undefined ||
    (body.items ?? []).some((row) => row.destination_warehouse_slug !== undefined);

const overridesOf = (items: ReadonlyArray<{ po_item_slug: string; destination_warehouse_slug?: string | undefined }>) =>
    items.flatMap((row) => (row.destination_warehouse_slug === undefined ? [] : [{ po_item_slug: row.po_item_slug, destination_warehouse_slug: row.destination_warehouse_slug }]));

const fieldRefused = (fields: ReadonlyArray<{ path: string[]; message: string }>): ValidationError =>
    new ValidationError("Validasi gagal", fields.map((field) => ({ code: "custom", ...field })), 422);

type TransitState = { shipped_on: Date | null; eta_date: Date | null; transit_days: number | null };
const MS_PER_DAY = 86_400_000;
const NO_SHIP_DATE_FOR_DAYS = "Isi Tanggal Kirim terlebih dahulu.";

/**
 * BR26 matrix (flow.md → Shipment save with transit days). "Effective" is the body value when the body has the field,
 * else the stored value. Days need a ship date (422 at `transit_days`). Both set: ETA = ship date + days. Otherwise the
 * ETA is emptied when the body clears the days or the ship date, and else keeps its stored value (BR27, a row from
 * before the release). A sent `eta_date` is never read (plan N1).
 */
const resolveTransit = (stored: TransitState, body: { shipped_on?: string | null | undefined; transit_days?: number | null | undefined }): TransitState => {
    const shipped_on = body.shipped_on === undefined ? stored.shipped_on : dayOrNull(body.shipped_on);
    const transit_days = body.transit_days === undefined ? stored.transit_days : body.transit_days;
    if (transit_days !== null && shipped_on === null) throw fieldRefused([{ path: ["transit_days"], message: NO_SHIP_DATE_FOR_DAYS }]);
    if (shipped_on !== null && transit_days !== null) {
        return { shipped_on, transit_days, eta_date: new Date(shipped_on.getTime() + transit_days * MS_PER_DAY) };
    }
    const cleared = body.transit_days === null || body.shipped_on === null;
    return { shipped_on, transit_days, eta_date: cleared ? null : stored.eta_date };
};
const NO_TRANSIT: TransitState = { shipped_on: null, eta_date: null, transit_days: null };

/**
 * BR36 (S3-C): every shipment save leaves at least one active document and a destination warehouse, so every shipment
 * reaches QC Incoming. `documents` is the count of active documents the save leaves (kept + added). The ship date is no
 * longer asked: the system sets it (BR35), and a legacy shipment without one keeps it empty.
 */
const NO_DOCUMENT_MESSAGE = "Lampirkan minimal 1 dokumen untuk dikirim ke QC.";
const assertDocumentFields = (input: { documents: number; destination: string | undefined }): void => {
    const fields = [
        ...(input.documents < 1 ? [{ path: ["documents"], message: NO_DOCUMENT_MESSAGE }] : []),
        ...(input.destination === undefined ? [{ path: ["destination_warehouse_slug"], message: "Gudang tujuan wajib diisi" }] : []),
    ];
    if (fields.length > 0) throw fieldRefused(fields);
};

/**
 * BR37 (S3-C): a shipment carries only PO items whose production is finished (`actual_finish_date` set). Only an item that
 * is new in the shipment or whose quantity rises is checked (`previous`, by PO item slug, holds the stored quantities), so a
 * shipment saved before this rule stays editable. Every offending row is listed in one 422, at `items.<i>.quantity`.
 */
const assertProductionFinished = async (
    tx: Prisma.TransactionClient | typeof prisma,
    input: {
        items: readonly ResolvedItem[];
        requested: ReadonlyArray<{ po_item_slug: string; quantity: number }>;
        previous?: ReadonlyMap<string, Prisma.Decimal>;
    },
): Promise<void> => {
    const idBySlug = new Map(input.items.map((item) => [item.slug, item.id]));
    const checked = input.requested.flatMap((row, index) => {
        const before = input.previous?.get(row.po_item_slug);
        return before && !new Prisma.Decimal(row.quantity).greaterThan(before) ? [] : [{ index, id: idBySlug.get(row.po_item_slug) }];
    });
    if (checked.length === 0) return;
    const finished = new Set((await tx.purchaseTrackingProduction.findMany({
        where: { po_item_id: { in: checked.flatMap((row) => (row.id ? [row.id] : [])) }, actual_finish_date: { not: null } },
        select: { po_item_id: true },
    })).map((row) => row.po_item_id));
    const details = checked.flatMap((row) =>
        row.id && finished.has(row.id) ? [] : [{ code: "custom", path: ["items", row.index, "quantity"], message: "Produksi item ini belum selesai." }]);
    if (details.length > 0) throw new ValidationError("Validasi gagal", details, 422);
};

/**
 * Before any byte is read (X1, S01): file counts and sizes (422 for the count, AC4), the tracking keys, the scoped PO
 * (404), and the incoming grants (qc:incoming:create and the PO category receive key, BR4). Only then the files are read
 * and hashed. The command repeats the grants under the lock and stays the authority.
 */
const prepareShipmentFiles = async (
    poSlug: string,
    shipmentSlug: string | null,
    body: ShipmentSaveFields,
    actor: Actor,
    files: ArrivalFilesInput | undefined,
) => {
    assertWriteAccess(actor);
    const input = files ?? { sj_files: [] };
    let entries: ReturnType<typeof checkArrivalFiles>;
    try {
        entries = checkArrivalFiles(input, { allowEmpty: true });
    } catch (error) {
        if (error instanceof AppError && error.code === "DOCUMENT_LIMIT_REACHED") {
            throw new ValidationError(error.message, [{ path: ["documents"], message: error.message }], 422, error.code);
        }
        throw error;
    }
    const known = await prisma.purchaseOrder.findFirst({
        where: { slug: poSlug, supplier: supplierCategoryWhere(readableCategories(actor)) },
        select: { id: true, supplier: { select: { source: true, is_fragrance: true } }, items: { where: { item_id: { not: null } }, take: 1, select: { id: true } } },
    });
    if (!known) throw poNotFound();
    const direct = touchesIncoming(body, entries.length);
    const linked = !direct && shipmentSlug !== null
        ? await prisma.qCIncoming.findFirst({ where: { po_id: known.id, tracking_shipment: { slug: shipmentSlug } }, select: { id: true } })
        : null;
    if (direct || linked) assertArrivalAccess(actor, derivePurchaseOrderCategory(known.supplier));
    // BR22 (S4-1): a save that creates or changes the QC incoming of a PO with item lines waits for S4-2. It runs before the
    // termin-tracking document checks and before any object is stored: the files below are read and hashed, never stored.
    if (direct && known.items.length > 0) throw itemFlowPending();
    return { known, read: await readArrivalFiles(entries) };
};

type SaveCommandInput = { stored: readonly StoredArrivalFile[]; incomingId: string };

/**
 * The store and the transaction of one shipment save. Without files it is the plain command. With files: the Redis lock
 * of the actor and key, the replay lookup (S11), the pre-check, the object store, the command, and the delete of the stored objects after
 * any refusal or a replay found inside the transaction (best effort, plan N9).
 */
const executeShipmentSave = async (input: {
    known: { id: string };
    actor: Actor;
    idempotencyKey: string;
    hash: string;
    read: readonly ArrivalFile[];
    /** Refuses, without locks, what the current state already refuses; the transaction repeats every check (BE-SEC-02). */
    precheck: () => Promise<void>;
    command: (files: SaveCommandInput) => Command<TrackingShipmentSaveResultDTO>;
}): Promise<{ result: TrackingShipmentSaveResultDTO; replayed: boolean; changed: boolean }> => {
    const incomingId = crypto.randomUUID();
    if (input.read.length === 0) return executeCommand(input.command({ stored: [], incomingId }));
    const lookup = async () => {
        const replay = await findStoredResponse(prisma, input.known.id, { actor: input.actor, idempotencyKey: input.idempotencyKey, hash: input.hash });
        return replay.found ? { result: TrackingShipmentSaveResultSchema.parse(replay.response), replayed: true, changed: false } : undefined;
    };
    return withArrivalLock(arrivalLockKey(input.known.id, input.actor.id, input.idempotencyKey), {
        settled: lookup,
        timeout: () => new ConflictError("Permintaan yang sama sedang diproses. Tunggu sebentar lalu coba lagi", ARRIVAL_IN_PROGRESS),
        run: async () => {
            const replayed = await lookup();
            if (replayed) return replayed;
            // No object is stored for a save that the state already refuses (BE-SEC-02, S22).
            await input.precheck();
            const stored = await storeArrivalFiles(incomingId, input.read);
            try {
                const outcome = await executeCommand(input.command({ stored, incomingId }));
                if (outcome.replayed) await discardArrivalObjects(stored.map((item) => item.key));
                return outcome;
            } catch (error) {
                await discardArrivalObjects(stored.map((item) => item.key));
                throw error;
            }
        },
    });
};

/** The destinations of the request for the replay hash, sorted by item, so the order of the items does not change the hash (S11). */
const itemDestinationsOf = (items: ReadonlyArray<{ po_item_slug: string; destination_warehouse_slug?: string | undefined }> | undefined) =>
    items
        ? [...items].map((row) => ({ po_item_slug: row.po_item_slug, destination_warehouse_slug: row.destination_warehouse_slug ?? null }))
            .sort((a, b) => a.po_item_slug.localeCompare(b.po_item_slug))
        : null;

const trimmedOrNull = (value: string | null | undefined): string | null | undefined => (value === undefined ? undefined : value?.trim() || null);

/** The incoming of a shipment as the edit reads it under the PO and shipment locks (the sync locks the row itself). */
const loadIncomingState = async (tx: Prisma.TransactionClient | typeof prisma, shipmentId: string) => {
    const row = await tx.qCIncoming.findUnique({
        where: { tracking_shipment_id: shipmentId },
        select: {
            id: true,
            status: true,
            sj_number: true,
            sj_date: true,
            items: {
                select: {
                    sj_qty: true,
                    destination_kind: true,
                    po_item: { select: { slug: true } },
                    destination_warehouse: { select: { slug: true } },
                },
            },
            _count: { select: { attachments: { where: { deleted_at: null } } } },
        },
    });
    if (!row) return null;
    // The incoming of a shipment save is a legacy-flow row (BR22): every item names its PO item.
    const items = row.items.flatMap(({ po_item, ...item }) => (po_item === null ? [] : [{ ...item, po_item }]));
    const warehouseOf = new Map(items.map((item) => [item.po_item.slug, item.destination_warehouse?.slug]));
    return {
        id: row.id,
        status: row.status,
        sj_number: row.sj_number,
        sj_date: row.sj_date,
        documents: row._count.attachments,
        // The shipment default: the warehouse of the RM items. A Kertas Tester item keeps its own FG warehouse (BR13).
        defaultDestination: items.find((item) => item.destination_kind === "RM")?.destination_warehouse?.slug,
        warehouseOf,
        fgOverrides: items.flatMap((item) =>
            item.destination_kind === "FG" && item.destination_warehouse ? [{ po_item_slug: item.po_item.slug, destination_warehouse_slug: item.destination_warehouse.slug }] : []),
        quantityOf: new Map(items.map((item) => [item.po_item.slug, item.sj_qty])),
    };
};

const runCreateShipment = async (
    poSlug: string,
    body: RequestPurchaseTrackingShipmentCreateDTO,
    actor: Actor,
    now: Date = new Date(),
    files?: ArrivalFilesInput,
): Promise<ShipmentResult> => {
    const note = body.note?.trim() || undefined;
    const transport = body.transport_method.trim();
    const reference = body.reference?.trim() || null;
    const sjNumber = trimmedOrNull(body.sj_number) ?? null;
    const { known, read } = await prepareShipmentFiles(poSlug, null, body, actor, files);
    const direct = touchesIncoming(body, read.length);
    // BR35: the ship date is the day the shipment is created (Asia/Jakarta). A document needs a ship date: a create always has one.
    const shippedToday = jakartaDay(now);
    const hash = hashRequest({
        action: "SHIPMENT_CREATE", po_slug: poSlug, transport_method: transport, reference,
        transit_days: body.transit_days ?? null, items: canonicalItems(body.items), note: note ?? null,
        sj_number: sjNumber, sj_date: body.sj_date ?? null, destination_warehouse_slug: body.destination_warehouse_slug ?? null,
        destinations: itemDestinationsOf(body.items), files: arrivalFilesHash(read),
    });
    const outcome = await executeShipmentSave({
        known, actor, idempotencyKey: body.idempotency_key, hash, read,
        // The files exist here, so the transaction runs the same two checks with `stored.length > 0`.
        precheck: async () => {
            const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: known.id }, select: { status: true } });
            assertEditable(po, { allowCompleted: false, reason: note });
            resolveTransit(NO_TRANSIT, { shipped_on: dayTextOf(shippedToday), transit_days: body.transit_days });
            assertDocumentFields({ documents: read.length, destination: body.destination_warehouse_slug });
            // BR37 runs before any file is stored: a refused save uploads nothing. The transaction repeats it under the lock.
            await assertProductionFinished(prisma, { items: await resolveItems(prisma, known.id, body.items.map((row) => row.po_item_slug)), requested: body.items });
        },
        command: ({ stored, incomingId }) => ({
            poSlug,
            actor,
            idempotencyKey: body.idempotency_key,
            hash,
            authorize: (category) => { if (direct) assertArrivalAccess(actor, category); },
            parse: (value) => TrackingShipmentSaveResultSchema.parse(value),
            run: async (tx, po, identity) => {
                // New entries need an active PO; a completed PO only corrects existing entries.
                assertEditable(po, { allowCompleted: false, reason: note });
                const transit = resolveTransit(NO_TRANSIT, { shipped_on: dayTextOf(shippedToday), transit_days: body.transit_days });
                // BR36: every shipment leaves with a document and a destination. BR37: only finished items ship.
                assertDocumentFields({ documents: stored.length, destination: body.destination_warehouse_slug });
                const items = await resolveItems(tx, po.id, body.items.map((row) => row.po_item_slug));
                await assertProductionFinished(tx, { items, requested: body.items });
                const requested = allocationMap(items, body.items);
                await assertShippable(tx, { poId: po.id, items, requested: body.items, excludeShipmentId: null });
                const header = await tx.purchaseTrackingShipment.create({
                    data: {
                        slug: `trk-${crypto.randomUUID()}`,
                        po_id: po.id,
                        transport_method: transport,
                        reference,
                        shipped_on: transit.shipped_on,
                        eta_date: transit.eta_date,
                        transit_days: transit.transit_days,
                        note: note ?? null,
                        created_by: identity.email,
                        updated_by: identity.email,
                    },
                    select: { id: true, slug: true },
                });
                await tx.purchaseTrackingShipmentItem.createMany({
                    data: items.map((item) => ({ shipment_id: header.id, po_id: po.id, po_item_id: item.id, quantity: requested.get(item.id)! })),
                });
                // The shipment row is new and locked by this transaction; the incoming is created last (N3).
                const sync = await syncShipmentIncoming(tx, {
                    poId: po.id,
                    shipment: { id: header.id, slug: header.slug, reference },
                    items: body.items.map((row) => ({ po_item_slug: row.po_item_slug, quantity: new Prisma.Decimal(row.quantity) })),
                    destination_warehouse_slug: body.destination_warehouse_slug!,
                    destination_overrides: overridesOf(body.items),
                    sj_number: sjNumber,
                    sj_date: body.sj_date ?? null,
                    shipped_on_set: null,
                    actor: { id: actor.id, email: identity.email },
                    incomingId,
                    files: stored,
                });
                const created = await tx.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: header.id }, select: { id: true, ...shipmentSelect } });
                const allocations: ShipmentAllocation[] = created.items.map((row) => ({ po_item_slug: row.po_item.slug, quantity: row.quantity }));
                return {
                    result: saveResult(po, created, now, sync.created),
                    change: {
                        target: "SHIPMENT",
                        target_id: created.id,
                        operation: "CREATE",
                        reason: note,
                        before: null,
                        after: { ...shipmentSnapshot(created, allocations), qc_incoming_slug: sync.incoming.slug },
                    },
                };
            },
        }),
    });
    return { shipment: outcome.result, replayed: outcome.replayed, changed: outcome.changed };
};

/** The save response: the shipment DTO plus whether this save created the incoming (api.md). */
const saveResult = (po: LockedPo, row: TrackingShipmentRow, now: Date, incomingCreated: boolean): TrackingShipmentSaveResultDTO => ({
    ...toSavedShipment(po.slug, po.status, row, now),
    incoming_created: incomingCreated,
});

const SHIPMENT_ALREADY_RECEIVED = "SHIPMENT_ALREADY_RECEIVED";
const alreadyReceived = (): ConflictError =>
    new ConflictError("Pengiriman sudah diterima; item, kuantitas, tanggal, tujuan, data SJ, dan dokumen tidak dapat diubah", SHIPMENT_ALREADY_RECEIVED);

/** BR12: a changed ship date or ETA that was set before needs a note. */
const assertDateChangeNote = (note: string | undefined, changes: { shippedChanged: boolean; shippedBefore: Date | null; etaChanged: boolean; etaBefore: Date | null }): void => {
    if (!note && ((changes.shippedChanged && changes.shippedBefore !== null) || (changes.etaChanged && changes.etaBefore !== null))) {
        throw fieldRefused([{ path: ["note"], message: "Catatan wajib diisi saat tanggal kirim atau ETA berubah" }]);
    }
};

const runUpdateShipment = async (
    poSlug: string,
    shipmentSlug: string,
    body: RequestPurchaseTrackingShipmentUpdateDTO,
    actor: Actor,
    now: Date = new Date(),
    files?: ArrivalFilesInput,
): Promise<ShipmentResult> => {
    const note = body.note?.trim() || undefined;
    const transport = body.transport_method?.trim();
    const reference = body.reference === undefined ? undefined : body.reference?.trim() || null;
    const sjNumber = trimmedOrNull(body.sj_number);
    const { known, read } = await prepareShipmentFiles(poSlug, shipmentSlug, body, actor, files);
    const direct = touchesIncoming(body, read.length);
    const hash = hashRequest({
        action: "SHIPMENT_UPDATE", po_slug: poSlug, shipment_slug: shipmentSlug, expected_revision: body.expected_revision,
        transport_method: transport ?? null, reference: reference ?? null, reference_set: reference !== undefined,
        transit_days: body.transit_days ?? null, transit_days_set: body.transit_days !== undefined,
        items: canonicalItems(body.items), note: note ?? null,
        sj_number: sjNumber ?? null, sj_number_set: sjNumber !== undefined, sj_date: body.sj_date ?? null, sj_date_set: body.sj_date !== undefined,
        destination_warehouse_slug: body.destination_warehouse_slug ?? null, destinations: itemDestinationsOf(body.items), files: arrivalFilesHash(read),
    });
    const outcome = await executeShipmentSave({
        known, actor, idempotencyKey: body.idempotency_key, hash, read,
        // The checks of the transaction that need no lock, in the same order and with the same codes. The files exist
        // here, so a received shipment is always refused and a document is always kept (BE-SEC-02).
        precheck: async () => {
            const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: known.id }, select: { status: true } });
            if (!isActiveStatus(po.status) && po.status !== "RECEIVED") throw notEditable();
            const existing = await prisma.purchaseTrackingShipment.findFirst({
                where: { slug: shipmentSlug, po_id: known.id },
                select: { id: true, revision: true, shipped_on: true, eta_date: true, transit_days: true, arrived_on: true },
            });
            if (!existing) throw new NotFoundError("Pengiriman tidak ditemukan");
            const incoming = await loadIncomingState(prisma, existing.id);
            if (po.status === "RECEIVED" && !note) throw reasonRequired("Catatan wajib diisi untuk koreksi PO Tracking yang sudah selesai");
            if (body.expected_revision !== existing.revision) throw staleRevision();
            if (existing.arrived_on !== null || (incoming !== null && incoming.status !== "AWAITING_RECEIPT")) throw alreadyReceived();
            const { shipped_on: shippedOn, eta_date: etaDate } = resolveTransit(existing, body);
            assertDateChangeNote(note, {
                shippedChanged: !sameDay(shippedOn, existing.shipped_on), shippedBefore: existing.shipped_on,
                etaChanged: !sameDay(etaDate, existing.eta_date), etaBefore: existing.eta_date,
            });
            // The files exist here: the save leaves the kept documents plus these (BR36).
            assertDocumentFields({ documents: (incoming?.documents ?? 0) + read.length, destination: body.destination_warehouse_slug ?? incoming?.defaultDestination });
            // BR37 before any file is stored: only an item that is new or raised is checked against its production.
            if (body.items) {
                const stored = await prisma.purchaseTrackingShipmentItem.findMany({ where: { shipment_id: existing.id }, select: { quantity: true, po_item: { select: { slug: true } } } });
                await assertProductionFinished(prisma, {
                    items: await resolveItems(prisma, known.id, body.items.map((row) => row.po_item_slug)),
                    requested: body.items,
                    previous: new Map(stored.map((row) => [row.po_item.slug, row.quantity])),
                });
            }
        },
        command: ({ stored, incomingId }) => ({
            poSlug,
            actor,
            idempotencyKey: body.idempotency_key,
            hash,
            authorize: (category) => { if (direct) assertArrivalAccess(actor, category); },
            parse: (value) => TrackingShipmentSaveResultSchema.parse(value),
            run: async (tx, po, identity) => {
                if (!isActiveStatus(po.status) && po.status !== "RECEIVED") throw notEditable();
                const found = await tx.purchaseTrackingShipment.findFirst({ where: { slug: shipmentSlug, po_id: po.id }, select: { id: true } });
                if (!found) throw new NotFoundError("Pengiriman tidak ditemukan");
                // Lock order PO → shipment → incoming (flow.md → Lock order, N3). The shipment is read again under its lock.
                await lockArrivalShipment(tx, found.id);
                const existing = await tx.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: found.id }, select: { id: true, ...shipmentSelect } });
                const incoming = await loadIncomingState(tx, existing.id);
                const category = derivePurchaseOrderCategory(supplierFromLockedPo(po));
                if (incoming) assertArrivalAccess(actor, category);
                // The correction note is asked once the shipment is known to belong to this PO (a child outside it is 404).
                if (po.status === "RECEIVED" && !note) throw reasonRequired("Catatan wajib diisi untuk koreksi PO Tracking yang sudah selesai");
                if (body.expected_revision !== existing.revision) throw staleRevision();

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

                const sameAllocations = !nextRequested ||
                    (nextRequested.size === previousAllocations.length &&
                        previousAllocations.every((row) => {
                            const id = bySlug.get(row.po_item_slug);
                            const next = id ? nextRequested.get(id) : undefined;
                            return next !== undefined && next.equals(row.quantity);
                        }));
                // BR6: a received shipment answers 409 before any date rule (a cleared ship date would also break the days rule).
                const received = existing.arrived_on !== null || (incoming !== null && incoming.status !== "AWAITING_RECEIPT");
                const resolved = (() => {
                    try {
                        return resolveTransit(existing, body);
                    } catch (error) {
                        throw received && error instanceof ValidationError ? alreadyReceived() : error;
                    }
                })();
                const { shipped_on: shippedOn, eta_date: etaDate, transit_days: transitDays } = resolved;
                const shippedChanged = !sameDay(shippedOn, existing.shipped_on);
                const etaChanged = !sameDay(etaDate, existing.eta_date);
                const transitChanged = transitDays !== existing.transit_days;
                const destinationChanged = incoming !== null && (
                    (body.destination_warehouse_slug !== undefined && body.destination_warehouse_slug !== incoming.defaultDestination) ||
                    (body.items ?? []).some((row) => row.destination_warehouse_slug !== undefined && row.destination_warehouse_slug !== incoming.warehouseOf.get(row.po_item_slug)));
                const sjChanged = incoming !== null && (
                    (sjNumber !== undefined && sjNumber !== incoming.sj_number) ||
                    (body.sj_date !== undefined && (body.sj_date ?? null) !== (incoming.sj_date ? incoming.sj_date.toISOString().slice(0, 10) : null)));

                // BR6 (X4, S13): after Terima Fisik only transport, reference, and note change. `arrived_on` is the ATA; a
                // status past AWAITING_RECEIPT is the same fact (the sync refuses such an incoming too).
                if (received && (!sameAllocations || shippedChanged || etaChanged || transitChanged || destinationChanged || sjChanged || stored.length > 0)) {
                    throw alreadyReceived();
                }
                assertDateChangeNote(note, { shippedChanged, shippedBefore: existing.shipped_on, etaChanged, etaBefore: existing.eta_date });
                // BR36: a save leaves at least one active document and a destination. A received shipment is locked (BR6): its
                // documents stay, and nothing more is asked of it.
                const documentsAfter = (incoming?.documents ?? 0) + stored.length;
                const destination = body.destination_warehouse_slug ?? incoming?.defaultDestination;
                if (!received) assertDocumentFields({ documents: documentsAfter, destination });

                // BR31: only a raised quantity is checked; dates and a kept or lowered quantity always pass. The own incoming
                // quantity is added back, because the coverage already counts it as active (T7 open point, AC8).
                if (body.items) {
                    // BR37: an item that is new or whose quantity rises needs a finished production; stored quantities pass.
                    await assertProductionFinished(tx, {
                        items: requestedItems ?? [],
                        requested: body.items,
                        previous: new Map(previousAllocations.map((row) => [row.po_item_slug, row.quantity])),
                    });
                    await assertShippable(tx, {
                        poId: po.id,
                        items: requestedItems ?? [],
                        requested: body.items,
                        excludeShipmentId: existing.id,
                        previous: new Map(previousAllocations.map((row) => [row.po_item_slug, row.quantity])),
                        ...(incoming && { ownIncoming: incoming.quantityOf }),
                    });
                }

                const noteChanged = note !== undefined && note !== (existing.note ?? undefined);
                const shipmentChanged = !sameAllocations || shippedChanged || etaChanged || transitChanged || noteChanged ||
                    (transport !== undefined && transport !== existing.transport_method) ||
                    (reference !== undefined && reference !== existing.reference);
                const syncNeeded = documentsAfter > 0 && (incoming === null || !sameAllocations || destinationChanged || sjChanged || stored.length > 0);
                if (!shipmentChanged && !syncNeeded) return { result: saveResult(po, existing, now, false), change: null };

                const updated = await tx.purchaseTrackingShipment.update({
                    where: { id: existing.id },
                    data: {
                        ...(transport !== undefined && { transport_method: transport }),
                        ...(reference !== undefined && { reference }),
                        shipped_on: shippedOn,
                        eta_date: etaDate,
                        transit_days: transitDays,
                        ...(note !== undefined && { note }),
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
                const finalItems: Array<{ po_item_slug: string; quantity: Prisma.Decimal }> = body.items
                    ? body.items.map((row) => ({ po_item_slug: row.po_item_slug, quantity: new Prisma.Decimal(row.quantity) }))
                    : previousAllocations;
                const overrides = new Map((incoming?.fgOverrides ?? []).map((row) => [row.po_item_slug, row.destination_warehouse_slug]));
                for (const row of overridesOf(body.items ?? [])) overrides.set(row.po_item_slug, row.destination_warehouse_slug);
                const sync = !syncNeeded ? null : await syncShipmentIncoming(tx, {
                    poId: po.id,
                    shipment: { id: existing.id, slug: existing.slug, reference: reference === undefined ? existing.reference : reference },
                    items: finalItems,
                    destination_warehouse_slug: destination!,
                    destination_overrides: finalItems.flatMap((row) => (overrides.has(row.po_item_slug) ? [{ po_item_slug: row.po_item_slug, destination_warehouse_slug: overrides.get(row.po_item_slug)! }] : [])),
                    sj_number: sjNumber === undefined ? incoming?.sj_number ?? null : sjNumber,
                    sj_date: body.sj_date === undefined ? (incoming?.sj_date ? incoming.sj_date.toISOString().slice(0, 10) : null) : body.sj_date,
                    shipped_on_set: null,
                    actor: { id: actor.id, email: identity.email },
                    incomingId,
                    files: stored,
                });
                const saved = await tx.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: updated.id }, select: shipmentSelect });
                const allocations: ShipmentAllocation[] = saved.items.map((row) => ({ po_item_slug: row.po_item.slug, quantity: row.quantity }));
                return {
                    result: saveResult(po, saved, now, sync?.created ?? false),
                    change: {
                        target: "SHIPMENT",
                        target_id: existing.id,
                        operation: "UPDATE",
                        reason: note,
                        before: shipmentSnapshot(existing, previousAllocations),
                        after: { ...shipmentSnapshot(saved, allocations), ...(sync && { qc_incoming_slug: sync.incoming.slug }) },
                    },
                };
            },
        }),
    });
    return { shipment: outcome.result, replayed: outcome.replayed, changed: outcome.changed };
};

// ─── PO remark (`Keterangan`, BR21, BR22) ───────────────────────────────────
export type RemarkResult = { remark: ResponsePurchaseTrackingRemarkDTO; replayed: boolean };

const runSetRemark = async (poSlug: string, body: RequestPurchaseTrackingRemarkDTO, actor: Actor): Promise<RemarkResult> => {
    const text = body.remark.trim();
    const note = body.note?.trim() || undefined;
    const outcome = await executeCommand<ResponsePurchaseTrackingRemarkDTO>({
        poSlug,
        itemLinesOnly: true,
        actor,
        idempotencyKey: body.idempotency_key,
        hash: hashRequest({ action: "REMARK_SET", po_slug: poSlug, expected_version: body.expected_version, remark: text, note: note ?? null }),
        parse: (stored) => ResponsePurchaseTrackingRemarkSchema.parse(stored),
        run: async (tx, po, identity) => {
            // BR22: active = edit; completed = correction with a note (tracking BR20); cancelled = read-only (tracking BR23).
            if (po.status === "CANCELLED") throw new ConflictError("Purchase Order dibatalkan; Keterangan hanya dapat dibaca", PURCHASE_TRACKING_ERROR_CODE.PO_NOT_EDITABLE);
            if (po.status === "RECEIVED") {
                if (!note) throw fieldRefused([{ path: ["note"], message: "Catatan wajib diisi untuk koreksi PO Tracking yang sudah selesai" }]);
            } else if (!isActiveStatus(po.status)) throw notEditable();
            const existing = await tx.purchaseTrackingPoRemark.findUnique({ where: { po_id: po.id } });
            if (body.expected_version !== (existing?.version ?? 0)) throw staleRevision();
            if (!existing && text === "") throw fieldRefused([{ path: ["remark"], message: "Keterangan belum ada; tidak ada yang dapat dihapus" }]);
            // A save that changes nothing writes no version and no journal row (BR21).
            if (existing && existing.remark === text) return { result: toRemark(existing), change: null };
            // The PO lock above serializes writers; the version guard keeps the update atomic (D12).
            const row = existing
                ? await tx.purchaseTrackingPoRemark.update({
                    where: { po_id: po.id, version: existing.version },
                    data: { remark: text, version: existing.version + 1, updated_by: identity.email },
                })
                : await tx.purchaseTrackingPoRemark.create({ data: { po_id: po.id, remark: text, version: 1, updated_by: identity.email } });
            return {
                result: toRemark(row),
                change: {
                    target: "REMARK",
                    target_id: po.id,
                    operation: "SET",
                    reason: note,
                    before: existing ? { remark: existing.remark, version: existing.version } : null,
                    after: { remark: row.remark, version: row.version },
                },
            };
        },
    });
    return { remark: outcome.result, replayed: outcome.replayed };
};

export const setRemark = (poSlug: string, body: RequestPurchaseTrackingRemarkDTO, actor: Actor): Promise<RemarkResult> =>
    runSetRemark(poSlug, body, actor);

// ─── Incoming grants of the shipment save ────────────────────────────────────
/** A save that creates or changes the incoming also needs the PO category receive key and qc:incoming:create (api.md); the route holds the tracking keys. */
const assertArrivalAccess = (actor: Actor, category: PurchaseOrderCategoryDTO): void => {
    if (actor.is_system) return;
    for (const key of [PURCHASE_ORDER_PERMISSIONS[category].receive, PERMISSIONS.qc.incomingCreate]) {
        if (!actor.perms.includes(key)) throw new ForbiddenError(`Permission required: ${key}`);
    }
};

/**
 * Route guard of the shipment save (BE-SEC-01, S01, S22): a request that can carry files needs the incoming grants before
 * the multipart body is read. The check reads the PO category by slug with one indexed query. The command repeats the
 * grants under the lock and stays the authority. An unknown or out-of-scope PO is left to the service (404).
 */
export const assertShipmentUploadAccess = async (poSlug: string, actor: Actor): Promise<void> => {
    if (actor.is_system) return;
    if (!actor.perms.includes(PERMISSIONS.qc.incomingCreate)) throw new ForbiddenError(`Permission required: ${PERMISSIONS.qc.incomingCreate}`);
    const known = await prisma.purchaseOrder.findFirst({
        where: { slug: poSlug, supplier: supplierCategoryWhere(readableCategories(actor)) },
        select: { supplier: { select: { source: true, is_fragrance: true } } },
    });
    if (known) assertArrivalAccess(actor, derivePurchaseOrderCategory(known.supplier));
};

export const setProduction = (
    poSlug: string,
    poItemSlug: string,
    body: RequestPurchaseTrackingProductionDTO,
    actor: Actor,
    now?: Date,
): Promise<ProductionResult> => runSetProduction(poSlug, poItemSlug, body, actor, now);

export const createShipment = (
    poSlug: string,
    body: RequestPurchaseTrackingShipmentCreateDTO,
    actor: Actor,
    now?: Date,
    files?: ArrivalFilesInput,
): Promise<ShipmentResult> => runCreateShipment(poSlug, body, actor, now, files);

export const updateShipment = (
    poSlug: string,
    shipmentSlug: string,
    body: RequestPurchaseTrackingShipmentUpdateDTO,
    actor: Actor,
    now?: Date,
    files?: ArrivalFilesInput,
): Promise<ShipmentResult> => runUpdateShipment(poSlug, shipmentSlug, body, actor, now, files);
