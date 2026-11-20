import { createHash } from "node:crypto";
import { Prisma, type PurchaseOrderStatus, type QCDestinationKind, type QCIncomingStatus } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { assertDocumentFile, DOCUMENT_FILE_MAX_BYTES, type DocumentFileMime } from "../../../../lib/document-file.js";
import { AppError, BadRequestError, PayloadTooLargeError, ValidationError } from "../../../../lib/errors.js";
import { logger } from "../../../../lib/logger.js";
import { deleteObject, putObject } from "../../../../lib/s3.js";
import { warehouseDestinationKind } from "../../../../lib/warehouse-destination.js";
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
    assertFgWholeQuantities,
    assertPurchaseCategory,
    dateOnly,
    downstreamExists,
    hasDownstream,
    insufficientBalance,
    lockLots,
    refreshIncomingStatuses,
    serverBusinessDate,
    type LockedLot,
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
    sjDocumentRequired,
    staleVersion,
    stateInvalid,
    storeQcResult,
    sumDecimal,
    supplierCategoryWhere,
    toQcAttachment,
    toQcResultJson,
    toQty,
    writeAuditEvents,
    destinationMismatch,
    type PurchaseCategoryAction,
    type QCActor,
    type QCClient,
    type QCIdempotency,
    type QCReplay,
} from "../internal/qc.shared.js";
import {
    QC_INCOMING_CREATE_MAX_FILES,
    QC_INCOMING_CREATE_MAX_TOTAL_BYTES,
    ResponseQCIncomingSchema,
    type QueryQCIncomingDTO,
    type ResponseQCIncomingDTO,
} from "./incoming.schema.js";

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
    // BR1: at least one Surat Jalan file; the service checks it. At most 5 files in total, 100 MB in total (BR9).
    sj_files: File[];
    packing_list_files?: File[] | undefined;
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
export type CountIncomingInput = {
    expected_version: number;
    expected_po_version: number;
    idempotency_key: string;
    count_items: Array<{
        lot_slug: string;
        expected_lot_version: number;
        matches_sj: boolean;
        actual_qty?: number | undefined;
        reason?: string | undefined;
        over_receipt_reason?: string | undefined;
    }>;
};
export type DecideIncomingInput = {
    expected_version: number;
    idempotency_key: string;
    decision_items: Array<{
        lot_slug: string;
        expected_lot_version: number;
        good_qty: number;
        reject_qty: number;
        reason?: string | undefined;
        notes?: string | undefined;
    }>;
};
export type CorrectIncomingInput = {
    expected_version: number;
    expected_po_version?: number | undefined;
    idempotency_key: string;
    correction_kind: "RECEIVE" | "COUNT" | "DECISION";
    source_event_slug: string;
    reason: string;
};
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

// ─── Response projection (list rows and detail) ──────────────────────────────
// The list projection loads only the header and the lot balances of the summary. The detail adds the item
// references, counts, decisions, corrections, audit events, and attachments.
const incomingListInclude = {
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
        include: { lots: { orderBy: { lot_code: "asc" }, include: { receive_corrections: { select: { id: true } } } } },
    },
} satisfies Prisma.QCIncomingInclude;

const incomingInclude = {
    ...incomingListInclude,
    items: {
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        include: {
            po_item: {
                select: {
                    slug: true, rm_code_snapshot: true, rm_name_snapshot: true, rm_uom_snapshot: true,
                    rm: { select: { slug: true, barcode: true, name: true, unit: { select: { name: true } }, paired_fg: { select: { code: true, name: true } } } },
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

type IncomingListRow = Prisma.QCIncomingGetPayload<{ include: typeof incomingListInclude }>;
type IncomingRow = Prisma.QCIncomingGetPayload<{ include: typeof incomingInclude }>;
type LotRow = IncomingRow["items"][number]["lots"][number];

const isActiveLot = (lot: Pick<LotRow, "receive_corrections">) => lot.receive_corrections.length === 0;

/** List row: header and summary without the detail sections. */
function mapIncomingSummary(row: IncomingListRow, coverageByItem: Map<string, SupplierCoverageRow>): ResponseQCIncomingDTO {
    const lots = row.items.flatMap((item) => item.lots).filter(isActiveLot);
    const supplierOpen = sumDecimal(
        [...new Set(row.items.map((item) => item.po_item_id))],
        (poItemId) => coverageByItem.get(poItemId)?.open_qty ?? 0,
    );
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
        destination_kind: row.destination_kind,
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
    };
}

function mapIncoming(row: IncomingRow, coverageByItem: Map<string, SupplierCoverageRow>): ResponseQCIncomingDTO {
    const allLots = row.items.flatMap((item) => item.lots);
    const sourceSlug = (correction: IncomingRow["corrections"][number]) =>
        correction.kind === "RECEIVE"
            ? allLots.find((lot) => lot.id === correction.lot?.id)?.slug ?? ""
            : correction.kind === "COUNT" ? correction.count?.slug ?? "" : correction.decision?.slug ?? "";
    const correctionLotId = (correction: IncomingRow["corrections"][number]) =>
        correction.lot?.id ?? correction.count?.lot_id ?? correction.decision?.lot_id ?? null;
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
        ...mapIncomingSummary(row, coverageByItem),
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
                // README handover-to-fg: an FG incoming shows the paired FG each lot becomes.
                lots: item.lots.map((lot) => ({
                    ...mapLot(lot),
                    fg: row.destination_kind === "FG" && item.po_item.rm.paired_fg
                        ? { code: item.po_item.rm.paired_fg.code, name: item.po_item.rm.paired_fg.name }
                        : null,
                })),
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
    };
}

async function loadIncomingRows(client: QCClient, where: Prisma.QCIncomingWhereInput): Promise<IncomingRow[]> {
    return client.qCIncoming.findMany({ where, include: incomingInclude });
}

async function coverageFor(client: QCClient, rows: readonly IncomingListRow[]): Promise<Map<string, SupplierCoverageRow>> {
    const coverage = await loadSupplierCoverageForItems(client, [...new Set(rows.flatMap((row) => row.items.map((item) => item.po_item_id)))]);
    return new Map(coverage.map((line) => [line.po_item_id, line]));
}

async function loadIncoming(client: QCClient, id: string): Promise<ResponseQCIncomingDTO> {
    const [row] = await loadIncomingRows(client, { id });
    if (!row) throw qcNotFound("Incoming QC tidak ditemukan");
    return mapIncoming(row, await coverageFor(client, [row]));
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

type LockedIncoming = { id: string; po_id: string; status: QCIncomingStatus; version: number; qc_warehouse_id: string; destination_warehouse_id: string; destination_kind: QCDestinationKind; sj_date: Date };

async function lockIncoming(tx: QCClient, id: string): Promise<LockedIncoming> {
    const [row] = await tx.$queryRaw<LockedIncoming[]>`
        SELECT id, po_id, status, version, qc_warehouse_id, destination_warehouse_id, destination_kind, sj_date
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
async function resolveWarehouses(tx: QCClient, po: LockedPo, qcSlug: string, destinationSlug: string | undefined): Promise<{ qcId: string; destinationId: string; destinationKind: QCDestinationKind }> {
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
    // README handover-to-fg BR3: an RM warehouse, or an FG-only warehouse for Kertas Tester (the PO checked its items).
    const destinationKind = destination ? warehouseDestinationKind(destination) : null;
    if (!destination || destinationKind === null) {
        throw destinationMismatch("Gudang tujuan PO wajib gudang STANDARD bertipe RAW_MATERIAL atau FG");
    }
    if (destinationSlug !== undefined && destinationSlug !== destination.slug) {
        throw destinationMismatch("Gudang tujuan harus sama dengan gudang tujuan PO");
    }
    return { qcId: qcRow.id, destinationId: destination.id, destinationKind };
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

/** The first result of the mutation, or null when a concurrent identical request committed first. */
type Outcome = ResponseQCIncomingDTO | null;

/** Loads the result in the mutation transaction and stores it with the idempotency key (contract §4). */
async function storeResult(tx: QCClient, idempotency: QCIdempotency, id: string): Promise<Outcome> {
    const result = await loadIncoming(tx, id);
    await storeQcResult(tx, idempotency, result);
    return result;
}

/** The actor and the Purchase category action that the operation needs; a replay checks them again. */
type ReplayAccess = { actor: QCActor; action: PurchaseCategoryAction };

/** The stored first result returns only while the actor still holds the category key of the operation. */
async function loadReplay(replay: QCReplay & { incoming_id: string }, access: ReplayAccess): Promise<IncomingResult> {
    const row = await prisma.qCIncoming.findUnique({
        where: { id: replay.incoming_id },
        select: { po: { select: { supplier: { select: { is_fragrance: true, source: true } } } } },
    });
    if (!row) throw qcNotFound("Incoming QC tidak ditemukan");
    assertPurchaseCategory(access.actor, row.po.supplier, access.action);
    return { incoming: ResponseQCIncomingSchema.parse(replay.result), replayed: true };
}

/** Settles one mutation; a concurrent identical request that committed first becomes a replay of its stored result. */
async function settleMutation(idempotency: QCIdempotency, access: ReplayAccess, run: () => Promise<Outcome>): Promise<IncomingResult> {
    let incoming: Outcome;
    try {
        incoming = await run();
    } catch (err) {
        if (!isConcurrentUniqueViolation(err)) throw err;
        incoming = null;
    }
    if (incoming) return { incoming, replayed: false };
    const replay = await storedReplay(idempotency, access);
    if (!replay) throw postingConflict();
    return replay;
}

async function storedReplay(idempotency: QCIdempotency, access: ReplayAccess): Promise<IncomingResult | null> {
    const replay = await findQcReplay(prisma, idempotency);
    return replay?.incoming_id ? loadReplay({ ...replay, incoming_id: replay.incoming_id }, access) : null;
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
        prisma.qCIncoming.findMany({
            where, include: incomingListInclude, skip, take, orderBy: [{ [query.sortBy]: query.sortOrder }, { id: "asc" }],
        }),
        prisma.qCIncoming.count({ where }),
    ]);
    const coverage = await coverageFor(prisma, rows);
    return { items: rows.map((row) => mapIncomingSummary(row, coverage)), total, page: query.page, take, query };
};

export const detail = async (slug: string, actor: QCActor): Promise<ResponseQCIncomingDTO> => {
    const [row] = await loadIncomingRows(prisma, { slug });
    if (!row) throw qcNotFound("Incoming QC tidak ditemukan");
    assertPurchaseCategory(actor, row.po.supplier, "read");
    return mapIncoming(row, await coverageFor(prisma, [row]));
};

// ─── Surat Jalan files of the create (BR1, BR2, BR9) ─────────────────────────
type ArrivalFileKind = "SURAT_JALAN" | "PACKING_LIST";
type ArrivalFileEntry = { kind: ArrivalFileKind; field: string; index: number; file: File };
// SF3: a read file keeps its bytes, name, and size only. The File reference is not kept, so the service holds one copy.
type ArrivalFile = { kind: ArrivalFileKind; name: string; size: number; buffer: Buffer; sha256: string; mime: DocumentFileMime; extension: string };
type StoredArrivalFile = ArrivalFile & { key: string };

const arrivalFilesTooLarge = (message: string) => new PayloadTooLargeError(message, "DOCUMENT_FILE_TOO_LARGE");

// A per-file error names its part and its index inside that part; count and total errors have no path.
const atFile = (error: AppError, field: string, index: number) =>
    new ValidationError(error.message, [{ path: [field, index], message: error.message }], error.statusCode, error.code);

/**
 * Checks the count and the sizes before any byte is read: one Surat Jalan file at least (BR1), at most 5 files and
 * 100 MB in total (BR9). The sizes come from the File objects, so an oversize request never reaches the buffer copy.
 */
function checkArrivalFiles(data: CreateIncomingInput): ArrivalFileEntry[] {
    const packing = data.packing_list_files ?? [];
    if (data.sj_files.length === 0) {
        // The path names the part, so the screen shows the message at the Surat Jalan area.
        const missing = sjDocumentRequired("File Surat Jalan wajib dilampirkan");
        throw new ValidationError(missing.message, [{ path: ["sj_files"], message: missing.message }], missing.statusCode, missing.code);
    }
    if (data.sj_files.length + packing.length > QC_INCOMING_CREATE_MAX_FILES) {
        throw new BadRequestError(`Maksimal ${QC_INCOMING_CREATE_MAX_FILES} file per kedatangan`, "DOCUMENT_LIMIT_REACHED");
    }
    const entries = [
        ...data.sj_files.map((file, index) => ({ kind: "SURAT_JALAN" as const, field: "sj_files", index, file })),
        ...packing.map((file, index) => ({ kind: "PACKING_LIST" as const, field: "packing_list_files", index, file })),
    ];
    for (const { field, index, file } of entries) {
        if (file.size > DOCUMENT_FILE_MAX_BYTES) throw atFile(arrivalFilesTooLarge("Ukuran file maksimal 50 MB"), field, index);
    }
    if (entries.reduce((total, { file }) => total + file.size, 0) > QC_INCOMING_CREATE_MAX_TOTAL_BYTES) {
        throw arrivalFilesTooLarge("Total ukuran file per kedatangan maksimal 100 MB");
    }
    return entries;
}

/** Reads each file once and checks its content: PDF, JPEG, PNG, or WebP by its bytes. SF1: runs after the PO checks. */
function readArrivalFiles(entries: readonly ArrivalFileEntry[]): Promise<ArrivalFile[]> {
    return Promise.all(entries.map(async ({ kind, field, index, file }): Promise<ArrivalFile> => {
        const buffer = Buffer.from(await file.arrayBuffer());
        try {
            const detected = assertDocumentFile(buffer, file.type, file.size);
            return { kind, name: file.name, size: file.size, buffer, sha256: createHash("sha256").update(buffer).digest("hex"), mime: detected.mime, extension: detected.extension };
        } catch (error) {
            throw error instanceof AppError ? atFile(error, field, index) : error;
        }
    }));
}

/** The files in the request hash: type, name, size, and the SHA-256 of the content, in a stable order (S11). */
const arrivalFilesHash = (files: readonly ArrivalFile[]) =>
    files
        .map((item) => ({ kind: item.kind, original_name: item.name.slice(0, 255), mime_type: item.mime, size_bytes: item.size, sha256: item.sha256 }))
        .sort((left, right) => `${left.kind}:${left.sha256}:${left.original_name}`.localeCompare(`${right.kind}:${right.sha256}:${right.original_name}`));

const discardArrivalObjects = (keys: readonly string[]) =>
    Promise.all(keys.map((key) => deleteObject(key).catch(() => logger.warn("orphan QC attachment object", { key }))));

/** Stores every file under the new arrival id. When one put fails, the objects already stored go away and the error rises. */
async function storeArrivalFiles(incomingId: string, files: readonly ArrivalFile[]): Promise<StoredArrivalFile[]> {
    const stored = files.map((item): StoredArrivalFile => ({ ...item, key: `qc-attachments/incoming/${incomingId}/${crypto.randomUUID()}.${item.extension}` }));
    const settled = await Promise.allSettled(stored.map((item) => putObject(item.key, item.buffer, item.mime)));
    const failed = settled.find((result): result is PromiseRejectedResult => result.status === "rejected");
    if (failed) {
        await discardArrivalObjects(stored.filter((_item, index) => settled[index]?.status === "fulfilled").map((item) => item.key));
        throw failed.reason;
    }
    return stored;
}

// ─── Create, edit, cancel ────────────────────────────────────────────────────
export const create = async (data: CreateIncomingInput, actor: QCActor): Promise<IncomingResult> => {
    const entries = checkArrivalFiles(data);
    // SF1: the PO lookup and the category check come before any byte is read or hashed.
    const po = await prisma.purchaseOrder.findUnique({
        where: { slug: data.po_slug },
        select: { id: true, status: true, version: true, supplier: { select: { is_fragrance: true, source: true } } },
    });
    if (!po) throw qcNotFound("PO tidak ditemukan");
    // An early check keeps a forbidden actor away from the file work; the transaction repeats it under the PO lock.
    assertPurchaseCategory(actor, po.supplier, "receive");
    const files = await readArrivalFiles(entries);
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
            files: arrivalFilesHash(files),
        }),
    };
    const replay = await storedReplay(idempotency, { actor, action: "receive" });
    if (replay) return replay;
    // SF2: one cheap read keeps a stale or closed PO away from storage. The transaction stays the authority.
    if (po.version !== data.expected_po_version) throw staleVersion();
    if (!RECEIVABLE_PO_STATUSES.includes(po.status)) throw stateInvalid("Status PO tidak dapat menerima kedatangan");

    // The objects go to storage before the transaction, as the upload does. Any failure after that, and a replay that
    // lost the race, deletes them: no arrival exists without its files, and no object stays without an arrival (BR2).
    const incomingId = crypto.randomUUID();
    const stored = await storeArrivalFiles(incomingId, files);
    try {
        const result = await settleMutation(idempotency, { actor, action: "receive" }, () => prisma.$transaction(async (tx): Promise<Outcome> => {
            const locked = await lockPurchaseOrder(tx, po.id);
            assertPurchaseCategory(actor, locked, "receive");
            const concurrent = await findQcReplay(tx, idempotency);
            if (concurrent?.incoming_id) return null;
            if (locked.version !== data.expected_po_version) throw staleVersion();
            assertReceivablePo(locked);
            const [incomingNumber] = await nextQcNumbers(tx, "QCI");
            const warehouses = await resolveWarehouses(tx, locked, data.qc_warehouse_slug, data.destination_warehouse_slug);
            const items = await resolvePoItems(tx, locked.id, data.items.map((item) => item.po_item_slug));
            const allocation = await allocateRemaining(tx, items, data.items, new Map());
            return createIncomingRows(tx, { data, actor, idempotency, incomingId, incomingNumber: incomingNumber!, locked, warehouses, items, allocation, stored });
        }, TX_OPTIONS));
        if (result.replayed) await discardArrivalObjects(stored.map((item) => item.key));
        return result;
    } catch (error) {
        await discardArrivalObjects(stored.map((item) => item.key));
        throw error;
    }
};

type CreateRows = {
    data: CreateIncomingInput;
    actor: QCActor;
    idempotency: QCIdempotency;
    incomingId: string;
    incomingNumber: string;
    locked: LockedPo;
    warehouses: { qcId: string; destinationId: string; destinationKind: QCDestinationKind };
    items: readonly ResolvedPoItem[];
    allocation: Map<string, Prisma.Decimal>;
    stored: readonly StoredArrivalFile[];
};

/** The arrival, its items, its files, and the audit events, in the caller's transaction (BR2). */
async function createIncomingRows(tx: QCClient, input: CreateRows): Promise<Outcome> {
    const { data, actor, idempotency, locked, warehouses, items, allocation, stored } = input;
    const sjNumber = data.sj_number.trim();
    const incoming = await tx.qCIncoming.create({
        data: {
            // The id is chosen before the transaction: the object keys of the files carry it.
            id: input.incomingId,
            slug: `qci-${crypto.randomUUID()}`,
            incoming_number: input.incomingNumber,
            po_id: locked.id,
            qc_warehouse_id: warehouses.qcId,
            destination_warehouse_id: warehouses.destinationId,
            // Stored once (README BR3): a later warehouse type change cannot alter it.
            destination_kind: warehouses.destinationKind,
            sj_number: sjNumber,
            sj_date: new Date(`${data.sj_date}T00:00:00.000Z`),
            notes: data.notes?.trim() || null,
            // BR1 at the database: the deferred trigger of the migration refuses a commit without an active Surat Jalan file (D13).
            sj_document_required: true,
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
    // A1: the server sets the title. Each file gets a later created_at, so the detail lists Surat Jalan files first in upload order.
    const uploadedAt = Date.now();
    const attachments = await tx.qCAttachment.createManyAndReturn({
        data: stored.map((item, index) => ({
            slug: `qcat-${crypto.randomUUID()}`,
            owner_type: "INCOMING" as const,
            incoming_id: incoming.id,
            document_type: item.kind,
            title: `${item.kind === "SURAT_JALAN" ? "Surat Jalan" : "Packing List"} ${sjNumber}`.slice(0, 120),
            file_key: item.key,
            original_name: item.name.slice(0, 255),
            mime_type: item.mime,
            size_bytes: item.size,
            uploaded_by: actor.email,
            // The create owns the replay; this key is never used again by the upload route.
            idempotency_key: crypto.randomUUID(),
            request_hash: item.sha256,
            created_at: new Date(uploadedAt + index),
        })),
    });
    await writeAuditEvents(tx, [
        {
            event_type: "INCOMING_CREATED",
            owner: { incoming_id: incoming.id },
            actor,
            idempotency,
            payload: { po_slug: locked.slug, sj_number: sjNumber, items: itemsHash(data.items) ?? [] },
        },
        ...attachments.map((attachment) => ({
            event_type: "ATTACHMENT_ADDED" as const,
            owner: { incoming_id: incoming.id },
            actor,
            source_type: "QC_ATTACHMENT",
            source_id: attachment.id,
            payload: { title: attachment.title, mime_type: attachment.mime_type, size_bytes: attachment.size_bytes, result: toQcResultJson(toQcAttachment(attachment)) },
        })),
    ]);
    return storeResult(tx, idempotency, incoming.id);
}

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
    const replay = await storedReplay(idempotency, { actor, action: "receive" });
    if (replay) return replay;
    const identity = await findIncomingIdentity(slug);

    return settleMutation(idempotency, { actor, action: "receive" }, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        const po = await lockPurchaseOrder(tx, identity.po_id);
        assertPurchaseCategory(actor, po, "receive");
        const incoming = await lockIncoming(tx, identity.id);
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.incoming_id) return null;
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
    const replay = await storedReplay(idempotency, { actor, action: "receive" });
    if (replay) return replay;
    const identity = await findIncomingIdentity(slug);

    return settleMutation(idempotency, { actor, action: "receive" }, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        const po = await lockPurchaseOrder(tx, identity.po_id);
        assertPurchaseCategory(actor, po, "receive");
        const incoming = await lockIncoming(tx, identity.id);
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
            data: { status: "CANCELLED", cancel_reason: reason, cancelled_by: actor.email, cancelled_at: new Date(), version: { increment: 1 } },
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
    const replay = await storedReplay(idempotency, { actor, action: "receive" });
    if (replay) return replay;
    const receivedOn = resolveBusinessDate(data.received_on);
    const identity = await findIncomingIdentity(slug);

    return settleMutation(idempotency, { actor, action: "receive" }, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        const po = await lockPurchaseOrder(tx, identity.po_id);
        assertPurchaseCategory(actor, po, "receive");
        const incoming = await lockIncoming(tx, identity.id);
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.incoming_id) return null;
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
        assertFgWholeQuantities(incoming.destination_kind, data.items.map((row) => row.received_qty));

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
            SET allocated_qty = 0, received_qty = item.received_qty + received.qty, updated_at = NOW() AT TIME ZONE 'UTC'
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
        return storeResult(tx, idempotency, incoming.id);
    }, TX_OPTIONS));
};

// ─── Count and supplier coverage correction (Q06) ────────────────────────────
/** Locks the requested lots of one Incoming and checks their expected versions. */
async function lockIncomingLots(tx: QCClient, incomingId: string, requested: ReadonlyArray<{ lot_slug: string; expected_lot_version: number }>): Promise<Map<string, LockedLot>> {
    const identities = await tx.qCLot.findMany({ where: { incoming_id: incomingId, slug: { in: requested.map((row) => row.lot_slug) } }, select: { id: true } });
    if (identities.length !== new Set(requested.map((row) => row.lot_slug)).size) throw qcNotFound("Lot tidak ditemukan pada Incoming ini");
    const lots = await lockLots(tx, identities.map((lot) => lot.id));
    const bySlug = new Map(lots.map((lot) => [lot.slug, lot]));
    for (const row of requested) {
        const lot = bySlug.get(row.lot_slug)!;
        if (lot.receive_corrections.length > 0) throw stateInvalid(`Lot ${lot.lot_code} sudah dikoreksi penerimaannya`);
        if (lot.version !== row.expected_lot_version) throw staleVersion();
    }
    return bySlug;
}

/** Recomputes the PO status after a coverage change and increments the PO version under the PO lock. */
async function updatePurchaseOrderCoverage(tx: QCClient, poId: string, expectedVersion: number, actorEmail: string): Promise<void> {
    const status = await loadPurchaseOrderCoverageStatus(tx, poId);
    const updated = await tx.purchaseOrder.updateMany({
        where: { id: poId, version: expectedVersion },
        data: { status, version: { increment: 1 }, updated_by: actorEmail },
    });
    if (updated.count !== 1) throw staleVersion();
}

const countItemsHash = (items: CountIncomingInput["count_items"]) =>
    items.map((item) => ({
        lot_slug: item.lot_slug,
        expected_lot_version: item.expected_lot_version,
        matches_sj: item.matches_sj,
        actual_qty: item.actual_qty === undefined ? null : new Prisma.Decimal(item.actual_qty).toFixed(2),
        reason: item.reason?.trim() || null,
        over_receipt_reason: item.over_receipt_reason?.trim() || null,
    })).sort((left, right) => left.lot_slug.localeCompare(right.lot_slug));

/**
 * Records counts on the server date. A non-zero delta against the accepted quantity writes an immutable
 * PurchaseReceiptQuantityCorrection, moves HOLD through the ledger, and changes the supplier coverage and
 * the PO status in the same transaction. A zero delta records only the count. The SJ and receipt stay unchanged.
 */
export const recordCounts = async (slug: string, data: CountIncomingInput, actor: QCActor): Promise<IncomingResult> => {
    const idempotency: QCIdempotency = {
        scope: qcScope("QC_INCOMING_COUNT", actor.id),
        key: data.idempotency_key,
        hash: qcRequestHash({ slug, expected_version: data.expected_version, expected_po_version: data.expected_po_version, items: countItemsHash(data.count_items) }),
    };
    const replay = await storedReplay(idempotency, { actor, action: "receive" });
    if (replay) return replay;
    const occurredOn = serverBusinessDate();
    const identity = await findIncomingIdentity(slug);

    return settleMutation(idempotency, { actor, action: "receive" }, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        const po = await lockPurchaseOrder(tx, identity.po_id);
        assertPurchaseCategory(actor, po, "receive");
        const incoming = await lockIncoming(tx, identity.id);
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.incoming_id) return null;
        if (incoming.status === "AWAITING_RECEIPT" || incoming.status === "CANCELLED") throw stateInvalid("Incoming belum diterima atau sudah dibatalkan");
        if (incoming.version !== data.expected_version) throw staleVersion();
        if (po.version !== data.expected_po_version) throw staleVersion();
        const lots = await lockIncomingLots(tx, incoming.id, data.count_items);
        // matches_sj records actual = SJ (spec §7). The SJ quantity belongs to the Incoming item, so it is the reference
        // only for an item with one lot. The contract gives no SJ split per batch: several lots need an explicit actual_qty.
        const sjItems = await tx.qCIncomingItem.findMany({
            where: { id: { in: [...new Set([...lots.values()].map((lot) => lot.incoming_item_id))] } },
            select: { id: true, sj_qty: true, _count: { select: { lots: true } } },
        });
        const sjReference = new Map(sjItems.map((item) => [item.id, item._count.lots === 1 ? item.sj_qty : null]));

        const counts = data.count_items.map((row) => {
            const lot = lots.get(row.lot_slug)!;
            // A recount needs the whole custody in HOLD; decisions, issues, loans, and handovers block it.
            if (hasDownstream(lot)) throw downstreamExists(`Lot ${lot.lot_code} sudah memiliki keputusan, pengeluaran, atau penyerahan`);
            const sjQty = sjReference.get(lot.incoming_item_id) ?? null;
            if (row.matches_sj && sjQty === null) {
                throw quantityMismatch(`Item lot ${lot.lot_code} memiliki beberapa batch; isi jumlah aktual per lot`);
            }
            const expected = sjQty ?? lot.received_qty;
            const actual = row.matches_sj ? expected : new Prisma.Decimal(row.actual_qty ?? 0);
            // README BR6: check the resolved actual, so matches_sj cannot post a fractional SJ quantity to an FG lot.
            assertFgWholeQuantities(incoming.destination_kind, [actual]);
            const delta = actual.minus(lot.accepted_qty);
            if (delta.isNegative() && delta.abs().gt(lot.hold_qty)) throw insufficientBalance("Saldo HOLD lot tidak mencukupi untuk koreksi hitung");
            return { row, lot, expected, actual, delta };
        });

        // Positive deltas use the receipt over-receipt guard per PO item (contract §7).
        const byItem = new Map<string, typeof counts>();
        for (const count of counts) byItem.set(count.lot.po_item_id, [...(byItem.get(count.lot.po_item_id) ?? []), count]);
        const coverage = new Map((await loadSupplierCoverageForItems(tx, [...byItem.keys()])).map((row) => [row.po_item_id, row]));
        for (const [poItemId, itemCounts] of byItem) {
            const net = sumDecimal(itemCounts, (count) => count.delta);
            if (net.lte(0)) continue;
            const line = coverage.get(poItemId);
            const remaining = (line?.open_qty ?? new Prisma.Decimal(0)).minus(line?.active_incoming_qty ?? 0);
            const positive = itemCounts.filter((count) => count.delta.gt(0));
            const check = classifyOverReceipt(remaining, net, positive.every((count) => Boolean(count.row.over_receipt_reason?.trim())));
            if (check === "NO_REMAINING") throw quantityMismatch("Kelebihan hitung tidak dapat diposting: item PO sudah tidak memiliki sisa");
            if (check === "REASON_REQUIRED") throw quantityMismatch("Alasan over-receipt wajib diisi untuk kelebihan hitung");
            if (check === "OVER_TOLERANCE") throw quantityMismatch("Kelebihan hitung melebihi toleransi 10%");
        }

        const moving = counts.filter((count) => !count.delta.isZero());
        const postingGroupId = moving.length > 0 ? crypto.randomUUID() : null;
        const countRows = counts.map((count) => ({ ...count, id: crypto.randomUUID() }));
        await tx.qCCount.createMany({
            data: countRows.map(({ id, row, lot, expected, actual, delta }) => ({
                id,
                slug: `qcc-${crypto.randomUUID()}`,
                incoming_id: incoming.id,
                lot_id: lot.id,
                matches_sj: row.matches_sj,
                expected_qty: expected,
                previous_qty: lot.accepted_qty,
                actual_qty: actual,
                delta_qty: delta,
                reason: row.reason?.trim() || null,
                posting_group_id: delta.isZero() ? null : postingGroupId,
                occurred_on: occurredOn.date,
                created_by: actor.email,
                created_by_id: actor.id,
            })),
        });
        if (moving.length > 0) {
            await tx.purchaseReceiptQuantityCorrection.createMany({
                data: countRows.filter((count) => !count.delta.isZero()).map(({ id, row, lot, delta }) => ({
                    slug: `prqc-${crypto.randomUUID()}`,
                    po_id: po.id,
                    po_item_id: lot.po_item_id,
                    receipt_item_id: lot.receipt_item_id,
                    count_id: id,
                    delta_qty: delta,
                    over_receipt_reason: delta.gt(0) ? row.over_receipt_reason?.trim() || null : null,
                    occurred_on: occurredOn.date,
                    created_by: actor.email,
                })),
            });
            if ((await lockStockWarehouse(tx, incoming.qc_warehouse_id)) !== "QC_INCOMING") throw invalidQcWarehouse();
            await postStockEntries(tx, moving.map(({ lot, delta }) => ({
                entity_type: "RM",
                entity_id: lot.rm_id,
                location_id: incoming.qc_warehouse_id,
                stock_condition: "HOLD",
                period_month: occurredOn.period,
                delta,
            })), { posting_group_id: postingGroupId!, actor: actor.email, reason: "QC count correction" });
        }
        const lotUpdates = counts.map(({ lot, delta }) => Prisma.sql`(${lot.id}::uuid, ${delta.toFixed(2)}::numeric)`);
        await tx.$executeRaw`
            UPDATE qc_lots AS lot
            SET accepted_qty = lot.accepted_qty + change.delta, hold_qty = lot.hold_qty + change.delta,
                counted_at = NOW() AT TIME ZONE 'UTC', version = lot.version + 1, updated_at = NOW() AT TIME ZONE 'UTC'
            FROM (VALUES ${Prisma.join(lotUpdates)}) AS change(id, delta)
            WHERE lot.id = change.id
        `;
        await refreshIncomingStatuses(tx, [incoming.id]);
        if (moving.length > 0) await updatePurchaseOrderCoverage(tx, po.id, data.expected_po_version, actor.email);
        await writeAuditEvents(tx, countRows.map(({ id, lot, delta }, index) => ({
            event_type: "INCOMING_COUNTED" as const,
            owner: { incoming_id: incoming.id },
            actor,
            lot_id: lot.id,
            source_type: "QC_COUNT",
            source_id: id,
            posting_group_id: delta.isZero() ? null : postingGroupId,
            ...(index === 0 && { idempotency }),
            payload: { delta_qty: delta.toFixed(2) },
        })));
        return storeResult(tx, idempotency, incoming.id);
    }, TX_OPTIONS));
};

// ─── Corrections (Q06 RECEIVE/COUNT, Q08 DECISION) ───────────────────────────
type CorrectionContext = {
    tx: QCClient;
    incoming: LockedIncoming;
    po: LockedPo | null;
    data: CorrectIncomingInput;
    actor: QCActor;
    occurredOn: ReturnType<typeof serverBusinessDate>;
    idempotency: QCIdempotency;
};

async function correctReceive({ tx, incoming, po, data, actor, occurredOn, idempotency }: CorrectionContext): Promise<void> {
    const lotIdentity = await tx.qCLot.findFirst({ where: { incoming_id: incoming.id, slug: data.source_event_slug }, select: { id: true } });
    if (!lotIdentity) throw qcNotFound("Lot sumber koreksi tidak ditemukan pada Incoming ini");
    const [lot] = await lockLots(tx, [lotIdentity.id]);
    if (!lot || lot.receive_corrections.length > 0) throw stateInvalid("Penerimaan lot sudah dikoreksi");
    if (hasDownstream(lot)) throw downstreamExists("Lot sudah memiliki keputusan, pengeluaran, atau penyerahan; selesaikan dokumen terkait");
    if (!lot.accepted_qty.equals(lot.received_qty)) throw downstreamExists("Balik koreksi hitung lot terlebih dahulu");
    if (lot.hold_qty.lt(lot.received_qty)) throw insufficientBalance("Saldo HOLD lot tidak mencukupi untuk koreksi penerimaan");

    const original = await tx.purchaseReceiptItem.findUniqueOrThrow({
        where: { id: lot.receipt_item_id },
        select: { id: true, receipt: { select: { receipt_date: true } } },
    });
    const receiptNumber = await nextPurchaseReceiptNumber(tx, occurredOn.period);
    if ((await lockStockWarehouse(tx, incoming.qc_warehouse_id)) !== "QC_INCOMING") throw invalidQcWarehouse();
    const postingGroupId = crypto.randomUUID();
    const [posting] = await postStockEntries(tx, [{
        entity_type: "RM", entity_id: lot.rm_id, location_id: incoming.qc_warehouse_id, stock_condition: "HOLD",
        period_month: occurredOn.period, delta: lot.received_qty.negated(),
    }], { posting_group_id: postingGroupId, actor: actor.email, reason: `QC receive correction ${receiptNumber}` });
    // A legacy-shaped REVERSAL receipt keeps the original receipt as history and nets the supplier coverage.
    const reversalReceiptId = crypto.randomUUID();
    const reversalItemId = crypto.randomUUID();
    await tx.purchaseReceipt.create({
        data: {
            id: reversalReceiptId,
            slug: `receipt-${crypto.randomUUID()}`,
            receipt_number: receiptNumber,
            po_id: incoming.po_id,
            warehouse_id: incoming.qc_warehouse_id,
            type: "REVERSAL",
            receipt_date: occurredOn.date,
            original_receipt_date: original.receipt.receipt_date,
            original_period_month: new Date(Date.UTC(original.receipt.receipt_date.getUTCFullYear(), original.receipt.receipt_date.getUTCMonth(), 1)),
            idempotency_key: data.idempotency_key,
            request_hash: idempotency.hash,
            po_version: (po?.version ?? 0) + 1,
            notes: data.reason.trim(),
            created_by: actor.email,
        },
    });
    await tx.purchaseReceiptItem.create({
        data: {
            id: reversalItemId,
            slug: `receipt-item-${crypto.randomUUID()}`,
            receipt_id: reversalReceiptId,
            po_id: incoming.po_id,
            po_item_id: lot.po_item_id,
            type: "REVERSAL",
            qty: lot.received_qty,
            missing_qty: 0,
            reversal_of_item_id: original.id,
            reversal_reason: data.reason.trim(),
            stock_movement_id: posting!.movement_id,
            created_by: actor.email,
        },
    });
    const correctionId = crypto.randomUUID();
    await tx.qCIncomingCorrection.create({
        data: {
            id: correctionId,
            slug: `qcx-${crypto.randomUUID()}`,
            incoming_id: incoming.id,
            kind: "RECEIVE",
            lot_id: lot.id,
            reversal_receipt_item_id: reversalItemId,
            reason: data.reason.trim(),
            posting_group_id: postingGroupId,
            occurred_on: occurredOn.date,
            created_by: actor.email,
            created_by_id: actor.id,
        },
    });
    await tx.qCLot.update({
        where: { id: lot.id },
        data: { accepted_qty: 0, hold_qty: 0, version: { increment: 1 } },
    });
    await tx.qCIncomingItem.update({ where: { id: lot.incoming_item_id }, data: { received_qty: { decrement: lot.received_qty } } });
    await refreshIncomingStatuses(tx, [incoming.id], { reason: data.reason.trim(), actorEmail: actor.email });
    await updatePurchaseOrderCoverage(tx, incoming.po_id, data.expected_po_version!, actor.email);
    await writeAuditEvents(tx, [{
        event_type: "INCOMING_CORRECTED", owner: { incoming_id: incoming.id }, actor, lot_id: lot.id, idempotency,
        source_type: "QC_INCOMING_CORRECTION", source_id: correctionId, posting_group_id: postingGroupId,
        payload: { kind: "RECEIVE", source_event_slug: data.source_event_slug, qty: lot.received_qty.toFixed(2) },
    }]);
}

async function correctCount({ tx, incoming, data, actor, occurredOn, idempotency }: CorrectionContext): Promise<void> {
    const count = await tx.qCCount.findFirst({
        where: { incoming_id: incoming.id, slug: data.source_event_slug },
        include: { corrections: { select: { id: true } }, receipt_correction: { select: { id: true, delta_qty: true } } },
    });
    if (!count) throw qcNotFound("Hitung sumber koreksi tidak ditemukan pada Incoming ini");
    const [lot] = await lockLots(tx, [count.lot_id]);
    if (!lot) throw qcNotFound("Lot tidak ditemukan");
    // A RECEIVE correction ends the lot: its counts stay as history and no longer move HOLD or coverage.
    if (lot.receive_corrections.length > 0) throw stateInvalid("Penerimaan lot sudah dikoreksi");
    if (count.corrections.length > 0) throw stateInvalid("Hitung sudah dikoreksi");
    const active = await tx.qCCount.findMany({
        where: { lot_id: lot.id, corrections: { none: {} } },
        orderBy: [{ created_at: "desc" }, { id: "desc" }],
        select: { id: true },
    });
    if (active[0]?.id !== count.id) throw stateInvalid("Hanya hitung terakhir lot yang dapat dikoreksi");
    // Dependency guard before any ledger posting (R3-F6): decisions, issues, loans, and handovers block the reversal.
    if (hasDownstream(lot)) throw downstreamExists("Lot sudah memiliki keputusan, pengeluaran, atau penyerahan; selesaikan dokumen terkait");
    if (count.delta_qty.gt(0) && lot.hold_qty.lt(count.delta_qty)) throw insufficientBalance("Saldo HOLD lot tidak mencukupi untuk koreksi hitung");

    const delta = count.delta_qty.negated();
    // Reversing a negative count raises coverage: it uses the count over-receipt guard (contract §7), and the
    // mandatory correction reason is the over-receipt reason.
    let overReceiptReason: string | null = null;
    if (delta.gt(0)) {
        const [line] = await loadSupplierCoverageForItems(tx, [lot.po_item_id]);
        const remaining = (line?.open_qty ?? new Prisma.Decimal(0)).minus(line?.active_incoming_qty ?? 0);
        const check = classifyOverReceipt(remaining, delta, true);
        if (check === "NO_REMAINING") throw quantityMismatch("Koreksi hitung tidak dapat diposting: item PO sudah tidak memiliki sisa");
        if (check === "OVER_TOLERANCE") throw quantityMismatch("Koreksi hitung melebihi toleransi 10%");
        if (check === "OVER_WITH_REASON") overReceiptReason = data.reason.trim();
    }
    const postingGroupId = delta.isZero() ? null : crypto.randomUUID();
    const correctionId = crypto.randomUUID();
    await tx.qCIncomingCorrection.create({
        data: {
            id: correctionId,
            slug: `qcx-${crypto.randomUUID()}`,
            incoming_id: incoming.id,
            kind: "COUNT",
            count_id: count.id,
            reason: data.reason.trim(),
            posting_group_id: postingGroupId,
            occurred_on: occurredOn.date,
            created_by: actor.email,
            created_by_id: actor.id,
        },
    });
    if (!delta.isZero()) {
        await tx.purchaseReceiptQuantityCorrection.create({
            data: {
                slug: `prqc-${crypto.randomUUID()}`,
                po_id: incoming.po_id,
                po_item_id: lot.po_item_id,
                receipt_item_id: lot.receipt_item_id,
                incoming_correction_id: correctionId,
                reversal_of_id: count.receipt_correction!.id,
                delta_qty: delta,
                over_receipt_reason: overReceiptReason,
                occurred_on: occurredOn.date,
                created_by: actor.email,
            },
        });
        if ((await lockStockWarehouse(tx, incoming.qc_warehouse_id)) !== "QC_INCOMING") throw invalidQcWarehouse();
        await postStockEntries(tx, [{
            entity_type: "RM", entity_id: lot.rm_id, location_id: incoming.qc_warehouse_id, stock_condition: "HOLD",
            period_month: occurredOn.period, delta,
        }], { posting_group_id: postingGroupId!, actor: actor.email, reason: "QC count correction reversal" });
    }
    await tx.qCLot.update({
        where: { id: lot.id },
        data: {
            accepted_qty: { increment: delta },
            hold_qty: { increment: delta },
            // The lot returns to QUANTITY_CHECK when no active count remains.
            ...(active.length === 1 && { counted_at: null }),
            version: { increment: 1 },
        },
    });
    await refreshIncomingStatuses(tx, [incoming.id]);
    if (!delta.isZero()) await updatePurchaseOrderCoverage(tx, incoming.po_id, data.expected_po_version!, actor.email);
    await writeAuditEvents(tx, [{
        event_type: "INCOMING_CORRECTED", owner: { incoming_id: incoming.id }, actor, lot_id: lot.id, idempotency,
        source_type: "QC_INCOMING_CORRECTION", source_id: correctionId, posting_group_id: postingGroupId,
        payload: { kind: "COUNT", source_event_slug: data.source_event_slug, delta_qty: delta.toFixed(2) },
    }]);
}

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
        }),
    };
    const affectsCoverage = data.correction_kind !== "DECISION";
    const access: ReplayAccess = { actor, action: affectsCoverage ? "reverse" : "read" };
    const replay = await storedReplay(idempotency, access);
    if (replay) return replay;
    const occurredOn = serverBusinessDate();
    const identity = await findIncomingIdentity(slug);

    return settleMutation(idempotency, access, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        let po: LockedPo | null = null;
        if (affectsCoverage) {
            po = await lockPurchaseOrder(tx, identity.po_id);
            assertPurchaseCategory(actor, po, "reverse");
        } else {
            const supplier = await tx.purchaseOrder.findUniqueOrThrow({ where: { id: identity.po_id }, select: { supplier: { select: { source: true, is_fragrance: true } } } });
            assertPurchaseCategory(actor, supplier.supplier, "read");
        }
        const incoming = await lockIncoming(tx, identity.id);
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.incoming_id) return null;
        if (incoming.status === "AWAITING_RECEIPT" || incoming.status === "CANCELLED") throw stateInvalid("Incoming belum diterima atau sudah dibatalkan");
        if (incoming.version !== data.expected_version) throw staleVersion();
        if (po && po.version !== data.expected_po_version) throw staleVersion();
        const context: CorrectionContext = { tx, incoming, po, data, actor, occurredOn, idempotency };
        if (data.correction_kind === "RECEIVE") await correctReceive(context);
        else if (data.correction_kind === "COUNT") await correctCount(context);
        else await correctDecision(context);
        return storeResult(tx, idempotency, incoming.id);
    }, TX_OPTIONS));
};

async function correctDecision({ tx, incoming, data, actor, occurredOn, idempotency }: CorrectionContext): Promise<void> {
    const decision = await tx.qCDecision.findFirst({
        where: { incoming_id: incoming.id, slug: data.source_event_slug },
        include: { corrections: { select: { id: true } } },
    });
    if (!decision) throw qcNotFound("Keputusan sumber koreksi tidak ditemukan pada Incoming ini");
    const [lot] = await lockLots(tx, [decision.lot_id]);
    if (!lot) throw qcNotFound("Lot tidak ditemukan");
    if (decision.corrections.length > 0) throw stateInvalid("Keputusan sudah dikoreksi");
    // GOOD reserved by a handover or consumed downstream blocks an unsafe reversal.
    if (lot.good_qty.minus(lot.allocated_good_qty).lt(decision.good_qty) || lot.reject_qty.lt(decision.reject_qty)) {
        throw downstreamExists("Saldo keputusan sudah dialokasikan atau dipakai dokumen lain; selesaikan dokumen terkait");
    }
    const postingGroupId = crypto.randomUUID();
    const total = decision.good_qty.plus(decision.reject_qty);
    if ((await lockStockWarehouse(tx, incoming.qc_warehouse_id)) !== "QC_INCOMING") throw invalidQcWarehouse();
    await postStockEntries(tx, [
        { entity_type: "RM" as const, entity_id: lot.rm_id, location_id: incoming.qc_warehouse_id, stock_condition: "HOLD" as const, period_month: occurredOn.period, delta: total },
        ...(decision.good_qty.gt(0) ? [{ entity_type: "RM" as const, entity_id: lot.rm_id, location_id: incoming.qc_warehouse_id, stock_condition: "GOOD" as const, period_month: occurredOn.period, delta: decision.good_qty.negated() }] : []),
        ...(decision.reject_qty.gt(0) ? [{ entity_type: "RM" as const, entity_id: lot.rm_id, location_id: incoming.qc_warehouse_id, stock_condition: "REJECT" as const, period_month: occurredOn.period, delta: decision.reject_qty.negated() }] : []),
    ], { posting_group_id: postingGroupId, actor: actor.email, reason: "QC decision correction" });
    const correctionId = crypto.randomUUID();
    await tx.qCIncomingCorrection.create({
        data: {
            id: correctionId,
            slug: `qcx-${crypto.randomUUID()}`,
            incoming_id: incoming.id,
            kind: "DECISION",
            decision_id: decision.id,
            reason: data.reason.trim(),
            posting_group_id: postingGroupId,
            occurred_on: occurredOn.date,
            created_by: actor.email,
            created_by_id: actor.id,
        },
    });
    await tx.qCLot.update({
        where: { id: lot.id },
        data: {
            hold_qty: { increment: total },
            good_qty: { decrement: decision.good_qty },
            reject_qty: { decrement: decision.reject_qty },
            version: { increment: 1 },
        },
    });
    await refreshIncomingStatuses(tx, [incoming.id]);
    await writeAuditEvents(tx, [{
        event_type: "INCOMING_CORRECTED", owner: { incoming_id: incoming.id }, actor, lot_id: lot.id, idempotency,
        source_type: "QC_INCOMING_CORRECTION", source_id: correctionId, posting_group_id: postingGroupId,
        payload: { kind: "DECISION", source_event_slug: data.source_event_slug },
    }]);
}

// ─── Quality decisions per lot (Q08) ─────────────────────────────────────────
const decisionItemsHash = (items: DecideIncomingInput["decision_items"]) =>
    items.map((item) => ({
        lot_slug: item.lot_slug,
        expected_lot_version: item.expected_lot_version,
        good_qty: new Prisma.Decimal(item.good_qty).toFixed(2),
        reject_qty: new Prisma.Decimal(item.reject_qty).toFixed(2),
        reason: item.reason?.trim() || null,
        notes: item.notes?.trim() || null,
    })).sort((left, right) => left.lot_slug.localeCompare(right.lot_slug));

/**
 * Moves HOLD quantities of counted lots to GOOD and REJECT in one posting group. The rest stays HOLD,
 * other lots keep their own state, and REJECT creates no supplier claim or replacement obligation.
 */
export const recordDecisions = async (slug: string, data: DecideIncomingInput, actor: QCActor): Promise<IncomingResult> => {
    const idempotency: QCIdempotency = {
        scope: qcScope("QC_INCOMING_DECIDE", actor.id),
        key: data.idempotency_key,
        hash: qcRequestHash({ slug, expected_version: data.expected_version, items: decisionItemsHash(data.decision_items) }),
    };
    const replay = await storedReplay(idempotency, { actor, action: "read" });
    if (replay) return replay;
    const occurredOn = serverBusinessDate();
    const identity = await findIncomingIdentity(slug);

    return settleMutation(idempotency, { actor, action: "read" }, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        const supplier = await tx.purchaseOrder.findUniqueOrThrow({ where: { id: identity.po_id }, select: { supplier: { select: { source: true, is_fragrance: true } } } });
        assertPurchaseCategory(actor, supplier.supplier, "read");
        const incoming = await lockIncoming(tx, identity.id);
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.incoming_id) return null;
        if (incoming.status === "AWAITING_RECEIPT" || incoming.status === "CANCELLED") throw stateInvalid("Incoming belum diterima atau sudah dibatalkan");
        if (incoming.version !== data.expected_version) throw staleVersion();
        const lots = await lockIncomingLots(tx, incoming.id, data.decision_items);
        assertFgWholeQuantities(incoming.destination_kind, data.decision_items.flatMap((row) => [row.good_qty, row.reject_qty]));

        const decisions = data.decision_items.map((row) => {
            const lot = lots.get(row.lot_slug)!;
            if (lot.counted_at === null) throw stateInvalid(`Lot ${lot.lot_code} belum selesai dihitung`);
            const good = new Prisma.Decimal(row.good_qty);
            const reject = new Prisma.Decimal(row.reject_qty);
            if (good.plus(reject).lte(0)) throw quantityMismatch("Jumlah GOOD dan REJECT harus lebih dari 0");
            if (good.plus(reject).gt(lot.hold_qty)) throw insufficientBalance(`Keputusan lot ${lot.lot_code} melebihi saldo HOLD`);
            return { row, lot, good, reject, id: crypto.randomUUID() };
        });

        const postingGroupId = crypto.randomUUID();
        if ((await lockStockWarehouse(tx, incoming.qc_warehouse_id)) !== "QC_INCOMING") throw invalidQcWarehouse();
        await postStockEntries(tx, decisions.flatMap(({ lot, good, reject }) => [
            { entity_type: "RM" as const, entity_id: lot.rm_id, location_id: incoming.qc_warehouse_id, stock_condition: "HOLD" as const, period_month: occurredOn.period, delta: good.plus(reject).negated() },
            ...(good.gt(0) ? [{ entity_type: "RM" as const, entity_id: lot.rm_id, location_id: incoming.qc_warehouse_id, stock_condition: "GOOD" as const, period_month: occurredOn.period, delta: good }] : []),
            ...(reject.gt(0) ? [{ entity_type: "RM" as const, entity_id: lot.rm_id, location_id: incoming.qc_warehouse_id, stock_condition: "REJECT" as const, period_month: occurredOn.period, delta: reject }] : []),
        ]), { posting_group_id: postingGroupId, actor: actor.email, reason: "QC quality decision" });
        await tx.qCDecision.createMany({
            data: decisions.map(({ id, row, lot, good, reject }) => ({
                id,
                slug: `qcd-${crypto.randomUUID()}`,
                incoming_id: incoming.id,
                lot_id: lot.id,
                good_qty: good,
                reject_qty: reject,
                reason: row.reason?.trim() || null,
                notes: row.notes?.trim() || null,
                posting_group_id: postingGroupId,
                occurred_on: occurredOn.date,
                created_by: actor.email,
                created_by_id: actor.id,
            })),
        });
        const lotUpdates = decisions.map(({ lot, good, reject }) => Prisma.sql`(${lot.id}::uuid, ${good.toFixed(2)}::numeric, ${reject.toFixed(2)}::numeric)`);
        await tx.$executeRaw`
            UPDATE qc_lots AS lot
            SET hold_qty = lot.hold_qty - change.good - change.reject, good_qty = lot.good_qty + change.good,
                reject_qty = lot.reject_qty + change.reject, version = lot.version + 1, updated_at = NOW() AT TIME ZONE 'UTC'
            FROM (VALUES ${Prisma.join(lotUpdates)}) AS change(id, good, reject)
            WHERE lot.id = change.id
        `;
        await refreshIncomingStatuses(tx, [incoming.id]);
        await writeAuditEvents(tx, decisions.map(({ id, lot, good, reject }, index) => ({
            event_type: "INCOMING_DECIDED" as const,
            owner: { incoming_id: incoming.id },
            actor,
            lot_id: lot.id,
            source_type: "QC_DECISION",
            source_id: id,
            posting_group_id: postingGroupId,
            ...(index === 0 && { idempotency }),
            payload: { good_qty: good.toFixed(2), reject_qty: reject.toFixed(2) },
        })));
        return storeResult(tx, idempotency, incoming.id);
    }, TX_OPTIONS));
};
