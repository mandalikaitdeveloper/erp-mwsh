import { Prisma } from "@prisma/client";
import type { PurchaseOrderCategoryDTO } from "@erp/shared/enums";
import prisma from "../../../../config/prisma.js";
import { ForbiddenError, NotFoundError } from "../../../../lib/errors.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { RequestUser } from "../../../../types/index.js";
import { purchaseOrderCategoriesForAction, supplierCategoryWhere } from "../internal/purchase-order.shared.js";
import { loadSupplierCoverage, type SupplierCoverageRow } from "../internal/purchase.coverage.shared.js";
import {
    PURCHASE_TRACKING_ACTIVE_STATUS,
    PURCHASE_TRACKING_HISTORY_STATUS,
    PURCHASE_TRACKING_STATUS,
    type QueryPurchaseTrackingChangeDTO,
    type QueryPurchaseTrackingDTO,
    type QueryPurchaseTrackingShipmentDTO,
    type ResponsePurchaseTrackingChangeListDTO,
    type ResponsePurchaseTrackingDetailDTO,
    type ResponsePurchaseTrackingListDTO,
    type ResponsePurchaseTrackingShipmentDTO,
    type ResponsePurchaseTrackingShipmentListDTO,
} from "./tracking.schema.js";
import {
    buildDetail,
    buildRow,
    emptyFacts,
    toChange,
    toShipment,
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
            rm: { select: { slug: true } },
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
    items: {
        orderBy: [{ po_item: { created_at: "asc" } }, { po_item: { slug: "asc" } }],
        select: {
            quantity: true,
            po_item: { select: { slug: true, rm_code_snapshot: true, rm_name_snapshot: true, rm_uom_snapshot: true } },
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

/** A tracked PO of a readable category. A draft, a PO outside the scope and a missing PO all answer 404. */
const findScopedPo = async (poSlug: string, actor: Actor): Promise<PoRecord> => {
    const categories = readableCategories(actor);
    const po = await prisma.purchaseOrder.findFirst({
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
    openShipments: Array<{ eta_date: Date | null }>;
    productions: Map<string, TrackingProductionRow>;
    coverage: Map<string, SupplierCoverageRow>;
};
const mutableFacts = (): MutableFacts => ({
    hasShipments: false, shippedByItem: new Map(), openShipments: [], productions: new Map(), coverage: new Map(),
});

const loadFacts = async (poIds: readonly string[]): Promise<Map<string, TrackingFacts>> => {
    const facts = new Map<string, MutableFacts>(poIds.map((id) => [id, mutableFacts()]));
    if (poIds.length === 0) return facts;
    const inPos = { in: [...poIds] };
    const [coverage, shipped, shipmentCounts, open, productions] = await Promise.all([
        loadSupplierCoverage(prisma, poIds),
        prisma.purchaseTrackingShipmentItem.groupBy({
            by: ["po_id", "po_item_id"],
            where: { po_id: inPos, shipment: { shipped_on: { not: null } } },
            _sum: { quantity: true },
        }),
        prisma.purchaseTrackingShipment.groupBy({ by: ["po_id"], where: { po_id: inPos }, _count: { _all: true } }),
        prisma.purchaseTrackingShipment.findMany({ where: { po_id: inPos, arrived_on: null }, select: { po_id: true, eta_date: true } }),
        prisma.purchaseTrackingProduction.findMany({ where: { po_id: inPos } }),
    ]);
    for (const row of coverage) facts.get(row.po_id)?.coverage.set(row.po_item_id, row);
    for (const row of shipped) {
        if (row._sum.quantity) facts.get(row.po_id)?.shippedByItem.set(row.po_item_id, row._sum.quantity);
    }
    for (const row of shipmentCounts) {
        const entry = facts.get(row.po_id);
        if (entry) entry.hasShipments = row._count._all > 0;
    }
    for (const row of open) facts.get(row.po_id)?.openShipments.push({ eta_date: row.eta_date });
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
    const [rows, total] = await Promise.all([
        prisma.purchaseOrder.findMany({ where, select: poSelect, orderBy: [{ po_date: "desc" }, { id: "desc" }], skip, take }),
        prisma.purchaseOrder.count({ where }),
    ]);
    const facts = await loadFacts(rows.map((row) => row.id));
    return {
        items: rows.map((row) => buildRow(toPoRow(row), facts.get(row.id) ?? emptyFacts(), now)),
        total,
        page: query.page,
        take,
        query,
    };
};

// ─── Detail ──────────────────────────────────────────────────────────────────
export const detail = async (poSlug: string, actor: Actor, now: Date = new Date()): Promise<ResponsePurchaseTrackingDetailDTO> => {
    const po = await findScopedPo(poSlug, actor);
    const facts = await loadFacts([po.id]);
    return buildDetail(toPoRow(po), facts.get(po.id) ?? emptyFacts(), actor, now);
};

// ─── Shipments ───────────────────────────────────────────────────────────────
export const listShipments = async (
    poSlug: string,
    query: QueryPurchaseTrackingShipmentDTO,
    actor: Actor,
    now: Date = new Date(),
): Promise<ResponsePurchaseTrackingShipmentListDTO> => {
    const po = await findScopedPo(poSlug, actor);
    const { skip, take } = GetPagination(query.page, query.take);
    const where: Prisma.PurchaseTrackingShipmentWhereInput = { po_id: po.id };
    const [rows, total] = await Promise.all([
        prisma.purchaseTrackingShipment.findMany({
            where, select: shipmentSelect, orderBy: [{ created_at: "desc" }, { id: "desc" }], skip, take,
        }),
        prisma.purchaseTrackingShipment.count({ where }),
    ]);
    return { items: rows.map((row) => toShipment(po.slug, po.status, row, now)), total, page: query.page, take };
};

export const getShipment = async (
    poSlug: string,
    shipmentSlug: string,
    actor: Actor,
    now: Date = new Date(),
): Promise<ResponsePurchaseTrackingShipmentDTO> => {
    const po = await findScopedPo(poSlug, actor);
    const row = await prisma.purchaseTrackingShipment.findFirst({ where: { slug: shipmentSlug, po_id: po.id }, select: shipmentSelect });
    if (!row) throw new NotFoundError("Pengiriman tidak ditemukan");
    return toShipment(po.slug, po.status, row, now);
};

// ─── Change journal ──────────────────────────────────────────────────────────
export const listChanges = async (
    poSlug: string,
    query: QueryPurchaseTrackingChangeDTO,
    actor: Actor,
): Promise<ResponsePurchaseTrackingChangeListDTO> => {
    const po = await findScopedPo(poSlug, actor);
    const { skip, take } = GetPagination(query.page, query.take);
    const where: Prisma.PurchaseTrackingChangeWhereInput = { po_id: po.id };
    const [rows, total] = await Promise.all([
        prisma.purchaseTrackingChange.findMany({
            where,
            select: {
                id: true, target: true, target_id: true, operation: true, created_by: true, act_as_target_email: true,
                reason: true, before: true, after: true, created_at: true,
            },
            orderBy: [{ created_at: "desc" }, { id: "desc" }],
            skip,
            take,
        }),
        prisma.purchaseTrackingChange.count({ where }),
    ]);
    return { items: rows.map(toChange), total, page: query.page, take };
};
