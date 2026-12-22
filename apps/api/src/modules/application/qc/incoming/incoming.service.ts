import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { Prisma, type QCDestinationKind } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { ValidationError } from "../../../../lib/errors.js";
import { warehouseDestinationKind } from "../../../../lib/warehouse-destination.js";
import { lockStockWarehouse } from "../../../../lib/stock-ledger.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import { loadSupplierCoverageForItems } from "../../purchase/internal/purchase.coverage.shared.js";
import {
    assertPermission,
    assertPurchaseCategory,
    dateOnly,
    destinationMismatch,
    findQcReplay,
    nextQcNumbers,
    qcNotFound,
    qcRequestHash,
    qcScope,
    quantityMismatch,
    readablePurchaseCategories,
    serverBusinessDate,
    staleVersion,
    stateInvalid,
    supplierCategoryWhere,
    writeAuditEvents,
    type PurchaseCategoryAction,
    type QCActor,
    type QCClient,
    type QCIdempotency,
} from "../internal/qc.shared.js";
import {
    assertReceivablePo,
    incomingFromShipment,
    invalidQcWarehouse,
    lockArrivalShipment,
    lockPurchaseOrder,
    resolvePoItems,
    type ResolvedPoItem,
} from "./internal/incoming-arrival.shared.js";
import {
    TX_OPTIONS,
    findIncomingIdentity,
    lockIncoming,
    settleMutation,
    storeResult,
    storedReplay,
    updatePurchaseOrderCoverage,
    type CorrectionContext,
    type CorrectionInput,
    type IncomingResult,
    type Outcome,
    type ReplayAccess,
} from "./internal/incoming-lock.shared.js";
import { incomingListSelect, loadIncomingRows, projectIncoming, projectIncomingList } from "./internal/incoming-read.shared.js";
import { correctReceive } from "./internal/incoming-receive-correction.shared.js";
import { internalBatchHead, suggestInternalBatch } from "./internal/incoming-internal-batch.shared.js";
import { correctCount } from "./internal/incoming-count-posting.shared.js";
import { correctDecision } from "./internal/incoming-decision-correction.shared.js";
import { countItemHash, type CountIncomingInput } from "./incoming.count.service.js";
import type {
    QCInternalBatchSuggestionQueryDTO,
    QueryQCIncomingDTO,
    ResponseQCIncomingDTO,
    ResponseQCIncomingListRowDTO,
    ResponseQCInternalBatchSuggestionDTO,
} from "./incoming.schema.js";

// QC Incoming aggregate: arrival, allocation of PO remaining quantity, receipt into QC HOLD,
// counts, quality decisions, and corrections. Lock order on every path: PO, Incoming, lots, then (decision only) the
// sampling standard table lock in SHARE mode (sampling-standard-simplify flow.md → Locks), then the document-number
// lock, the warehouse share lock, the item, and the balances (lib/stock-ledger.ts).
// The parts live in their own files: incoming.receive.service.ts, incoming.count.service.ts, incoming.decision.service.ts.
// `correct` opens the transaction of a correction; the reversal of each kind stands in internal/ (R003).

// The moved functions keep their names here, so the callers of the aggregate stay as they are.
export { listDestinationWarehouses, receive, type ReceiveIncomingInput } from "./incoming.receive.service.js";
export { recordCounts, type CountIncomingInput } from "./incoming.count.service.js";
export { recordDecisions, samplingPlans, type DecideIncomingInput } from "./incoming.decision.service.js";
export type { IncomingResult } from "./internal/incoming-lock.shared.js";

type IncomingItemInput = { po_item_slug: string; sj_qty: number };
export type CreateIncomingInput = {
    po_slug: string;
    expected_po_version: number;
    idempotency_key: string;
    sj_number: string;
    sj_date: string;
    qc_warehouse_slug: string;
    destination_warehouse_slug?: string | undefined;
    notes?: string | undefined;
    items: IncomingItemInput[];
};
export type UpdateIncomingInput = {
    expected_version: number;
    idempotency_key: string;
    sj_number?: string | undefined;
    sj_date?: string | undefined;
    qc_warehouse_slug?: string | undefined;
    notes?: string | undefined;
    items?: IncomingItemInput[] | undefined;
};
export type CancelIncomingInput = { expected_version: number; idempotency_key: string; reason: string };
export type CorrectIncomingInput = CorrectionInput & {
    correction_kind: "RECEIVE" | "COUNT" | "DECISION";
    /** One replacement count for the lot of the source count; only for a COUNT correction (BR12). */
    count_items?: CountIncomingInput["count_items"] | undefined;
};

// ─── Resolution ──────────────────────────────────────────────────────────────
type IncomingWarehouses = { qcId: string; destinationId: string | null; destinationKind: QCDestinationKind | null };

/**
 * QC warehouse and the optional destination of the request, both under the share lock. The PO has no
 * destination (BR7); a destination of this closed LEGACY path (BR12) comes only from the request, else null.
 */
async function resolveWarehouses(tx: QCClient, qcSlug: string, destinationSlug: string | undefined): Promise<IncomingWarehouses> {
    const slugs = destinationSlug === undefined ? [qcSlug] : [qcSlug, destinationSlug];
    const found = await tx.warehouse.findMany({ where: { slug: { in: slugs } }, select: { id: true, slug: true } });
    const qc = found.find((row) => row.slug === qcSlug);
    const requested = destinationSlug === undefined ? undefined : found.find((row) => row.slug === destinationSlug);
    if (!qc) throw qcNotFound("Gudang QC tidak ditemukan");
    if (destinationSlug !== undefined && !requested) throw destinationMismatch("Gudang tujuan tidak ditemukan");
    const ids = requested ? [qc.id, requested.id] : [qc.id];
    // Share locks in id order, then the committed role and archive state (lock order in lib/stock-ledger.ts).
    for (const id of [...ids].sort()) await lockStockWarehouse(tx, id);
    const rows = await tx.warehouse.findMany({ where: { id: { in: ids } }, select: { id: true, type: true, stock_role: true, deleted_at: true } });
    const qcRow = rows.find((row) => row.id === qc.id);
    if (!qcRow || qcRow.deleted_at !== null) throw qcNotFound("Gudang QC tidak ditemukan");
    if (qcRow.stock_role !== "QC_INCOMING" || !qcRow.type.includes("RAW_MATERIAL")) throw invalidQcWarehouse();
    if (!requested) return { qcId: qcRow.id, destinationId: null, destinationKind: null };
    const destination = rows.find((row) => row.id === requested.id);
    const destinationKind = destination ? warehouseDestinationKind(destination) : null;
    if (!destination || destinationKind === null) {
        throw destinationMismatch("Gudang tujuan wajib gudang STANDARD bertipe RAW_MATERIAL atau FG");
    }
    return { qcId: qcRow.id, destinationId: destination.id, destinationKind };
}

/**
 * Allocates PO remaining quantity to one Incoming: remaining = supplier open − allocations of other
 * active Incoming documents. The caller holds the PO lock, so concurrent arrivals see each other.
 */
async function allocateRemaining(
    tx: QCClient,
    items: readonly ResolvedPoItem[],
    requested: readonly IncomingItemInput[],
    ownAllocation: Map<string, Prisma.Decimal>,
): Promise<Map<string, Prisma.Decimal>> {
    const coverage = new Map((await loadSupplierCoverageForItems(tx, items.map((item) => item.id))).map((row) => [row.po_item_id, row]));
    const allocation = new Map<string, Prisma.Decimal>();
    for (const item of items) {
        const line = coverage.get(item.id);
        const others = (line?.active_incoming_qty ?? new Prisma.Decimal(0)).minus(ownAllocation.get(item.id) ?? 0);
        const remaining = (line?.open_qty ?? new Prisma.Decimal(0)).minus(others).minus(line?.uncounted_received_qty ?? 0);
        if (remaining.lte(0)) throw quantityMismatch(`Item PO ${item.slug} tidak memiliki sisa yang dapat dialokasikan`);
        const sjQty = new Prisma.Decimal(requested.find((row) => row.po_item_slug === item.slug)!.sj_qty);
        allocation.set(item.id, Prisma.Decimal.min(sjQty, remaining));
    }
    return allocation;
}

const itemsHash = (items: readonly IncomingItemInput[] | undefined) =>
    items?.map((item) => ({ po_item_slug: item.po_item_slug, sj_qty: new Prisma.Decimal(item.sj_qty).toFixed(2) }))
        .sort((left, right) => left.po_item_slug.localeCompare(right.po_item_slug));

// ─── Read ────────────────────────────────────────────────────────────────────
export const list = async (query: QueryQCIncomingDTO, actor: QCActor): Promise<PaginatedResponse<ResponseQCIncomingListRowDTO, QueryQCIncomingDTO>> => {
    const { skip, take } = GetPagination(query.page, query.take);
    const categories = readablePurchaseCategories(actor);
    if (categories.length === 0) return { items: [], total: 0, page: query.page, take, query };
    const and: Prisma.QCIncomingWhereInput[] = [{ po: { supplier: supplierCategoryWhere(categories) } }];
    if (query.status) and.push({ status: query.status });
    if (query.po_slug) and.push({ po: { slug: query.po_slug } });
    if (query.qc_warehouse_slug) and.push({ qc_warehouse: { slug: query.qc_warehouse_slug } });
    if (query.destination_warehouse_slug) and.push({ destination_warehouse: { slug: query.destination_warehouse_slug } });
    if (query.date_from || query.date_to) {
        and.push({ sj_date: {
            ...(query.date_from && { gte: new Date(`${query.date_from}T00:00:00.000Z`) }),
            ...(query.date_to && { lte: new Date(`${query.date_to}T00:00:00.000Z`) }),
        } });
    }
    if (query.search) {
        // Prefix search on the indexed numbers: the incoming number, the SJ number, and the PO number.
        and.push({ OR: [{ incoming_number: { startsWith: query.search.toUpperCase() } }, { sj_number: { startsWith: query.search } }, { po: { po_number: { startsWith: query.search.toUpperCase() } } }] });
    }
    const where: Prisma.QCIncomingWhereInput = { AND: and };
    // Only the SJ date can be empty, and an empty date is last in both directions (arrival-document AC5).
    const order: Prisma.QCIncomingOrderByWithRelationInput = query.sortBy === "sj_date"
        ? { sj_date: { sort: query.sortOrder, nulls: "last" } }
        : { [query.sortBy]: query.sortOrder };
    const [rows, total] = await Promise.all([
        prisma.qCIncoming.findMany({
            where, select: incomingListSelect, skip, take, orderBy: [order, { id: "asc" }],
        }),
        prisma.qCIncoming.count({ where }),
    ]);
    // qc/incoming-item BR1, BR5: the item names of the authorized page only, in one batched read (D09).
    return { items: await projectIncomingList(prisma, rows), total, page: query.page, take, query };
};

/**
 * The detail of one Incoming. 404 `QC_DOCUMENT_NOT_FOUND` for an unknown slug; 403 without the PO category read key. The rows,
 * the category check, and the projection (coverage, plans, batch history, texts of the HOLDs) read one snapshot, so a batch and its
 * history always agree (BR45, BE1-11), and so do the inspection form and the lot that it describes (form-templates BR13).
 */
export const detail = async (slug: string, actor: QCActor): Promise<ResponseQCIncomingDTO> =>
    prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        const [row] = await loadIncomingRows(tx, { slug });
        if (!row) throw qcNotFound("Incoming QC tidak ditemukan");
        assertPurchaseCategory(actor, row.po.supplier, "read");
        return projectIncoming(tx, row);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: TX_OPTIONS.timeout });

const SUGGESTION_DATE_MESSAGE = "Tanggal terima wajib diisi";

/**
 * The internal batch number suggestion of an Incoming (BR58, api.md → Internal batch number, "Suggestion read"). An Incoming with a
 * number answers it with `stored: true`. After the receipt the stored `received_on` gives the month; before it, the query does.
 * Refusals: 404 `QC_DOCUMENT_NOT_FOUND` for an unknown Incoming; 403 without the PO category `read` and `receive` keys, as Terima
 * Fisik (AB30); 422 at `received_on` before the receipt without it. It reads only and reserves nothing (W17).
 */
export const internalBatchSuggestion = async (
    slug: string, query: QCInternalBatchSuggestionQueryDTO, actor: QCActor,
): Promise<ResponseQCInternalBatchSuggestionDTO> => {
    const incoming = await prisma.qCIncoming.findUnique({
        where: { slug },
        select: { internal_batch_number: true, received_on: true, po: { select: { supplier: { select: { is_fragrance: true, source: true } } } } },
    });
    if (!incoming) throw qcNotFound("Incoming QC tidak ditemukan");
    assertPurchaseCategory(actor, incoming.po.supplier, "receive");
    if (incoming.internal_batch_number !== null) return { number: incoming.internal_batch_number, stored: true };
    const businessDate = incoming.received_on ? dateOnly(incoming.received_on) : query.received_on;
    if (businessDate === undefined) {
        throw new ValidationError(SUGGESTION_DATE_MESSAGE, [{ path: ["received_on"], message: SUGGESTION_DATE_MESSAGE }]);
    }
    return { number: await suggestInternalBatch(prisma, internalBatchHead(incoming.po.supplier.source, businessDate)), stored: false };
};

// ─── Create, edit, cancel ────────────────────────────────────────────────────
export const create = async (data: CreateIncomingInput, actor: QCActor): Promise<IncomingResult> => {
    const idempotency: QCIdempotency = {
        scope: qcScope("QC_INCOMING_CREATE", actor.id),
        key: data.idempotency_key,
        hash: qcRequestHash({
            po_slug: data.po_slug,
            expected_po_version: data.expected_po_version,
            sj_number: data.sj_number.trim(),
            sj_date: data.sj_date,
            qc_warehouse_slug: data.qc_warehouse_slug,
            destination_warehouse_slug: data.destination_warehouse_slug,
            notes: data.notes?.trim() || null,
            items: itemsHash(data.items),
        }),
    };
    const replay = await storedReplay(prisma, idempotency, { actor, action: "receive" });
    if (replay) return replay;
    const po = await prisma.purchaseOrder.findUnique({ where: { slug: data.po_slug }, select: { id: true } });
    if (!po) throw qcNotFound("PO tidak ditemukan");

    return settleMutation(prisma, idempotency, { actor, action: "receive" }, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        const locked = await lockPurchaseOrder(tx, po.id);
        assertPurchaseCategory(actor, locked, "receive");
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.incoming_id) return null;
        if (locked.version !== data.expected_po_version) throw staleVersion();
        assertReceivablePo(locked);
        const [incomingNumber] = await nextQcNumbers(tx, "QCI");
        const warehouses = await resolveWarehouses(tx, data.qc_warehouse_slug, data.destination_warehouse_slug);
        const items = await resolvePoItems(tx, locked.id, data.items.map((item) => item.po_item_slug));
        const allocation = await allocateRemaining(tx, items, data.items, new Map());

        const incoming = await tx.qCIncoming.create({
            data: {
                slug: `qci-${crypto.randomUUID()}`,
                incoming_number: incomingNumber!,
                po_id: locked.id,
                qc_warehouse_id: warehouses.qcId,
                destination_warehouse_id: warehouses.destinationId,
                // Stored once (README BR3): a later warehouse type change cannot alter it.
                destination_kind: warehouses.destinationKind,
                // This create path is closed to clients (ARRIVAL_VIA_TRACKING); it stays for the LEGACY fixtures (BR12, AC17).
                coverage_rule: "LEGACY",
                sj_number: data.sj_number.trim(),
                sj_date: new Date(`${data.sj_date}T00:00:00.000Z`),
                notes: data.notes?.trim() || null,
                created_by: actor.email,
                created_by_id: actor.id,
            },
            select: { id: true },
        });
        await tx.qCIncomingItem.createMany({
            data: items.map((item) => ({
                slug: `qcii-${crypto.randomUUID()}`,
                incoming_id: incoming.id,
                po_id: locked.id,
                po_item_id: item.id,
                rm_id: item.rm_id,
                uom_snapshot: item.rm_uom_snapshot,
                sj_qty: data.items.find((row) => row.po_item_slug === item.slug)!.sj_qty,
                allocated_qty: allocation.get(item.id)!,
            })),
        });
        await writeAuditEvents(tx, [{
            event_type: "INCOMING_CREATED",
            owner: { incoming_id: incoming.id },
            actor,
            idempotency,
            payload: { po_slug: locked.slug, sj_number: data.sj_number.trim(), items: itemsHash(data.items) ?? [] },
        }]);
        return storeResult(tx, idempotency, incoming.id);
    }, TX_OPTIONS));
};

export const update = async (slug: string, data: UpdateIncomingInput, actor: QCActor): Promise<IncomingResult> => {
    const idempotency: QCIdempotency = {
        scope: qcScope("QC_INCOMING_UPDATE", actor.id),
        key: data.idempotency_key,
        hash: qcRequestHash({
            slug,
            expected_version: data.expected_version,
            sj_number: data.sj_number?.trim(),
            sj_date: data.sj_date,
            qc_warehouse_slug: data.qc_warehouse_slug,
            notes: data.notes?.trim(),
            items: itemsHash(data.items),
        }),
    };
    const replay = await storedReplay(prisma, idempotency, { actor, action: "receive" });
    if (replay) return replay;
    const identity = await findIncomingIdentity(prisma, slug);

    return settleMutation(prisma, idempotency, { actor, action: "receive" }, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        const po = await lockPurchaseOrder(tx, identity.po_id);
        assertPurchaseCategory(actor, po, "receive");
        // Lock order PO → shipment (when linked) → incoming (flow.md → Lock order). The link is read again under the lock (X5).
        if (identity.tracking_shipment_id) await lockArrivalShipment(tx, identity.tracking_shipment_id);
        const incoming = await lockIncoming(tx, identity.id);
        if (incoming.tracking_shipment_id !== null) throw incomingFromShipment();
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.incoming_id) return null;
        if (incoming.version !== data.expected_version) throw staleVersion();
        if (incoming.status !== "AWAITING_RECEIPT") throw stateInvalid("Incoming hanya dapat diubah sebelum diterima");

        let qcWarehouseId = incoming.qc_warehouse_id;
        if (data.qc_warehouse_slug !== undefined) {
            qcWarehouseId = (await resolveWarehouses(tx, data.qc_warehouse_slug, undefined)).qcId;
        }
        if (data.items) {
            const items = await resolvePoItems(tx, po.id, data.items.map((item) => item.po_item_slug));
            const existing = await tx.qCIncomingItem.findMany({ where: { incoming_id: incoming.id }, select: { po_item_id: true, allocated_qty: true } });
            const allocation = await allocateRemaining(tx, items, data.items, new Map(existing.map((row) => [row.po_item_id, row.allocated_qty])));
            // No lot exists before receive, so the item set is replaced.
            await tx.qCIncomingItem.deleteMany({ where: { incoming_id: incoming.id } });
            await tx.qCIncomingItem.createMany({
                data: items.map((item) => ({
                    slug: `qcii-${crypto.randomUUID()}`,
                    incoming_id: incoming.id,
                    po_id: po.id,
                    po_item_id: item.id,
                    rm_id: item.rm_id,
                    uom_snapshot: item.rm_uom_snapshot,
                    sj_qty: data.items!.find((row) => row.po_item_slug === item.slug)!.sj_qty,
                    allocated_qty: allocation.get(item.id)!,
                })),
            });
        }
        await tx.qCIncoming.update({
            where: { id: incoming.id },
            data: {
                qc_warehouse_id: qcWarehouseId,
                ...(data.sj_number !== undefined && { sj_number: data.sj_number.trim() }),
                ...(data.sj_date !== undefined && { sj_date: new Date(`${data.sj_date}T00:00:00.000Z`) }),
                ...(data.notes !== undefined && { notes: data.notes.trim() || null }),
                version: { increment: 1 },
            },
        });
        await writeAuditEvents(tx, [{
            event_type: "INCOMING_UPDATED",
            owner: { incoming_id: incoming.id },
            actor,
            idempotency,
            payload: { expected_version: data.expected_version, items: itemsHash(data.items) ?? null },
        }]);
        return storeResult(tx, idempotency, incoming.id);
    }, TX_OPTIONS));
};

export const cancel = async (slug: string, data: CancelIncomingInput, actor: QCActor): Promise<IncomingResult> => {
    const reason = data.reason.trim();
    const idempotency: QCIdempotency = {
        scope: qcScope("QC_INCOMING_CANCEL", actor.id),
        key: data.idempotency_key,
        hash: qcRequestHash({ slug, expected_version: data.expected_version, reason }),
    };
    const replay = await storedReplay(prisma, idempotency, { actor, action: "receive" });
    if (replay) return replay;
    const identity = await findIncomingIdentity(prisma, slug);

    return settleMutation(prisma, idempotency, { actor, action: "receive" }, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        const po = await lockPurchaseOrder(tx, identity.po_id);
        assertPurchaseCategory(actor, po, "receive");
        // A shipment incoming locks its shipment between the PO and the incoming (plan N2), then the cancel refuses it (BR10).
        if (identity.tracking_shipment_id) await lockArrivalShipment(tx, identity.tracking_shipment_id);
        const incoming = await lockIncoming(tx, identity.id);
        if (incoming.tracking_shipment_id !== null) throw incomingFromShipment();
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.incoming_id) return null;
        if (incoming.status !== "AWAITING_RECEIPT") {
            throw stateInvalid("Incoming yang sudah diterima atau dibatalkan tidak dapat dibatalkan; gunakan koreksi penerimaan");
        }
        if (incoming.version !== data.expected_version) throw staleVersion();
        // Cancel releases the active allocation of PO remaining quantity.
        await tx.qCIncomingItem.updateMany({ where: { incoming_id: incoming.id }, data: { allocated_qty: 0 } });
        await tx.qCIncoming.update({
            where: { id: incoming.id },
            data: {
                status: "CANCELLED", cancel_reason: reason, cancelled_by: actor.email, cancelled_at: new Date(), version: { increment: 1 },
            },
        });
        await writeAuditEvents(tx, [{
            event_type: "INCOMING_CANCELLED",
            owner: { incoming_id: incoming.id },
            actor,
            idempotency,
            payload: { reason },
        }]);
        return storeResult(tx, idempotency, incoming.id);
    }, TX_OPTIONS));
};

// ─── Corrections (Q06 RECEIVE/COUNT, Q08 DECISION) ───────────────────────────
/**
 * Reverses one source event once (RECEIVE lot, COUNT, or DECISION) on the server date after its dependency
 * guards. RECEIVE and COUNT change the supplier coverage, so they need the category reverse key and the PO version.
 */
export const correct = async (slug: string, data: CorrectIncomingInput, actor: QCActor): Promise<IncomingResult> => {
    const idempotency: QCIdempotency = {
        scope: qcScope("QC_INCOMING_CORRECT", actor.id),
        key: data.idempotency_key,
        hash: qcRequestHash({
            slug, expected_version: data.expected_version, expected_po_version: data.expected_po_version,
            correction_kind: data.correction_kind, source_event_slug: data.source_event_slug, reason: data.reason.trim(),
            // AB9: the replacement is part of the request. The key stays absent without one, so older stored hashes still match.
            ...(data.count_items && { count_items: data.count_items.map(countItemHash) }),
        }),
    };
    const affectsCoverage = data.correction_kind !== "DECISION";
    // BR15: a COUNT correction needs the keys of a count (count + category receive). RECEIVE and DECISION
    // corrections need qc:incoming:correct; RECEIVE also needs the category reverse key. The key check runs before any read or write.
    assertPermission(actor, data.correction_kind === "COUNT" ? PERMISSIONS.qc.incomingCount : PERMISSIONS.qc.incomingCorrect);
    const categoryAction: PurchaseCategoryAction = data.correction_kind === "COUNT" ? "receive" : data.correction_kind === "RECEIVE" ? "reverse" : "read";
    const access: ReplayAccess = { actor, action: categoryAction };
    const replay = await storedReplay(prisma, idempotency, access);
    if (replay) return replay;
    const occurredOn = serverBusinessDate();
    const identity = await findIncomingIdentity(prisma, slug);

    return settleMutation(prisma, idempotency, access, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        // Every kind takes the PO row lock first (plan N2, D14): a DECISION correction can void a follow-up and reverse its coverage.
        const po = await lockPurchaseOrder(tx, identity.po_id);
        assertPurchaseCategory(actor, po, categoryAction);
        const incoming = await lockIncoming(tx, identity.id);
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.incoming_id) return null;
        if (incoming.status === "AWAITING_RECEIPT" || incoming.status === "CANCELLED") throw stateInvalid("Incoming belum diterima atau sudah dibatalkan");
        if (incoming.version !== data.expected_version) throw staleVersion();
        if (affectsCoverage && po.version !== data.expected_po_version) throw staleVersion();
        const context: CorrectionContext<CorrectIncomingInput> = { tx, incoming, po, data, actor, occurredOn, idempotency };
        if (data.correction_kind === "RECEIVE") await correctReceive(context);
        else if (data.correction_kind === "COUNT") {
            // One PO version step for the reversal and the replacement together, after both moved the coverage.
            if (await correctCount(context)) await updatePurchaseOrderCoverage(tx, incoming.po_id, data.expected_po_version!, actor.email);
        } else await correctDecision(context);
        return storeResult(tx, idempotency, incoming.id);
    }, TX_OPTIONS));
};
