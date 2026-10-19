import { Prisma, type PurchaseOrderStatus, type QCIncomingStatus } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { BadRequestError } from "../../../../lib/errors.js";
import { lockStockWarehouse, postStockEntries } from "../../../../lib/stock-ledger.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import {
    loadPurchaseOrderCoverageStatus,
    loadSupplierCoverageForItems,
    nextPurchaseReceiptNumber,
    type SupplierCoverageRow,
} from "../../purchase/internal/purchase.coverage.shared.js";
import { classifyOverReceipt } from "../../purchase/internal/purchase.coverage.utils.js";
import {
    assertPurchaseCategory,
    dateOnly,
    findQcReplay,
    isConcurrentUniqueViolation,
    nextQcNumbers,
    postingConflict,
    purchaseCategoryOf,
    qcNotFound,
    qcRequestHash,
    qcScope,
    quantityMismatch,
    readablePurchaseCategories,
    resolveBusinessDate,
    staleVersion,
    stateInvalid,
    sumDecimal,
    supplierCategoryWhere,
    toQcAttachment,
    toQty,
    writeAuditEvents,
    destinationMismatch,
    type QCActor,
    type QCClient,
    type QCIdempotency,
} from "../internal/qc.shared.js";
import type { QueryQCIncomingDTO, ResponseQCIncomingDTO } from "./incoming.schema.js";

// QC Incoming aggregate: arrival, allocation of PO remaining quantity, receipt into QC HOLD,
// counts, quality decisions, and corrections. Lock order on every path: PO, Incoming, lots,
// then the document-number lock, the warehouse share lock, the item, and the balances (lib/stock-ledger.ts).

export type IncomingResult = { incoming: ResponseQCIncomingDTO; replayed: boolean };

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
export type ReceiveIncomingInput = {
    expected_version: number;
    expected_po_version: number;
    idempotency_key: string;
    received_on: string;
    notes?: string | undefined;
    items: Array<{ po_item_slug: string; received_qty: number; over_receipt_reason?: string | undefined; supplier_batch?: string | undefined }>;
};

const TX_OPTIONS = { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 30_000 } as const;
const RECEIVABLE_PO_STATUSES: readonly PurchaseOrderStatus[] = ["ORDERED", "PARTIALLY_RECEIVED"];

// ─── Response projection (one projection for list and detail) ────────────────
const incomingInclude = {
    po: {
        select: {
            slug: true, po_number: true, status: true, version: true,
            supplier: { select: { slug: true, code: true, name: true, source: true, is_fragrance: true } },
        },
    },
    qc_warehouse: { select: { slug: true, name: true } },
    destination_warehouse: { select: { slug: true, name: true } },
    receipt: { select: { slug: true, receipt_number: true } },
    items: {
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        include: {
            po_item: {
                select: {
                    slug: true, rm_code_snapshot: true, rm_name_snapshot: true, rm_uom_snapshot: true,
                    rm: { select: { slug: true, barcode: true, name: true, unit: { select: { name: true } } } },
                },
            },
            lots: {
                orderBy: { lot_code: "asc" },
                include: {
                    receipt_item: { select: { slug: true } },
                    receive_corrections: { select: { id: true } },
                    counts: { orderBy: [{ created_at: "asc" }, { id: "asc" }], include: { corrections: { select: { id: true } } } },
                    decisions: { orderBy: [{ created_at: "asc" }, { id: "asc" }], include: { corrections: { select: { id: true } } } },
                },
            },
        },
    },
    corrections: {
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        include: {
            lot: { select: { id: true } },
            count: { select: { slug: true, lot_id: true } },
            decision: { select: { slug: true, lot_id: true } },
        },
    },
    audit_events: {
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        select: { slug: true, event_type: true, actor_email: true, created_at: true, lot: { select: { slug: true } } },
    },
    attachments: { orderBy: [{ created_at: "asc" }, { id: "asc" }] },
} satisfies Prisma.QCIncomingInclude;

type IncomingRow = Prisma.QCIncomingGetPayload<{ include: typeof incomingInclude }>;
type LotRow = IncomingRow["items"][number]["lots"][number];

const isActiveLot = (lot: LotRow) => lot.receive_corrections.length === 0;

function mapIncoming(row: IncomingRow, coverageByItem: Map<string, SupplierCoverageRow>, detail: boolean): ResponseQCIncomingDTO {
    const allLots = row.items.flatMap((item) => item.lots);
    const lots = allLots.filter(isActiveLot);
    const sourceSlug = (correction: IncomingRow["corrections"][number]) =>
        correction.kind === "RECEIVE"
            ? allLots.find((lot) => lot.id === correction.lot?.id)?.slug ?? ""
            : correction.kind === "COUNT" ? correction.count?.slug ?? "" : correction.decision?.slug ?? "";
    const correctionLotId = (correction: IncomingRow["corrections"][number]) =>
        correction.lot?.id ?? correction.count?.lot_id ?? correction.decision?.lot_id ?? null;
    const supplierOpen = sumDecimal(
        [...new Set(row.items.map((item) => item.po_item_id))],
        (poItemId) => coverageByItem.get(poItemId)?.open_qty ?? 0,
    );
    const mapLot = (lot: LotRow) => ({
        slug: lot.slug,
        lot_code: lot.lot_code,
        version: lot.version,
        supplier_batch: lot.supplier_batch,
        receipt_item_slug: lot.receipt_item.slug,
        received_qty: toQty(lot.received_qty),
        accepted_qty: toQty(lot.accepted_qty),
        counted_at: lot.counted_at,
        good_qty: toQty(lot.good_qty),
        hold_qty: toQty(lot.hold_qty),
        reject_qty: toQty(lot.reject_qty),
        allocated_good_qty: toQty(lot.allocated_good_qty),
        free_good_qty: toQty(lot.good_qty.minus(lot.allocated_good_qty)),
        permanent_issue_qty: toQty(lot.issued_permanent_qty),
        outstanding_loan_qty: toQty(lot.loan_outstanding_qty),
        handed_over_qty: toQty(lot.handed_over_qty),
        counts: lot.counts.map((count) => ({
            slug: count.slug,
            matches_sj: count.matches_sj,
            expected_qty: toQty(count.expected_qty),
            previous_qty: toQty(count.previous_qty),
            actual_qty: toQty(count.actual_qty),
            delta_qty: toQty(count.delta_qty),
            reason: count.reason,
            occurred_on: dateOnly(count.occurred_on),
            created_by: count.created_by,
            created_at: count.created_at,
            reversed: count.corrections.length > 0,
        })),
        decisions: lot.decisions.map((decision) => ({
            slug: decision.slug,
            good_qty: toQty(decision.good_qty),
            reject_qty: toQty(decision.reject_qty),
            reason: decision.reason,
            notes: decision.notes,
            occurred_on: dateOnly(decision.occurred_on),
            created_by: decision.created_by,
            created_at: decision.created_at,
            reversed: decision.corrections.length > 0,
        })),
        corrections: row.corrections.filter((correction) => correctionLotId(correction) === lot.id).map((correction) => ({
            slug: correction.slug,
            kind: correction.kind,
            source_event_slug: sourceSlug(correction),
            reason: correction.reason,
            occurred_on: dateOnly(correction.occurred_on),
            created_by: correction.created_by,
            created_at: correction.created_at,
        })),
    });

    return {
        slug: row.slug,
        incoming_number: row.incoming_number,
        version: row.version,
        status: row.status,
        po: {
            slug: row.po.slug,
            po_number: row.po.po_number,
            category: purchaseCategoryOf(row.po.supplier),
            status: row.po.status,
            version: row.po.version,
        },
        supplier: { slug: row.po.supplier.slug, code: row.po.supplier.code, name: row.po.supplier.name },
        sj_number: row.sj_number,
        sj_date: dateOnly(row.sj_date),
        received_on: row.received_on ? dateOnly(row.received_on) : null,
        qc_warehouse: row.qc_warehouse,
        destination_warehouse: row.destination_warehouse,
        receipt: row.receipt,
        notes: row.notes,
        cancel_reason: row.cancel_reason,
        cancelled_by: row.cancelled_by,
        cancelled_at: row.cancelled_at,
        created_by: row.created_by,
        created_at: row.created_at,
        updated_at: row.updated_at,
        summary: {
            sj_qty: toQty(sumDecimal(row.items, (item) => item.sj_qty)),
            received_qty: toQty(sumDecimal(lots, (lot) => lot.received_qty)),
            accepted_qty: toQty(sumDecimal(lots, (lot) => lot.accepted_qty)),
            count_adjustment_qty: toQty(sumDecimal(lots, (lot) => lot.accepted_qty.minus(lot.received_qty))),
            good_qty: toQty(sumDecimal(lots, (lot) => lot.good_qty)),
            hold_qty: toQty(sumDecimal(lots, (lot) => lot.hold_qty)),
            reject_qty: toQty(sumDecimal(lots, (lot) => lot.reject_qty)),
            allocated_good_qty: toQty(sumDecimal(lots, (lot) => lot.allocated_good_qty)),
            permanent_issue_qty: toQty(sumDecimal(lots, (lot) => lot.issued_permanent_qty)),
            outstanding_loan_qty: toQty(sumDecimal(lots, (lot) => lot.loan_outstanding_qty)),
            handed_over_qty: toQty(sumDecimal(lots, (lot) => lot.handed_over_qty)),
            supplier_open_qty: toQty(supplierOpen),
            lot_count: lots.length,
            counted_lot_count: lots.filter((lot) => lot.counted_at !== null).length,
        },
        ...(detail && {
            items: row.items.map((item) => {
                const itemLots = item.lots.filter(isActiveLot);
                const accepted = sumDecimal(itemLots, (lot) => lot.accepted_qty);
                return {
                    slug: item.slug,
                    po_item_slug: item.po_item.slug,
                    rm: {
                        slug: item.po_item.rm.slug,
                        code: item.po_item.rm_code_snapshot ?? item.po_item.rm.barcode,
                        name: item.po_item.rm_name_snapshot || item.po_item.rm.name,
                        uom: item.uom_snapshot ?? item.po_item.rm.unit?.name ?? null,
                    },
                    sj_qty: toQty(item.sj_qty),
                    allocated_qty: toQty(item.allocated_qty),
                    received_qty: toQty(item.received_qty),
                    accepted_qty: toQty(accepted),
                    difference_qty: toQty(accepted.minus(item.sj_qty)),
                    lots: item.lots.map(mapLot),
                };
            }),
            timeline: row.audit_events.map((event) => ({
                slug: event.slug,
                event_type: event.event_type,
                lot_slug: event.lot?.slug ?? null,
                actor_email: event.actor_email,
                created_at: event.created_at,
            })),
            attachments: row.attachments.map((attachment) => toQcAttachment(attachment)),
        }),
    };
}

async function loadIncomingRows(client: QCClient, where: Prisma.QCIncomingWhereInput, page?: { skip: number; take: number; orderBy: Prisma.QCIncomingOrderByWithRelationInput[] }): Promise<IncomingRow[]> {
    return client.qCIncoming.findMany({ where, include: incomingInclude, ...(page && { skip: page.skip, take: page.take, orderBy: page.orderBy }) });
}

async function coverageFor(client: QCClient, rows: readonly IncomingRow[]): Promise<Map<string, SupplierCoverageRow>> {
    const coverage = await loadSupplierCoverageForItems(client, [...new Set(rows.flatMap((row) => row.items.map((item) => item.po_item_id)))]);
    return new Map(coverage.map((line) => [line.po_item_id, line]));
}

async function loadIncoming(client: QCClient, id: string): Promise<ResponseQCIncomingDTO> {
    const [row] = await loadIncomingRows(client, { id });
    if (!row) throw qcNotFound("Incoming QC tidak ditemukan");
    return mapIncoming(row, await coverageFor(client, [row]), true);
}

// ─── Locks and resolution ────────────────────────────────────────────────────
type LockedPo = {
    id: string;
    slug: string;
    status: PurchaseOrderStatus;
    version: number;
    destination_warehouse_id: string | null;
    source: "LOCAL" | "IMPORT";
    is_fragrance: boolean;
    supplier_deleted_at: Date | null;
};

async function lockPurchaseOrder(tx: QCClient, poId: string): Promise<LockedPo> {
    const [row] = await tx.$queryRaw<LockedPo[]>`
        SELECT po.id, po.slug, po.status, po.version, po.destination_warehouse_id,
            supplier.source, supplier.is_fragrance, supplier.deleted_at AS supplier_deleted_at
        FROM purchase_orders po
        JOIN suppliers supplier ON supplier.id = po.supplier_id
        WHERE po.id = ${poId}
        FOR UPDATE OF po, supplier
    `;
    if (!row) throw qcNotFound("PO tidak ditemukan");
    return row;
}

type LockedIncoming = { id: string; po_id: string; status: QCIncomingStatus; version: number; qc_warehouse_id: string; destination_warehouse_id: string; sj_date: Date };

async function lockIncoming(tx: QCClient, id: string): Promise<LockedIncoming> {
    const [row] = await tx.$queryRaw<LockedIncoming[]>`
        SELECT id, po_id, status, version, qc_warehouse_id, destination_warehouse_id, sj_date
        FROM qc_incomings WHERE id = ${id}::uuid FOR UPDATE
    `;
    if (!row) throw qcNotFound("Incoming QC tidak ditemukan");
    return row;
}

async function findIncomingIdentity(slug: string): Promise<{ id: string; po_id: string }> {
    const identity = await prisma.qCIncoming.findUnique({ where: { slug }, select: { id: true, po_id: true } });
    if (!identity) throw qcNotFound("Incoming QC tidak ditemukan");
    return identity;
}

function assertReceivablePo(po: LockedPo): void {
    if (!RECEIVABLE_PO_STATUSES.includes(po.status)) throw stateInvalid("Status PO tidak dapat menerima kedatangan");
    if (po.supplier_deleted_at !== null) throw stateInvalid("Supplier PO sudah tidak aktif");
}

const invalidQcWarehouse = () => new BadRequestError("Gudang penerimaan wajib gudang QC_INCOMING bertipe RAW_MATERIAL", "WAREHOUSE_STOCK_ROLE_INVALID");

/** QC warehouse from the request and RM destination from the PO, both under the share lock. */
async function resolveWarehouses(tx: QCClient, po: LockedPo, qcSlug: string, destinationSlug: string | undefined): Promise<{ qcId: string; destinationId: string }> {
    const qc = await tx.warehouse.findUnique({ where: { slug: qcSlug }, select: { id: true } });
    if (!qc) throw qcNotFound("Gudang QC tidak ditemukan");
    if (!po.destination_warehouse_id) throw stateInvalid("PO belum memiliki gudang tujuan");
    // Share locks in id order, then the committed role and archive state (lock order in lib/stock-ledger.ts).
    for (const id of [qc.id, po.destination_warehouse_id].sort()) await lockStockWarehouse(tx, id);
    const rows = await tx.warehouse.findMany({
        where: { id: { in: [qc.id, po.destination_warehouse_id] } },
        select: { id: true, slug: true, type: true, stock_role: true, deleted_at: true },
    });
    const qcRow = rows.find((row) => row.id === qc.id);
    const destination = rows.find((row) => row.id === po.destination_warehouse_id);
    if (!qcRow || qcRow.deleted_at !== null) throw qcNotFound("Gudang QC tidak ditemukan");
    if (qcRow.stock_role !== "QC_INCOMING" || !qcRow.type.includes("RAW_MATERIAL")) throw invalidQcWarehouse();
    if (!destination || destination.deleted_at !== null || destination.stock_role !== "STANDARD" || !destination.type.includes("RAW_MATERIAL")) {
        throw destinationMismatch("Gudang tujuan PO wajib gudang STANDARD bertipe RAW_MATERIAL");
    }
    if (destinationSlug !== undefined && destinationSlug !== destination.slug) {
        throw destinationMismatch("Gudang tujuan harus sama dengan gudang tujuan PO");
    }
    return { qcId: qcRow.id, destinationId: destination.id };
}

type ResolvedPoItem = { id: string; slug: string; rm_id: string; rm_uom_snapshot: string | null };

async function resolvePoItems(tx: QCClient, poId: string, slugs: readonly string[]): Promise<ResolvedPoItem[]> {
    const items = await tx.purchaseOrderItem.findMany({
        where: { po_id: poId, slug: { in: [...slugs] } },
        select: { id: true, slug: true, rm_id: true, rm_uom_snapshot: true, rm: { select: { deleted_at: true } } },
    });
    if (items.length !== new Set(slugs).size) throw qcNotFound("Item PO tidak ditemukan pada PO ini");
    if (items.some((item) => item.rm.deleted_at !== null)) throw stateInvalid("Raw Material PO sudah tidak aktif");
    return items.map(({ id, slug, rm_id, rm_uom_snapshot }) => ({ id, slug, rm_id, rm_uom_snapshot }));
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
        const remaining = (line?.open_qty ?? new Prisma.Decimal(0)).minus(others);
        if (remaining.lte(0)) throw quantityMismatch(`Item PO ${item.slug} tidak memiliki sisa yang dapat dialokasikan`);
        const sjQty = new Prisma.Decimal(requested.find((row) => row.po_item_slug === item.slug)!.sj_qty);
        allocation.set(item.id, Prisma.Decimal.min(sjQty, remaining));
    }
    return allocation;
}

const itemsHash = (items: readonly IncomingItemInput[] | undefined) =>
    items?.map((item) => ({ po_item_slug: item.po_item_slug, sj_qty: new Prisma.Decimal(item.sj_qty).toFixed(2) }))
        .sort((left, right) => left.po_item_slug.localeCompare(right.po_item_slug));

type Outcome = { id: string; replayed: boolean };

/** Settles one Incoming transaction; a concurrent identical request that committed first becomes a replay. */
async function settleMutation(idempotency: QCIdempotency, run: () => Promise<Outcome>): Promise<IncomingResult> {
    try {
        const outcome = await run();
        return { incoming: await loadIncoming(prisma, outcome.id), replayed: outcome.replayed };
    } catch (err) {
        if (isConcurrentUniqueViolation(err)) {
            const replay = await findQcReplay(prisma, idempotency);
            if (replay?.incoming_id) return { incoming: await loadIncoming(prisma, replay.incoming_id), replayed: true };
            throw postingConflict();
        }
        throw err;
    }
}

async function replayBeforeTransaction(idempotency: QCIdempotency): Promise<IncomingResult | null> {
    const replay = await findQcReplay(prisma, idempotency);
    return replay?.incoming_id ? { incoming: await loadIncoming(prisma, replay.incoming_id), replayed: true } : null;
}

// ─── Read ────────────────────────────────────────────────────────────────────
export const list = async (query: QueryQCIncomingDTO, actor: QCActor): Promise<PaginatedResponse<ResponseQCIncomingDTO, QueryQCIncomingDTO>> => {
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
        // Prefix search on the indexed numbers.
        and.push({ OR: [{ incoming_number: { startsWith: query.search.toUpperCase() } }, { sj_number: { startsWith: query.search } }] });
    }
    const where: Prisma.QCIncomingWhereInput = { AND: and };
    const [rows, total] = await Promise.all([
        loadIncomingRows(prisma, where, { skip, take, orderBy: [{ [query.sortBy]: query.sortOrder }, { id: "asc" }] }),
        prisma.qCIncoming.count({ where }),
    ]);
    const coverage = await coverageFor(prisma, rows);
    return { items: rows.map((row) => mapIncoming(row, coverage, false)), total, page: query.page, take, query };
};

export const detail = async (slug: string, actor: QCActor): Promise<ResponseQCIncomingDTO> => {
    const [row] = await loadIncomingRows(prisma, { slug });
    if (!row) throw qcNotFound("Incoming QC tidak ditemukan");
    assertPurchaseCategory(actor, row.po.supplier, "read");
    return mapIncoming(row, await coverageFor(prisma, [row]), true);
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
    const replay = await replayBeforeTransaction(idempotency);
    if (replay) return replay;
    const po = await prisma.purchaseOrder.findUnique({ where: { slug: data.po_slug }, select: { id: true } });
    if (!po) throw qcNotFound("PO tidak ditemukan");

    return settleMutation(idempotency, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        const locked = await lockPurchaseOrder(tx, po.id);
        assertPurchaseCategory(actor, locked, "receive");
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.incoming_id) return { id: concurrent.incoming_id, replayed: true };
        if (locked.version !== data.expected_po_version) throw staleVersion();
        assertReceivablePo(locked);
        const [incomingNumber] = await nextQcNumbers(tx, "QCI");
        const warehouses = await resolveWarehouses(tx, locked, data.qc_warehouse_slug, data.destination_warehouse_slug);
        const items = await resolvePoItems(tx, locked.id, data.items.map((item) => item.po_item_slug));
        const allocation = await allocateRemaining(tx, items, data.items, new Map());

        const incoming = await tx.qCIncoming.create({
            data: {
                slug: `qci-${crypto.randomUUID()}`,
                incoming_number: incomingNumber!,
                po_id: locked.id,
                qc_warehouse_id: warehouses.qcId,
                destination_warehouse_id: warehouses.destinationId,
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
        return { id: incoming.id, replayed: false };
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
    const replay = await replayBeforeTransaction(idempotency);
    if (replay) return replay;
    const identity = await findIncomingIdentity(slug);

    return settleMutation(idempotency, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        const po = await lockPurchaseOrder(tx, identity.po_id);
        assertPurchaseCategory(actor, po, "receive");
        const incoming = await lockIncoming(tx, identity.id);
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.incoming_id) return { id: concurrent.incoming_id, replayed: true };
        if (incoming.version !== data.expected_version) throw staleVersion();
        if (incoming.status !== "AWAITING_RECEIPT") throw stateInvalid("Incoming hanya dapat diubah sebelum diterima");

        let qcWarehouseId = incoming.qc_warehouse_id;
        if (data.qc_warehouse_slug !== undefined) {
            qcWarehouseId = (await resolveWarehouses(tx, po, data.qc_warehouse_slug, undefined)).qcId;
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
        return { id: incoming.id, replayed: false };
    }, TX_OPTIONS));
};

export const cancel = async (slug: string, data: CancelIncomingInput, actor: QCActor): Promise<IncomingResult> => {
    const reason = data.reason.trim();
    const idempotency: QCIdempotency = {
        scope: qcScope("QC_INCOMING_CANCEL", actor.id),
        key: data.idempotency_key,
        hash: qcRequestHash({ slug, expected_version: data.expected_version, reason }),
    };
    const replay = await replayBeforeTransaction(idempotency);
    if (replay) return replay;
    const identity = await findIncomingIdentity(slug);

    return settleMutation(idempotency, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        const po = await lockPurchaseOrder(tx, identity.po_id);
        assertPurchaseCategory(actor, po, "receive");
        const incoming = await lockIncoming(tx, identity.id);
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.incoming_id) return { id: concurrent.incoming_id, replayed: true };
        if (incoming.status !== "AWAITING_RECEIPT") {
            throw stateInvalid("Incoming yang sudah diterima atau dibatalkan tidak dapat dibatalkan; gunakan koreksi penerimaan");
        }
        if (incoming.version !== data.expected_version) throw staleVersion();
        // Cancel releases the active allocation of PO remaining quantity.
        await tx.qCIncomingItem.updateMany({ where: { incoming_id: incoming.id }, data: { allocated_qty: 0 } });
        await tx.qCIncoming.update({
            where: { id: incoming.id },
            data: { status: "CANCELLED", cancel_reason: reason, cancelled_by: actor.email, cancelled_at: new Date(), version: { increment: 1 } },
        });
        await writeAuditEvents(tx, [{
            event_type: "INCOMING_CANCELLED",
            owner: { incoming_id: incoming.id },
            actor,
            idempotency,
            payload: { reason },
        }]);
        return { id: incoming.id, replayed: false };
    }, TX_OPTIONS));
};

// ─── Receive into QC HOLD (Q05) ──────────────────────────────────────────────
const receiveItemsHash = (items: ReceiveIncomingInput["items"]) =>
    items.map((item) => ({
        po_item_slug: item.po_item_slug,
        received_qty: new Prisma.Decimal(item.received_qty).toFixed(2),
        over_receipt_reason: item.over_receipt_reason?.trim() || null,
        supplier_batch: item.supplier_batch?.trim() || null,
    })).sort((left, right) => `${left.po_item_slug}|${left.supplier_batch ?? ""}`.localeCompare(`${right.po_item_slug}|${right.supplier_batch ?? ""}`));

/**
 * Receives the physical arrival into HOLD at the QC warehouse in one transaction: the PO receipt
 * (warehouse = QC warehouse, receipt_date = received_on), one lot and one receipt item per received row,
 * the HOLD posting, the consumed allocation, the PO status, and the audit event. The PO destination stays RM.
 */
export const receive = async (slug: string, data: ReceiveIncomingInput, actor: QCActor): Promise<IncomingResult> => {
    const idempotency: QCIdempotency = {
        scope: qcScope("QC_INCOMING_RECEIVE", actor.id),
        key: data.idempotency_key,
        hash: qcRequestHash({
            slug,
            expected_version: data.expected_version,
            expected_po_version: data.expected_po_version,
            received_on: data.received_on,
            notes: data.notes?.trim() || null,
            items: receiveItemsHash(data.items),
        }),
    };
    const replay = await replayBeforeTransaction(idempotency);
    if (replay) return replay;
    const receivedOn = resolveBusinessDate(data.received_on);
    const identity = await findIncomingIdentity(slug);

    return settleMutation(idempotency, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        const po = await lockPurchaseOrder(tx, identity.po_id);
        assertPurchaseCategory(actor, po, "receive");
        const incoming = await lockIncoming(tx, identity.id);
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.incoming_id) return { id: concurrent.incoming_id, replayed: true };
        if (incoming.status !== "AWAITING_RECEIPT") throw stateInvalid("Incoming sudah diterima atau dibatalkan");
        if (incoming.version !== data.expected_version) throw staleVersion();
        if (po.version !== data.expected_po_version) throw staleVersion();
        assertReceivablePo(po);
        if (receivedOn.date < incoming.sj_date) {
            throw new BadRequestError("Tanggal terima tidak boleh sebelum tanggal SJ", "STOCK_DATE_INVALID");
        }

        const incomingItems = await tx.qCIncomingItem.findMany({
            where: { incoming_id: incoming.id },
            select: { id: true, po_item_id: true, rm_id: true, allocated_qty: true, received_qty: true, po_item: { select: { slug: true } } },
        });
        const itemBySlug = new Map(incomingItems.map((item) => [item.po_item.slug, item]));
        if (data.items.some((row) => !itemBySlug.has(row.po_item_slug))) {
            throw quantityMismatch("Item penerimaan tidak terdapat pada Incoming ini");
        }

        // Over-receipt guard per PO item: remaining = supplier open − allocations of other active Incoming.
        const coverage = new Map((await loadSupplierCoverageForItems(tx, incomingItems.map((item) => item.po_item_id))).map((row) => [row.po_item_id, row]));
        for (const item of incomingItems) {
            const rows = data.items.filter((row) => row.po_item_slug === item.po_item.slug);
            if (rows.length === 0) continue;
            const line = coverage.get(item.po_item_id);
            const remaining = (line?.open_qty ?? new Prisma.Decimal(0))
                .minus((line?.active_incoming_qty ?? new Prisma.Decimal(0)).minus(item.allocated_qty));
            const total = sumDecimal(rows, (row) => row.received_qty);
            const check = classifyOverReceipt(remaining, total, rows.every((row) => Boolean(row.over_receipt_reason?.trim())));
            if (check === "NO_REMAINING") throw quantityMismatch(`Item PO ${item.po_item.slug} sudah tidak memiliki sisa yang dapat diterima`);
            if (check === "REASON_REQUIRED") throw quantityMismatch(`Alasan over-receipt wajib diisi untuk item PO ${item.po_item.slug}`);
            if (check === "OVER_TOLERANCE") throw quantityMismatch(`Qty over-receipt item PO ${item.po_item.slug} melebihi toleransi 10%`);
        }

        // Document locks (receipt sequence, lot numbers), then the warehouse share lock and the ledger.
        const receiptNumber = await nextPurchaseReceiptNumber(tx, receivedOn.period);
        const lotCodes = await nextQcNumbers(tx, "LOT", data.items.length);
        if ((await lockStockWarehouse(tx, incoming.qc_warehouse_id)) !== "QC_INCOMING") throw invalidQcWarehouse();

        const receiptId = crypto.randomUUID();
        await tx.purchaseReceipt.create({
            data: {
                id: receiptId,
                slug: `receipt-${crypto.randomUUID()}`,
                receipt_number: receiptNumber,
                po_id: po.id,
                warehouse_id: incoming.qc_warehouse_id,
                type: "RECEIPT",
                receipt_date: receivedOn.date,
                idempotency_key: data.idempotency_key,
                request_hash: idempotency.hash,
                po_version: po.version + 1,
                notes: data.notes?.trim() || null,
                created_by: actor.email,
            },
        });
        const postingGroupId = crypto.randomUUID();
        const rows = data.items.map((row, index) => {
            const item = itemBySlug.get(row.po_item_slug)!;
            return { row, item, lotId: crypto.randomUUID(), receiptItemId: crypto.randomUUID(), lotCode: lotCodes[index]! };
        });
        const postings = await postStockEntries(tx, rows.map(({ row, item }) => ({
            entity_type: "RM",
            entity_id: item.rm_id,
            location_id: incoming.qc_warehouse_id,
            stock_condition: "HOLD",
            period_month: receivedOn.period,
            delta: row.received_qty,
        })), { posting_group_id: postingGroupId, actor: actor.email, reason: `QC receive ${receiptNumber}` });
        await tx.purchaseReceiptItem.createMany({
            data: rows.map(({ row, item, receiptItemId }, index) => ({
                id: receiptItemId,
                slug: `receipt-item-${crypto.randomUUID()}`,
                receipt_id: receiptId,
                po_id: po.id,
                po_item_id: item.po_item_id,
                type: "RECEIPT",
                qty: row.received_qty,
                missing_qty: 0,
                over_receipt_reason: row.over_receipt_reason?.trim() || null,
                stock_movement_id: postings[index]!.movement_id,
                created_by: actor.email,
            })),
        });
        await tx.qCLot.createMany({
            data: rows.map(({ row, item, lotId, receiptItemId, lotCode }) => ({
                id: lotId,
                slug: `qcl-${crypto.randomUUID()}`,
                lot_code: lotCode,
                incoming_id: incoming.id,
                incoming_item_id: item.id,
                po_item_id: item.po_item_id,
                rm_id: item.rm_id,
                qc_warehouse_id: incoming.qc_warehouse_id,
                destination_warehouse_id: incoming.destination_warehouse_id,
                supplier_batch: row.supplier_batch?.trim() || null,
                receipt_item_id: receiptItemId,
                received_qty: row.received_qty,
                accepted_qty: row.received_qty,
                hold_qty: row.received_qty,
            })),
        });
        // Receive consumes the allocation of every item; items that did not arrive return to the PO remainder.
        const receivedByItem = incomingItems.map((item) => Prisma.sql`(${item.id}::uuid, ${sumDecimal(
            rows.filter((entry) => entry.item.id === item.id), (entry) => entry.row.received_qty,
        ).toFixed(2)}::numeric)`);
        await tx.$executeRaw`
            UPDATE qc_incoming_items AS item
            SET allocated_qty = 0, received_qty = item.received_qty + received.qty, updated_at = NOW()
            FROM (VALUES ${Prisma.join(receivedByItem)}) AS received(id, qty)
            WHERE item.id = received.id
        `;
        await tx.qCIncoming.update({
            where: { id: incoming.id },
            data: { status: "QUANTITY_CHECK", received_on: receivedOn.date, receipt_id: receiptId, version: { increment: 1 } },
        });
        const status = await loadPurchaseOrderCoverageStatus(tx, po.id);
        const poUpdate = await tx.purchaseOrder.updateMany({
            where: { id: po.id, version: data.expected_po_version },
            data: { status, version: { increment: 1 }, updated_by: actor.email },
        });
        if (poUpdate.count !== 1) throw staleVersion();
        await writeAuditEvents(tx, [
            {
                event_type: "INCOMING_RECEIVED",
                owner: { incoming_id: incoming.id },
                actor,
                idempotency,
                posting_group_id: postingGroupId,
                source_type: "PURCHASE_RECEIPT",
                source_id: receiptId,
                payload: { receipt_number: receiptNumber, received_on: receivedOn.value, items: receiveItemsHash(data.items) },
            },
        ]);
        return { id: incoming.id, replayed: false };
    }, TX_OPTIONS));
};
