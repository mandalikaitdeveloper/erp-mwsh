import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { Prisma, type QCDestinationKind, type QCIncomingCoverageRule, type QCIncomingStatus } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { BadRequestError, ValidationError } from "../../../../lib/errors.js";
import { itemUnitQuantity } from "../../../../lib/item-unit-quantity.js";
import { findMainWarehouse, warehouseDestinationKind } from "../../../../lib/warehouse-destination.js";
import { listDestinationWarehouseOptions } from "../internal/destination-warehouse.shared.js";
import type { ResponsePurchaseTrackingDestinationWarehouseListDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { lockStockWarehouse } from "../../../../lib/stock-ledger.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import {
    loadPurchaseOrderCoverageStatus,
    loadSupplierCoverageForItems,
    nextPurchaseReceiptNumber,
    toItemQuantities,
    type SupplierCoverageRow,
} from "../../../../lib/purchase-coverage/coverage.js";
import { classifyOverReceipt } from "../../../../lib/purchase-coverage/coverage.utils.js";
import { createRejectFollowups, voidRejectFollowupForDecision } from "../../purchase/internal/reject-followup.shared.js";
import {
    assertPermission,
    assertPurchaseCategory,
    dateOnly,
    downstreamExists,
    hasDownstream,
    insufficientBalance,
    lockItemLots,
    lotAlreadyCounted,
    lotHandedOver,
    qcItemFields,
    qcItemLineSelect,
    type QcItemLine,
    refreshIncomingStatuses,
    serverBusinessDate,
    findQcReplay,
    isConcurrentUniqueViolation,
    nextQcNumbers,
    oldRowOf,
    postingConflict,
    purchaseCategoryOf,
    qcNotFound,
    qcRequestHash,
    qcScope,
    quantityMismatch,
    readablePurchaseCategories,
    resolveBusinessDate,
    samplingPlanChanged,
    staleVersion,
    stateInvalid,
    storeQcResult,
    sumDecimal,
    supplierCategoryWhere,
    toQcAttachment,
    toQty,
    writeAuditEvents,
    destinationMismatch,
    type PurchaseCategoryAction,
    type QCActor,
    type QCClient,
    type QCIdempotency,
    type QCReplay,
} from "../internal/qc.shared.js";
import { lotPlanInput, readLotLines } from "../internal/lot-unit.shared.js";
import { syncPenyerahanDrafts } from "../internal/penyerahan-draft.shared.js";
import { computeSamplingPlan, type SamplingPlanStandard } from "../internal/sampling-plan.calc.utils.js";
import {
    readDefaultSamplingStandard,
    readPublishedSamplingStandard,
    readStoredSamplingPlans,
    samplingStandardInclude,
    toSamplingPlanStandard,
} from "../internal/sampling-standard.shared.js";
import { itemQtyOfLine, postItemQcEntries, postItemQcGroups, readItemLines } from "../internal/direct-stock.shared.js";
import {
    assertReceivablePo,
    createIncomingAttachments,
    invalidQcWarehouse,
    lockPurchaseOrder,
    resolvePoItems,
    resolveItemReceiveDestinations,
    lockArrivalShipment,
    incomingFromShipment,
    recordShipmentArrival,
    type LockedPo,
    type ResolvedPoItem,
} from "./internal/incoming-arrival.shared.js";
import { shipmentOverdueDays } from "./internal/incoming-shipment-list.shared.js";
import {
    arrivalFilesHash,
    checkReceiveSjFiles,
    discardArrivalObjects,
    readArrivalFiles,
    storeArrivalFiles,
    type ArrivalFile,
} from "./internal/incoming-arrival-files.shared.js";
import {
    QC_ITEM_FLOW_ERROR_CODE,
    ResponseQCIncomingSchema,
    type QCIncomingDecisionItemInputDTO,
    type QCIncomingPenyerahanSummaryDTO,
    type QCSamplingPlanDTO,
    type QCSamplingPlanStoredDTO,
    type QueryQCIncomingDTO,
    type QueryQCIncomingSamplingPlansDTO,
    type ResponseQCIncomingDTO,
    type ResponseQCIncomingSamplingPlansDTO,
} from "./incoming.schema.js";

// QC Incoming aggregate: arrival, allocation of PO remaining quantity, receipt into QC HOLD,
// counts, quality decisions, and corrections. Lock order on every path: PO, Incoming, lots, then (decision only) the
// sampling standard table lock in SHARE mode (sampling-standard-simplify flow.md → Locks), then the document-number
// lock, the warehouse share lock, the item, and the balances (lib/stock-ledger.ts).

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
    // The wire item of the shared contract (H01): the lot, the quantities, the plan key the reader saw (BR12), and a
    // chosen PUBLISHED version with its reason (sampling-standard-simplify BR12, BR13).
    decision_items: QCIncomingDecisionItemInputDTO[];
};
export type CorrectIncomingInput = {
    expected_version: number;
    expected_po_version?: number | undefined;
    idempotency_key: string;
    correction_kind: "RECEIVE" | "COUNT" | "DECISION";
    source_event_slug: string;
    reason: string;
    /** One replacement count for the lot of the source count; only for a COUNT correction (BR12). */
    count_items?: CountIncomingInput["count_items"] | undefined;
};
export type ReceiveIncomingInput = {
    expected_version: number;
    expected_po_version: number;
    idempotency_key: string;
    received_on: string;
    notes?: string | undefined;
    items: Array<{
        po_item_slug: string;
        received_qty: number;
        over_receipt_reason?: string | undefined;
        supplier_batch?: string | undefined;
        /** QC change of the destination of this row (BR14); absent keeps the stored destination. */
        destination_warehouse_slug?: string | undefined;
    }>;
    /** The SJ number and SJ date of the receive (BR4). A missing value keeps the stored one (N2). */
    sj_number?: string | undefined;
    sj_date?: string | undefined;
    /** New Surat Jalan files of the receive (BR3, multipart part `sj_files`). */
    sj_files?: File[] | undefined;
};

const TX_OPTIONS = { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 30_000 } as const;

// ─── Response projection (list rows and detail) ──────────────────────────────
// The list projection loads only the header and the lot balances of the summary. The detail adds the item
// references, counts, decisions, corrections, audit events, and attachments.
const incomingHeaderInclude = {
    po: {
        select: {
            slug: true, po_number: true, status: true, version: true,
            supplier: { select: { slug: true, code: true, name: true, source: true, is_fragrance: true } },
        },
    },
    qc_warehouse: { select: { slug: true, name: true } },
    destination_warehouse: { select: { slug: true, name: true } },
    tracking_shipment: { select: { slug: true, reference: true, eta_date: true, arrived_on: true } },
    receipt: { select: { slug: true, receipt_number: true } },
} satisfies Prisma.QCIncomingInclude;

// The list row reads the header columns, the item quantity, and the lot balances of its summary; nothing else (ADR 0026 §3).
const incomingListSelect = {
    slug: true, incoming_number: true, version: true, status: true, sj_number: true, sj_date: true, received_on: true,
    coverage_rule: true, destination_kind: true, notes: true, cancel_reason: true, cancelled_by: true, cancelled_at: true,
    created_by: true, created_at: true, updated_at: true,
    ...incomingHeaderInclude,
    items: {
        select: {
            po_item_id: true, sj_qty: true,
            // BR3: the list serves item rows only; `lots` is the item-key relation (N13).
            lots: {
                select: {
                    received_qty: true, accepted_qty: true, good_qty: true, hold_qty: true, reject_qty: true, allocated_good_qty: true,
                    issued_permanent_qty: true, loan_outstanding_qty: true, counted_at: true,
                    receive_corrections: { select: { id: true } },
                },
            },
        },
    },
} satisfies Prisma.QCIncomingSelect;

const incomingInclude = {
    ...incomingHeaderInclude,
    items: {
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        include: {
            destination_warehouse: { select: { slug: true, name: true } },
            // BR29: the item identity comes from the PO line (item, line unit, frozen factor); no RM or FG reference.
            po_item: { select: { slug: true, ...qcItemLineSelect } },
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
    // S4-2 (BR40): the DRAFT and the posted documents of this incoming; the lines are on the Penyerahan detail.
    penyerahan: {
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        select: {
            slug: true, penyerahan_number: true, status: true, destination_kind: true, submitted_at: true, submitted_by: true,
            destination_warehouse: { select: { slug: true, name: true } },
            _count: { select: { lines: true } },
        },
    },
} satisfies Prisma.QCIncomingInclude;

type IncomingListRow = Prisma.QCIncomingGetPayload<{ select: typeof incomingListSelect }>;
type IncomingRow = Prisma.QCIncomingGetPayload<{ include: typeof incomingInclude }>;
type LotRow = IncomingRow["items"][number]["lots"][number];

const isActiveLot = (lot: Pick<LotRow, "receive_corrections">) => lot.receive_corrections.length === 0;

/** The sources of the sampling plans of one detail: the default version, read once, and the stored plans of its decisions. */
type SamplingPlanSource = { standard: SamplingPlanStandard | null; stored: ReadonlyMap<string, QCSamplingPlanStoredDTO> };

/**
 * The plan of one lot (api.md → state table). A lot without HOLD quantity shows the stored plan of its latest decision
 * that is not corrected, or none (row 1). A lot with HOLD gets the live plan with its key (rows 2 to 6): from
 * `accepted_qty` after the count, else from `received_qty`, marked provisional (BR8). The unit and the plan quantity follow
 * BR16: the line unit or the item unit found by id, the quantity in `PCS`.
 */
function lotSamplingPlan(lot: LotRow, line: QcItemLine, source: SamplingPlanSource): QCSamplingPlanDTO | undefined {
    if (!lot.hold_qty.gt(0)) {
        const latest = lot.decisions.filter((decision) => decision.corrections.length === 0).at(-1);
        return latest ? source.stored.get(latest.id) : undefined;
    }
    const counted = lot.counted_at !== null;
    const input = lotPlanInput(line, counted ? lot.accepted_qty : lot.received_qty);
    return computeSamplingPlan({ unit: input.unit, quantity: input.quantity, is_counted: counted }, source.standard);
}

/** The optional `sampling_plan` field of a lot or a decision: absent when there is no plan (api.md → state table). */
const samplingPlanField = <T extends QCSamplingPlanDTO>(plan: T | undefined): { sampling_plan?: T } => (plan === undefined ? {} : { sampling_plan: plan });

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
        sj_date: row.sj_date ? dateOnly(row.sj_date) : null,
        received_on: row.received_on ? dateOnly(row.received_on) : null,
        qc_warehouse: row.qc_warehouse,
        destination_warehouse: row.destination_warehouse,
        shipment: row.tracking_shipment
            ? {
                slug: row.tracking_shipment.slug,
                reference: row.tracking_shipment.reference,
                po_slug: row.po.slug,
                eta_date: row.tracking_shipment.eta_date,
                overdue_days: shipmentOverdueDays(row.tracking_shipment),
            }
            : null,
        coverage_rule: row.coverage_rule,
        destination_kind: row.destination_kind ?? undefined,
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
            supplier_open_qty: toQty(supplierOpen),
            lot_count: lots.length,
            counted_lot_count: lots.filter((lot) => lot.counted_at !== null).length,
        },
    };
}

function mapIncoming(row: IncomingRow, coverageByItem: Map<string, SupplierCoverageRow>, plans: SamplingPlanSource): ResponseQCIncomingDTO {
    const allLots = row.items.flatMap((item) => item.lots);
    const sourceSlug = (correction: IncomingRow["corrections"][number]) =>
        correction.kind === "RECEIVE"
            ? allLots.find((lot) => lot.id === correction.lot?.id)?.slug ?? ""
            : correction.kind === "COUNT" ? correction.count?.slug ?? "" : correction.decision?.slug ?? "";
    const correctionLotId = (correction: IncomingRow["corrections"][number]) =>
        correction.lot?.id ?? correction.count?.lot_id ?? correction.decision?.lot_id ?? null;
    const mapLot = (lot: LotRow, line: QcItemLine) => ({
        ...qcItemFields(line, lot.accepted_qty),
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
            ...samplingPlanField(plans.stored.get(decision.id)),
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
        ...samplingPlanField(lotSamplingPlan(lot, line, plans)),
    });

    return {
        ...mapIncomingSummary(row, coverageByItem),
        items: row.items.map((item) => {
            const itemLots = item.lots.filter(isActiveLot);
            const accepted = sumDecimal(itemLots, (lot) => lot.accepted_qty);
            // BR14: the destination of the item (a snapshot).
            const destination = item.destination_warehouse && item.destination_kind
                ? { slug: item.destination_warehouse.slug, name: item.destination_warehouse.name, kind: item.destination_kind }
                : null;
            // BR3: the detail serves item rows only (the row loader keeps an item incoming). BR29: no `rm`, `uom`, or paired FG.
            const poItem = item.po_item;
            if (poItem === null) throw new Error("QC_ITEM_LINE_EXPECTED: incoming item without its PO line");
            return {
                ...qcItemFields(poItem, accepted),
                slug: item.slug,
                po_item_slug: poItem.slug,
                sj_qty: toQty(item.sj_qty),
                allocated_qty: toQty(item.allocated_qty),
                received_qty: toQty(item.received_qty),
                accepted_qty: toQty(accepted),
                difference_qty: toQty(accepted.minus(item.sj_qty)),
                // The four PO item quantities from the one coverage source, equal to the PO and Tracking reads (BR15).
                po_coverage: toItemQuantities(coverageByItem.get(item.po_item_id)),
                destination_warehouse: destination,
                lots: item.lots.map((lot) => ({
                    ...mapLot(lot, poItem),
                    // The destination of a lot is the destination of its item (BR14).
                    destination_warehouse: lot.destination_warehouse_id ? destination : null,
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

/** BR3: an old incoming (items on the RM key) is not an incoming of this module any more: lists hide it and a detail answers 404. */
const itemIncomingOnly = { items: { some: { item_id: { not: null } } } } satisfies Prisma.QCIncomingWhereInput;

async function loadIncomingRows(client: QCClient, where: Prisma.QCIncomingWhereInput): Promise<IncomingRow[]> {
    return client.qCIncoming.findMany({ where: { AND: [where, itemIncomingOnly] }, include: incomingInclude });
}

async function coverageFor(client: QCClient, rows: readonly IncomingListRow[]): Promise<Map<string, SupplierCoverageRow>> {
    const coverage = await loadSupplierCoverageForItems(client, [...new Set(rows.flatMap((row) => row.items.map((item) => item.po_item_id)))]);
    return new Map(coverage.map((line) => [line.po_item_id, line]));
}

/**
 * The version that gives the live plans now: the default version (sampling-standard-simplify BR11), with its row id,
 * which a stored plan names, and its calculation input. Null when no version is PUBLISHED.
 */
type ActiveStandard = { id: string; standard: SamplingPlanStandard } | null;

/** One read of the default version with its matrix (BR11): three statements, one per table. No date selects it. */
async function readDefaultStandard(client: QCClient): Promise<ActiveStandard> {
    const row = await readDefaultSamplingStandard(client);
    return row ? { id: row.id, standard: toSamplingPlanStandard(row) } : null;
}

/** The default version that the request already read in its transaction; the answer build then reads it no second time (T15.17). */
type KnownActiveStandard = { active: ActiveStandard };

/**
 * The plan sources of one loaded Incoming (flow.md → Main flow — plan of a lot, D09). Without `known`, the default
 * version is read once, and only when a lot has HOLD quantity; the stored plans of all decisions come in one statement.
 */
async function samplingPlanSourceFor(client: QCClient, row: IncomingRow, known?: KnownActiveStandard): Promise<SamplingPlanSource> {
    const lots = row.items.flatMap((item) => item.lots);
    const active = known ? known.active : lots.some((lot) => lot.hold_qty.gt(0)) ? await readDefaultStandard(client) : null;
    const stored = await readStoredSamplingPlans(client, lots.flatMap((lot) => lot.decisions.map((decision) => decision.id)));
    return { standard: active?.standard ?? null, stored };
}

/** The detail answer of one loaded Incoming: its coverage, its sampling plans, then the projection. */
async function projectIncoming(client: QCClient, row: IncomingRow, known?: KnownActiveStandard): Promise<ResponseQCIncomingDTO> {
    const mapped = mapIncoming(row, await coverageFor(client, [row]), await samplingPlanSourceFor(client, row, known));
    return { ...mapped, penyerahan: await mapPenyerahanSummaries(client, row.penyerahan) };
}

/**
 * The Penyerahan documents of the detail (BR44): the stored destination Warehouse, or for a DRAFT the main holder of the type now
 * (null when none). The holder of a type is read once, and only when a DRAFT needs it.
 */
async function mapPenyerahanSummaries(client: QCClient, rows: IncomingRow["penyerahan"]): Promise<QCIncomingPenyerahanSummaryDTO[]> {
    const holders = new Map<QCDestinationKind, { slug: string; name: string } | null>();
    for (const kind of new Set(rows.filter((row) => row.status === "DRAFT").map((row) => row.destination_kind))) {
        const holder = await findMainWarehouse(client, kind === "RM" ? "RAW_MATERIAL" : "FINISH_GOODS");
        holders.set(kind, holder ? { slug: holder.slug, name: holder.name } : null);
    }
    return rows.map((row) => ({
        slug: row.slug,
        penyerahan_number: row.penyerahan_number,
        status: row.status,
        destination_kind: row.destination_kind,
        destination_warehouse: row.destination_warehouse ?? (row.status === "DRAFT" ? holders.get(row.destination_kind) ?? null : null),
        line_count: row._count.lines,
        submitted_at: row.submitted_at,
        submitted_by: row.submitted_by,
    }));
}

async function loadIncoming(client: QCClient, id: string, known?: KnownActiveStandard): Promise<ResponseQCIncomingDTO> {
    const [row] = await loadIncomingRows(client, { id });
    if (!row) throw qcNotFound("Incoming QC tidak ditemukan");
    return projectIncoming(client, row, known);
}

// ─── Locks and resolution ────────────────────────────────────────────────────
// The PO lock, the receivable check, and the PO item lookup are shared with the Tracking arrival (./internal).
type LockedIncoming = { id: string; po_id: string; tracking_shipment_id: string | null; status: QCIncomingStatus; version: number; qc_warehouse_id: string; destination_warehouse_id: string | null; destination_kind: QCDestinationKind | null; coverage_rule: QCIncomingCoverageRule; sj_number: string | null; sj_date: Date | null };

async function lockIncoming(tx: QCClient, id: string): Promise<LockedIncoming> {
    const [row] = await tx.$queryRaw<LockedIncoming[]>`
        SELECT id, po_id, tracking_shipment_id, status, version, qc_warehouse_id, destination_warehouse_id, destination_kind, coverage_rule, sj_number, sj_date
        FROM qc_incomings WHERE id = ${id}::uuid FOR UPDATE
    `;
    if (!row) throw qcNotFound("Incoming QC tidak ditemukan");
    return row;
}

async function findIncomingIdentity(slug: string): Promise<{ id: string; po_id: string; tracking_shipment_id: string | null }> {
    // BR3: an old incoming answers 404 on every write too (the RM-key paths of this file serve no row any more).
    const identity = await prisma.qCIncoming.findFirst({ where: { slug, ...itemIncomingOnly }, select: { id: true, po_id: true, tracking_shipment_id: true } });
    if (!identity) throw qcNotFound("Incoming QC tidak ditemukan");
    return identity;
}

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

/** The first result of the mutation, or null when a concurrent identical request committed first. */
type Outcome = ResponseQCIncomingDTO | null;

/**
 * Loads the result in the mutation transaction and stores it with the idempotency key (contract §4). `known` passes the
 * active version that the mutation read, so the answer shows the plans of that read.
 */
async function storeResult(tx: QCClient, idempotency: QCIdempotency, id: string, known?: KnownActiveStandard): Promise<Outcome> {
    const result = await loadIncoming(tx, id, known);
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
// FS01-B1 (BR14): the destination select of Terima Fisik. The same list as the Tandai Tiba lookup, read through the shared helper.
export const listDestinationWarehouses = (): Promise<ResponsePurchaseTrackingDestinationWarehouseListDTO> =>
    listDestinationWarehouseOptions(prisma);

export const list = async (query: QueryQCIncomingDTO, actor: QCActor): Promise<PaginatedResponse<ResponseQCIncomingDTO, QueryQCIncomingDTO>> => {
    const { skip, take } = GetPagination(query.page, query.take);
    const categories = readablePurchaseCategories(actor);
    if (categories.length === 0) return { items: [], total: 0, page: query.page, take, query };
    const and: Prisma.QCIncomingWhereInput[] = [itemIncomingOnly, { po: { supplier: supplierCategoryWhere(categories) } }];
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
    const [rows, total] = await Promise.all([
        prisma.qCIncoming.findMany({
            where, select: incomingListSelect, skip, take, orderBy: [{ [query.sortBy]: query.sortOrder }, { id: "asc" }],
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
    return projectIncoming(prisma, row);
};

// ─── Plans of a chosen version (sampling-standard-simplify api.md, BR12) ──────

/**
 * The Incoming with only what the plans of a chosen version need: the supplier of its PO for the category grant, and
 * per item the unit sources and the decidable lots of "Keputusan Kualitas" (active, counted, HOLD above 0), in the
 * order of the detail.
 */
const samplingPlanLotsSelect = {
    po: { select: { supplier: { select: { source: true, is_fragrance: true } } } },
    items: {
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        select: {
            // BR16: the units come from the PO line by id (line unit, item unit, frozen factor), not from a text snapshot.
            po_item: { select: qcItemLineSelect },
            lots: {
                where: { receive_corrections: { none: {} }, counted_at: { not: null }, hold_qty: { gt: 0 } },
                orderBy: { lot_code: "asc" },
                select: { slug: true, accepted_qty: true },
            },
        },
    },
} satisfies Prisma.QCIncomingSelect;

/**
 * "Keputusan Kualitas" with a chosen version (BR12, AC14): the live plan of each decidable lot from one PUBLISHED
 * version, at the default level of that version, with its `plan_key`. The calculation is the one of the detail and the
 * decision (flow.md → Main flow — decision with a chosen version), so the default version gives the keys of the detail.
 * Two reads, one statement per table and none per lot (D09): the Incoming with its decidable lots and their units, then
 * the version with its matrix. Throws 404 QC_DOCUMENT_NOT_FOUND, 403 without the PO category grant, 404
 * SAMPLING_STANDARD_NOT_FOUND, and 409 SAMPLING_STANDARD_NOT_PUBLISHED.
 */
export const samplingPlans = async (slug: string, query: QueryQCIncomingSamplingPlansDTO, actor: QCActor): Promise<ResponseQCIncomingSamplingPlansDTO> => {
    // BR3: an old incoming answers 404.
    const incoming = await prisma.qCIncoming.findFirst({ where: { slug, ...itemIncomingOnly }, select: samplingPlanLotsSelect });
    if (!incoming) throw qcNotFound("Incoming QC tidak ditemukan");
    assertPurchaseCategory(actor, incoming.po.supplier, "read");
    const version = await readPublishedSamplingStandard(prisma, query.standard);
    const standard = toSamplingPlanStandard(version);
    return {
        standard: { slug: version.slug, version_number: standard.version_number, name: version.name, is_default: version.is_default },
        lots: incoming.items.flatMap((item) => {
            const line = item.po_item;
            if (line === null) throw new Error("QC_ITEM_LINE_EXPECTED: incoming item without its PO line");
            return item.lots.map((lot) => {
                const input = lotPlanInput(line, lot.accepted_qty);
                return { lot_slug: lot.slug, sampling_plan: computeSamplingPlan({ unit: input.unit, quantity: input.quantity, is_counted: true }, standard) };
            });
        }),
    };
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
    const replay = await storedReplay(idempotency, { actor, action: "receive" });
    if (replay) return replay;
    const po = await prisma.purchaseOrder.findUnique({ where: { slug: data.po_slug }, select: { id: true } });
    if (!po) throw qcNotFound("PO tidak ditemukan");

    return settleMutation(idempotency, { actor, action: "receive" }, () => prisma.$transaction(async (tx): Promise<Outcome> => {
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
    const replay = await storedReplay(idempotency, { actor, action: "receive" });
    if (replay) return replay;
    const identity = await findIncomingIdentity(slug);

    return settleMutation(idempotency, { actor, action: "receive" }, () => prisma.$transaction(async (tx): Promise<Outcome> => {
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
    const replay = await storedReplay(idempotency, { actor, action: "receive" });
    if (replay) return replay;
    const identity = await findIncomingIdentity(slug);

    return settleMutation(idempotency, { actor, action: "receive" }, () => prisma.$transaction(async (tx): Promise<Outcome> => {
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

// ─── Receive into QC HOLD (Q05) ──────────────────────────────────────────────
// S11: the QC destination of a row joins the hash only when the request sends it, so a key of an old request keeps its hash.
const receiveItemsHash = (items: ReceiveIncomingInput["items"]) =>
    items.map((item) => ({
        po_item_slug: item.po_item_slug,
        received_qty: new Prisma.Decimal(item.received_qty).toFixed(2),
        over_receipt_reason: item.over_receipt_reason?.trim() || null,
        supplier_batch: item.supplier_batch?.trim() || null,
        ...(item.destination_warehouse_slug === undefined ? {} : { destination_warehouse_slug: item.destination_warehouse_slug }),
    })).sort((left, right) => `${left.po_item_slug}|${left.supplier_batch ?? ""}`.localeCompare(`${right.po_item_slug}|${right.supplier_batch ?? ""}`));

/**
 * `Terima Fisik` in one transaction (S4-2b): the PO receipt (warehouse = the QC Warehouse Q, receipt_date = received_on), one lot
 * and one receipt item per received row, GOOD of each row at Q in the item ledger in its own posting group (BR14, BR32) at the
 * posting time (BR31), the consumed allocation, the PO status, and one audit event per row. The lot keeps the line unit; the
 * stock is in the item unit (BR9, BR15).
 */
/** The SJ fields and the SHA-256 of each new file join the hash only when the request sends them (S11, L464). */
const receiveSjHash = (data: ReceiveIncomingInput, files: readonly ArrivalFile[]) =>
    data.sj_number === undefined && data.sj_date === undefined && files.length === 0
        ? {}
        : { sj_number: data.sj_number?.trim() ?? null, sj_date: data.sj_date ?? null, sj_files: arrivalFilesHash(files) };

/** The PO category grant of the receive, checked before any file is read (api.md → Receive request, step 2). */
async function assertReceiveCategory(poId: string, actor: QCActor): Promise<void> {
    const po = await prisma.purchaseOrder.findUnique({ where: { id: poId }, select: { supplier: { select: { is_fragrance: true, source: true } } } });
    if (!po) throw qcNotFound("PO tidak ditemukan");
    assertPurchaseCategory(actor, po.supplier, "receive");
}

export const receive = async (slug: string, data: ReceiveIncomingInput, actor: QCActor): Promise<IncomingResult> => {
    // api.md → Receive request, steps 1–7: counts and sizes, grants, read and hash, replay, store, transaction, discard.
    const sjFiles = checkReceiveSjFiles(data.sj_files ?? []);
    const identity = await findIncomingIdentity(slug);
    await assertReceiveCategory(identity.po_id, actor);
    const files = await readArrivalFiles(sjFiles);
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
            ...receiveSjHash(data, files),
        }),
    };
    const replay = await storedReplay(idempotency, { actor, action: "receive" });
    if (replay) return replay;
    const receivedOn = resolveBusinessDate(data.received_on);
    const stored = files.length > 0 ? await storeArrivalFiles(identity.id, files) : [];
    const storedKeys = stored.map((file) => file.key);

    const result = await settleMutation(idempotency, { actor, action: "receive" }, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        const po = await lockPurchaseOrder(tx, identity.po_id);
        assertPurchaseCategory(actor, po, "receive");
        // Lock order PO → shipment (when linked) → incoming (flow.md → Lock order, N3): the receive writes the shipment ATA.
        const shipment = identity.tracking_shipment_id ? await lockArrivalShipment(tx, identity.tracking_shipment_id) : null;
        const incoming = await lockIncoming(tx, identity.id);
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.incoming_id) return null;
        if (incoming.status !== "AWAITING_RECEIPT") throw stateInvalid("Incoming sudah diterima atau dibatalkan");
        if (incoming.version !== data.expected_version) throw staleVersion();
        if (po.version !== data.expected_po_version) throw staleVersion();
        assertReceivablePo(po);
        // BR15, BR16: the receive date is not before the ship date; the shipment ATA becomes the receive date. A later refusal rolls both back.
        if (shipment) await recordShipmentArrival(tx, { shipment, receivedOn: receivedOn.date, actorEmail: actor.email });
        // BR3, BR4: the effective SJ number and date are the request values, or the stored ones when the request omits them.
        const sjNumber = (data.sj_number ?? incoming.sj_number ?? "").trim();
        if (!sjNumber) throw new ValidationError("Nomor SJ wajib diisi", [{ path: ["sj_number"], message: "Nomor SJ wajib diisi" }]);
        const sjDate = data.sj_date ? new Date(`${data.sj_date}T00:00:00.000Z`) : incoming.sj_date;
        if (!sjDate) throw new ValidationError("Tanggal SJ wajib diisi", [{ path: ["sj_date"], message: "Tanggal SJ wajib diisi" }]);
        if (receivedOn.date < sjDate) {
            throw new BadRequestError("Tanggal terima tidak boleh sebelum tanggal SJ", "STOCK_DATE_INVALID");
        }
        // BR3, BR9: the SJ data and the new files are written under the incoming lock. The deferred trigger and the
        // check below count the stored and the new Surat Jalan files together.
        await tx.qCIncoming.update({ where: { id: incoming.id }, data: { sj_number: sjNumber, sj_date: sjDate, sj_document_required: true } });
        const sjAttachments = stored.length === 0 ? [] : await createIncomingAttachments(tx, {
            incomingId: incoming.id,
            files: stored,
            title: () => `Surat Jalan ${sjNumber}`,
            uploadedBy: actor.email,
        });
        const activeSj = await tx.qCAttachment.count({ where: { incoming_id: incoming.id, document_type: "SURAT_JALAN", deleted_at: null } });
        if (activeSj === 0) {
            const message = "File Surat Jalan wajib dilampirkan";
            throw new ValidationError(message, [{ path: ["sj_files"], message }], 400, "QC_SJ_DOCUMENT_REQUIRED");
        }

        // BR3: the receive serves item rows only (`itemIncomingOnly` already answered 404 for an old incoming).
        const incomingItemRows = await tx.qCIncomingItem.findMany({
            where: { incoming_id: incoming.id, item_id: { not: null } },
            select: {
                id: true, po_item_id: true, item_id: true, item_type: true, allocated_qty: true, received_qty: true,
                destination_warehouse_id: true, destination_kind: true, po_item: { select: { slug: true, ...qcItemLineSelect } },
            },
        });
        const incomingItems = incomingItemRows.flatMap(({ item_id, item_type, po_item, ...item }) => (
            item_id === null || item_type === null || po_item === null ? [] : [{ ...item, item_id, item_type, po_item }]
        ));
        const itemBySlug = new Map(incomingItems.map((item) => [item.po_item.slug, item]));
        if (data.items.some((row) => !itemBySlug.has(row.po_item_slug))) {
            throw quantityMismatch("Item penerimaan tidak terdapat pada Incoming ini");
        }
        // BR15: the item-unit quantity of each row (quantity × line factor) is whole for FG and has at most 2 decimals for RM.
        const itemQtyOf = data.items.map((row, index) => {
            const { po_item } = itemBySlug.get(row.po_item_slug)!;
            const line = qcItemFields(po_item, 0);
            return itemUnitQuantity(
                { type: line.item.type, unit: line.item_unit },
                row.received_qty,
                line.item_unit_ratio,
                line.unit.name,
                ["items", index, "received_qty"],
                QC_ITEM_FLOW_ERROR_CODE.QC_ITEM_UNIT_QTY_INVALID,
            );
        });

        // Over-receipt guard per PO item: remaining = supplier open − allocations of other active Incoming − received
        // but not counted quantity of COUNT lots (BR5). The physical receipt of a COUNT incoming adds no coverage (BR3).
        const coverage = new Map((await loadSupplierCoverageForItems(tx, incomingItems.map((item) => item.po_item_id))).map((row) => [row.po_item_id, row]));
        for (const item of incomingItems) {
            const rows = data.items.filter((row) => row.po_item_slug === item.po_item.slug);
            if (rows.length === 0) continue;
            const line = coverage.get(item.po_item_id);
            const remaining = (line?.open_qty ?? new Prisma.Decimal(0))
                .minus((line?.active_incoming_qty ?? new Prisma.Decimal(0)).minus(item.allocated_qty))
                .minus(line?.uncounted_received_qty ?? 0);
            const total = sumDecimal(rows, (row) => row.received_qty);
            const check = classifyOverReceipt(remaining, total, rows.every((row) => Boolean(row.over_receipt_reason?.trim())));
            if (check === "NO_REMAINING") throw quantityMismatch(`Item PO ${item.po_item.slug} sudah tidak memiliki sisa yang dapat diterima`);
            if (check === "REASON_REQUIRED") throw quantityMismatch(`Alasan over-receipt wajib diisi untuk item PO ${item.po_item.slug}`);
            if (check === "OVER_TOLERANCE") throw quantityMismatch(`Qty over-receipt item PO ${item.po_item.slug} melebihi toleransi 10%`);
        }

        // Document locks (receipt sequence, lot numbers), then the warehouse share lock and the ledger.
        const receiptNumber = await nextPurchaseReceiptNumber(tx, receivedOn.period);
        const lotCodes = await nextQcNumbers(tx, "LOT", data.items.length);
        // BR13, BR14, BR44: the Warehouse locks FOR SHARE (Q and, for a QC change, the main holders), then the destination of each row.
        // The stock itself sits at Q (BR14); the destination is where the lot goes at the `Penyerahan`.
        const destinations = await resolveItemReceiveDestinations(tx, incoming.qc_warehouse_id, data.items.map((row, index) => {
            const item = itemBySlug.get(row.po_item_slug)!;
            return {
                po_item_slug: row.po_item_slug,
                item_type: item.item_type,
                stored_warehouse_id: item.destination_warehouse_id,
                stored_kind: item.destination_kind,
                requested_slug: row.destination_warehouse_slug,
                index,
            };
        }));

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
        const rows = data.items.map((row, index) => {
            const item = itemBySlug.get(row.po_item_slug)!;
            return { row, item, itemQty: itemQtyOf[index]!, lotId: crypto.randomUUID(), receiptItemId: crypto.randomUUID(), lotCode: lotCodes[index]! };
        });
        // BR14, BR31, BR32: GOOD of each row at Q, in the item unit, one posting group per row, at the posting time. The lot stays in
        // the line unit (BR9).
        const postings = await postItemQcEntries(tx, rows.map(({ item, itemQty }) => ({
            item_id: item.item_id, item_type: item.item_type, warehouse_id: incoming.qc_warehouse_id, stock_condition: "GOOD" as const, delta: itemQty,
        })), { actor: actor.email, reason: () => `QC receive ${receiptNumber}` });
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
                item_stock_movement_id: postings[index]!.movement_id,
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
                item_id: item.item_id,
                item_type: item.item_type,
                qc_warehouse_id: incoming.qc_warehouse_id,
                // BR14, BR36: the lot keeps the destination of its row (stored or the QC change); `hold_qty` waits for the QC decision.
                destination_warehouse_id: destinations.get(row.po_item_slug)!.warehouse_id,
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
        // BR14: the final destination of each received item is a snapshot on its row (one statement, no loop).
        const snapshots = [...new Map(data.items.map((row) => [itemBySlug.get(row.po_item_slug)!.id, destinations.get(row.po_item_slug)!])).entries()];
        await tx.$executeRaw`
            UPDATE qc_incoming_items AS item
            SET destination_warehouse_id = snapshot.warehouse_id, destination_kind = snapshot.kind, updated_at = NOW() AT TIME ZONE 'UTC'
            FROM (VALUES ${Prisma.join(snapshots.map(([id, destination]) => Prisma.sql`(${id}::uuid, ${destination.warehouse_id}, ${destination.kind}::"QCDestinationKind")`))}) AS snapshot(id, warehouse_id, kind)
            WHERE item.id = snapshot.id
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
        // BR32: one event per received row, each with its lot and its posting group; the first carries the idempotency key and the
        // request data (AB1: the SJ data and the type of each new file).
        await writeAuditEvents(tx, rows.map(({ lotId }, index) => ({
            event_type: "INCOMING_RECEIVED" as const,
            owner: { incoming_id: incoming.id },
            actor,
            lot_id: lotId,
            posting_group_id: postings[index]!.posting_group_id,
            source_type: "PURCHASE_RECEIPT",
            source_id: receiptId,
            ...(index === 0 && { idempotency }),
            payload: index === 0
                ? {
                    receipt_number: receiptNumber,
                    received_on: receivedOn.value,
                    items: receiveItemsHash(data.items),
                    sj_number: sjNumber,
                    sj_date: sjDate.toISOString().slice(0, 10),
                    sj_attachments: sjAttachments.map((file) => ({ slug: file.slug, document_type: file.document_type })),
                }
                : { receipt_number: receiptNumber },
        })));
        return storeResult(tx, idempotency, incoming.id);
    }, TX_OPTIONS)).catch(async (error: unknown) => {
        await discardArrivalObjects(storedKeys);
        throw error;
    });
    // A replay returns the first result, so the objects that this request stored are not used (api.md step 7).
    if (result.replayed) await discardArrivalObjects(storedKeys);
    return result;
};

// ─── Count and supplier coverage correction (Q06) ────────────────────────────
type LockedItemLot = Awaited<ReturnType<typeof lockItemLots>>[number];

/** Locks the requested item lots of one Incoming and checks their expected versions. */
async function lockIncomingLots(tx: QCClient, incomingId: string, requested: ReadonlyArray<{ lot_slug: string; expected_lot_version: number }>): Promise<Map<string, LockedItemLot>> {
    const identities = await tx.qCLot.findMany({ where: { incoming_id: incomingId, slug: { in: requested.map((row) => row.lot_slug) }, item_id: { not: null } }, select: { id: true } });
    if (identities.length !== new Set(requested.map((row) => row.lot_slug)).size) throw qcNotFound("Lot tidak ditemukan pada Incoming ini");
    const lots = await lockItemLots(tx, identities.map((lot) => lot.id));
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

const OVER_RECEIPT_REASON_REQUIRED = "Alasan kelebihan terhadap sisa PO wajib diisi";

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

        // BR7: a lot with an active count is never counted again. The user corrects the last count first.
        for (const row of data.count_items) {
            const lot = lots.get(row.lot_slug)!;
            if (lot.counted_at !== null) throw lotAlreadyCounted(lot.lot_code);
        }

        const { coverageMoved } = await postCounts({ tx, incoming, po, actor, occurredOn, idempotency }, data.count_items, lots);
        if (coverageMoved) await updatePurchaseOrderCoverage(tx, po.id, data.expected_po_version, actor.email);
        return storeResult(tx, idempotency, incoming.id);
    }, TX_OPTIONS));
};

type CountPostingContext = {
    tx: QCClient;
    incoming: LockedIncoming;
    po: LockedPo;
    actor: QCActor;
    occurredOn: ReturnType<typeof serverBusinessDate>;
    /** Set only when the count audit event carries the idempotency record of the request (a correction event carries it instead). */
    idempotency?: QCIdempotency | undefined;
};

/**
 * The count checks and postings shared by a count request and the replacement of a Koreksi Hitung (plan N7):
 * reference, BR5 reason, over-receipt guard (BR14), count rows, coverage rows, the GOOD posting at Q in the item unit (BR14, BR15,
 * BR32: one posting group per moving count row), lot update, and audit.
 * The caller holds the PO, Incoming, and lot locks, passes the freshly locked lots, and moves the PO version.
 */
async function postCounts(
    { tx, incoming, po, actor, occurredOn, idempotency }: CountPostingContext,
    rows: CountIncomingInput["count_items"],
    lots: Map<string, LockedItemLot>,
): Promise<{ coverageMoved: boolean }> {
    const countRule = incoming.coverage_rule === "COUNT";
    // matches_sj records actual = SJ (spec §7). The SJ quantity belongs to the Incoming item, so it is the reference
    // only for an item with one lot. The contract gives no SJ split per batch: several lots need an explicit actual_qty.
    const sjItems = await tx.qCIncomingItem.findMany({
        where: { id: { in: [...new Set([...lots.values()].map((lot) => lot.incoming_item_id))] } },
        select: { id: true, sj_qty: true, _count: { select: { lots: true } } },
    });
    const sjReference = new Map(sjItems.map((item) => [item.id, item._count.lots === 1 ? item.sj_qty : null]));
    const lines = await readItemLines(tx, [...lots.values()].map((lot) => lot.po_item_id));
    const reasonIssues: Array<{ path: Array<string | number>; message: string }> = [];
    const counts = rows.map((row, index) => {
        const lot = lots.get(row.lot_slug)!;
        // A count needs the whole custody in HOLD; decisions, issues, and loans block it.
        if (hasDownstream(lot)) throw downstreamExists(`Lot ${lot.lot_code} sudah memiliki keputusan atau pengeluaran`);
        const sjQty = sjReference.get(lot.incoming_item_id) ?? null;
        if (row.matches_sj && sjQty === null) {
            throw quantityMismatch(`Item lot ${lot.lot_code} memiliki beberapa batch; isi jumlah aktual per lot`);
        }
        const expected = sjQty ?? lot.received_qty;
        const actual = row.matches_sj ? expected : new Prisma.Decimal(row.actual_qty ?? 0);
        // BR5: a reason is required only when the actual quantity differs from the reference quantity.
        if (!actual.equals(expected) && !row.reason?.trim()) {
            reasonIssues.push({ path: ["count_items", index, "reason"], message: "Alasan selisih wajib diisi" });
        }
        // BR15: the item-unit quantity of the resolved actual (quantity × line factor) is whole for FG and has at most 2 decimals for
        // RM, by the item type and not by the destination. The check runs on the resolved actual, so matches_sj cannot post a
        // fractional SJ quantity to an FG lot, and before the ledger.
        const line = lines.get(lot.po_item_id)!;
        const itemActual = itemQtyOfLine(line, actual, ["count_items", index, "actual_qty"]);
        // The accepted quantity passed the same check when it was received or counted, so only its item-unit value is read here.
        const itemDelta = itemActual.minus(itemQtyOfLine(line, lot.accepted_qty, ["count_items", index, "actual_qty"]));
        const delta = actual.minus(lot.accepted_qty);
        if (delta.isNegative() && delta.abs().gt(lot.hold_qty)) throw insufficientBalance("Saldo HOLD lot tidak mencukupi untuk koreksi hitung");
        // Supplier coverage moves by the delta of a LEGACY lot (its receipt already posted the received quantity).
        // A COUNT lot earns its first coverage at its first active count: the whole counted quantity (BR4).
        const coverageDelta = countRule && lot.counted_at === null ? actual : delta;
        return { row, index, lot, expected, actual, delta, itemDelta, coverageDelta };
    });
    // One 422 for the whole request, before any write: every row without a reason names its own path.
    if (reasonIssues.length > 0) throw new ValidationError("Alasan selisih wajib diisi", reasonIssues);

    // Positive coverage deltas use the receipt over-receipt guard per PO item (contract §7). The room excludes
    // the received but not counted quantity of the other COUNT lots; the lots of this request convert into coverage.
    const byItem = new Map<string, typeof counts>();
    for (const count of counts) byItem.set(count.lot.po_item_id, [...(byItem.get(count.lot.po_item_id) ?? []), count]);
    const coverage = new Map((await loadSupplierCoverageForItems(tx, [...byItem.keys()])).map((row) => [row.po_item_id, row]));
    // BR14: a missing over-receipt reason is a field error, one detail per positive row without a reason.
    const overReceiptIssues: Array<{ path: Array<string | number>; message: string }> = [];
    for (const [poItemId, itemCounts] of byItem) {
        const net = sumDecimal(itemCounts, (count) => count.coverageDelta);
        if (net.lte(0)) continue;
        const line = coverage.get(poItemId);
        const convertingNow = countRule ? sumDecimal(itemCounts.filter((count) => count.lot.counted_at === null), (count) => count.lot.received_qty) : new Prisma.Decimal(0);
        const remaining = (line?.open_qty ?? new Prisma.Decimal(0))
            .minus(line?.active_incoming_qty ?? 0)
            .minus((line?.uncounted_received_qty ?? new Prisma.Decimal(0)).minus(convertingNow));
        // BR16: the reason sits on the excess rows (new quantity above the lot quantity before this count; after a
        // reversal that is the previous_qty of the source count). Without an excess row it sits on the last row of the item
        // whose coverage change is positive, so the reason is stored with that coverage row. A positive net has one.
        const excess = itemCounts.filter((count) => count.actual.gt(count.lot.accepted_qty));
        const reasonRows = excess.length > 0 ? excess : [itemCounts.filter((count) => count.coverageDelta.gt(0)).at(-1)!];
        const check = classifyOverReceipt(remaining, net, reasonRows.every((count) => Boolean(count.row.over_receipt_reason?.trim())));
        if (check === "NO_REMAINING") throw quantityMismatch("Kelebihan hitung tidak dapat diposting: item PO sudah tidak memiliki sisa");
        if (check === "OVER_TOLERANCE") throw quantityMismatch("Kelebihan hitung melebihi toleransi 10%");
        if (check === "REASON_REQUIRED") {
            for (const count of reasonRows) {
                if (!count.row.over_receipt_reason?.trim()) {
                    overReceiptIssues.push({ path: ["count_items", count.index, "over_receipt_reason"], message: OVER_RECEIPT_REASON_REQUIRED });
                }
            }
        }
    }
    if (overReceiptIssues.length > 0) throw new ValidationError(OVER_RECEIPT_REASON_REQUIRED, overReceiptIssues);

    // BR14, BR32: GOOD at Q in the item unit, one posting group per moving count row. A row whose item-unit delta is zero posts nothing.
    const moving = counts.filter((count) => !count.itemDelta.isZero());
    const postings = await postItemQcEntries(tx, moving.map(({ lot, itemDelta }) => ({
        item_id: lot.item_id, item_type: lot.item_type, warehouse_id: incoming.qc_warehouse_id, stock_condition: "GOOD" as const, delta: itemDelta,
    })), { actor: actor.email, reason: () => "QC count correction" });
    const groupOfCount = new Map(moving.map((count, index) => [count, postings[index]!.posting_group_id]));
    const countRows = counts.map((count) => ({ ...count, id: crypto.randomUUID(), posting_group_id: groupOfCount.get(count) ?? null }));
    await tx.qCCount.createMany({
        data: countRows.map(({ id, row, lot, expected, actual, delta, posting_group_id }) => ({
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
            posting_group_id,
            occurred_on: occurredOn.date,
            created_by: actor.email,
            created_by_id: actor.id,
        })),
    });
    const coverageMoves = countRows.filter((count) => !count.coverageDelta.isZero());
    if (coverageMoves.length > 0) {
        await tx.purchaseReceiptQuantityCorrection.createMany({
            data: coverageMoves.map(({ id, row, lot, coverageDelta }) => ({
                slug: `prqc-${crypto.randomUUID()}`,
                po_id: po.id,
                po_item_id: lot.po_item_id,
                receipt_item_id: lot.receipt_item_id,
                count_id: id,
                delta_qty: coverageDelta,
                over_receipt_reason: coverageDelta.gt(0) ? row.over_receipt_reason?.trim() || null : null,
                occurred_on: occurredOn.date,
                created_by: actor.email,
            })),
        });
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
    await writeAuditEvents(tx, countRows.map(({ id, lot, delta, posting_group_id }, index) => ({
        event_type: "INCOMING_COUNTED" as const,
        owner: { incoming_id: incoming.id },
        actor,
        lot_id: lot.id,
        source_type: "QC_COUNT",
        source_id: id,
        posting_group_id,
        ...(index === 0 && idempotency && { idempotency }),
        payload: { delta_qty: delta.toFixed(2) },
    })));
    return { coverageMoved: coverageMoves.length > 0 };
}

// ─── Corrections (Q06 RECEIVE/COUNT, Q08 DECISION) ───────────────────────────
type CorrectionContext = {
    tx: QCClient;
    incoming: LockedIncoming;
    po: LockedPo;
    data: CorrectIncomingInput;
    actor: QCActor;
    occurredOn: ReturnType<typeof serverBusinessDate>;
    idempotency: QCIdempotency;
};

async function correctReceive({ tx, incoming, po, data, actor, occurredOn, idempotency }: CorrectionContext): Promise<void> {
    const lotIdentity = await tx.qCLot.findFirst({ where: { incoming_id: incoming.id, slug: data.source_event_slug, item_id: { not: null } }, select: { id: true } });
    if (!lotIdentity) throw qcNotFound("Lot sumber koreksi tidak ditemukan pada Incoming ini");
    const [lot] = await lockItemLots(tx, [lotIdentity.id]);
    if (!lot || lot.receive_corrections.length > 0) throw stateInvalid("Penerimaan lot sudah dikoreksi");
    // BR45: a lot with a `Penyerahan` that is not reversed is refused before the general downstream guard.
    if (lot.handed_over_qty.gt(0)) throw lotHandedOver(lot.lot_code);
    if (hasDownstream(lot)) throw downstreamExists("Lot sudah memiliki keputusan atau pengeluaran; selesaikan dokumen terkait");
    if (!lot.accepted_qty.equals(lot.received_qty)) throw downstreamExists("Balik koreksi hitung lot terlebih dahulu");
    // A counted COUNT lot holds supplier coverage; the count correction reverses it before the receipt can be reversed.
    if (incoming.coverage_rule === "COUNT" && lot.counted_at !== null) throw downstreamExists("Balik koreksi hitung lot terlebih dahulu");
    if (lot.hold_qty.lt(lot.received_qty)) throw insufficientBalance("Saldo HOLD lot tidak mencukupi untuk koreksi penerimaan");

    const original = await tx.purchaseReceiptItem.findUniqueOrThrow({
        where: { id: lot.receipt_item_id },
        select: { id: true, receipt: { select: { receipt_date: true } } },
    });
    const receiptNumber = await nextPurchaseReceiptNumber(tx, occurredOn.period);
    // BR14, BR32: the receipt posted GOOD at Q in the item unit; the correction takes the same quantity out, in its own posting group.
    const line = qcItemFields(
        await tx.purchaseOrderItem.findUniqueOrThrow({ where: { id: lot.po_item_id }, select: qcItemLineSelect }),
        lot.received_qty,
    );
    const itemQty = itemUnitQuantity({ type: line.item.type, unit: line.item_unit }, lot.received_qty.toFixed(2), line.item_unit_ratio, line.unit.name, ["qty"], QC_ITEM_FLOW_ERROR_CODE.QC_ITEM_UNIT_QTY_INVALID);
    const [posting] = await postItemQcEntries(tx, [{
        item_id: lot.item_id, item_type: lot.item_type, warehouse_id: incoming.qc_warehouse_id, stock_condition: "GOOD", delta: itemQty.negated(),
    }], { actor: actor.email, reason: () => `QC receive correction ${receiptNumber}` });
    const postingGroupId = posting!.posting_group_id;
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
            po_version: po.version + 1,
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
            item_stock_movement_id: posting!.movement_id,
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

/** Reverses the last count of a lot and, with a replacement (BR12), records the new count. Returns true when the coverage moved. */
async function correctCount({ tx, incoming, po, data, actor, occurredOn, idempotency }: CorrectionContext): Promise<boolean> {
    const count = await tx.qCCount.findFirst({
        where: { incoming_id: incoming.id, slug: data.source_event_slug },
        include: { corrections: { select: { id: true } }, receipt_correction: { select: { id: true, delta_qty: true } } },
    });
    if (!count) throw qcNotFound("Hitung sumber koreksi tidak ditemukan pada Incoming ini");
    const [lot] = await lockItemLots(tx, [count.lot_id]);
    if (!lot) throw qcNotFound("Lot tidak ditemukan");
    // AB7: the replacement belongs to the lot of the source count. The lot version is the one the client saw before the reversal.
    const replacement = data.count_items;
    if (replacement) {
        if (replacement[0]?.lot_slug !== lot.slug) {
            throw new ValidationError("Hitung pengganti harus untuk lot hitung sumber", [{ path: ["count_items", 0, "lot_slug"], message: "Hitung pengganti harus untuk lot hitung sumber" }]);
        }
        if (replacement[0].expected_lot_version !== lot.version) throw staleVersion();
    }
    // A RECEIVE correction ends the lot: its counts stay as history and no longer move HOLD or coverage.
    if (lot.receive_corrections.length > 0) throw stateInvalid("Penerimaan lot sudah dikoreksi");
    if (count.corrections.length > 0) throw stateInvalid("Hitung sudah dikoreksi");
    const active = await tx.qCCount.findMany({
        where: { lot_id: lot.id, corrections: { none: {} } },
        orderBy: [{ created_at: "desc" }, { id: "desc" }],
        select: { id: true },
    });
    if (active[0]?.id !== count.id) throw stateInvalid("Hanya hitung terakhir lot yang dapat dikoreksi");
    // Dependency guard before any ledger posting (R3-F6): decisions, issues, and loans block the reversal.
    // BR45: a lot with a `Penyerahan` that is not reversed answers its own code first.
    if (lot.handed_over_qty.gt(0)) throw lotHandedOver(lot.lot_code);
    if (hasDownstream(lot)) throw downstreamExists("Lot sudah memiliki keputusan atau pengeluaran; selesaikan dokumen terkait");
    if (count.delta_qty.gt(0) && lot.hold_qty.lt(count.delta_qty)) throw insufficientBalance("Saldo HOLD lot tidak mencukupi untuk koreksi hitung");

    // The HOLD balance reverses the count delta. The coverage reverses what the count posted: the same delta for a
    // LEGACY lot, the whole counted quantity of a COUNT lot's first count (BR4).
    const delta = count.delta_qty.negated();
    const coverageDelta = incoming.coverage_rule === "COUNT" ? (count.receipt_correction?.delta_qty.negated() ?? new Prisma.Decimal(0)) : delta;
    // Reversing a negative count raises coverage: it uses the count over-receipt guard (contract §7), and the
    // mandatory correction reason is the over-receipt reason.
    let overReceiptReason: string | null = null;
    if (coverageDelta.gt(0)) {
        const [line] = await loadSupplierCoverageForItems(tx, [lot.po_item_id]);
        const remaining = (line?.open_qty ?? new Prisma.Decimal(0)).minus(line?.active_incoming_qty ?? 0).minus(line?.uncounted_received_qty ?? 0);
        const check = classifyOverReceipt(remaining, coverageDelta, true);
        if (check === "NO_REMAINING") throw quantityMismatch("Koreksi hitung tidak dapat diposting: item PO sudah tidak memiliki sisa");
        if (check === "OVER_TOLERANCE") throw quantityMismatch("Koreksi hitung melebihi toleransi 10%");
        if (check === "OVER_WITH_REASON") overReceiptReason = data.reason.trim();
    }
    // BR14, BR32: the reversed count moves GOOD at Q by the opposite item-unit delta, in its own posting group; a shortage refuses (BR19).
    let postingGroupId: string | null = null;
    if (!delta.isZero()) {
        const line = (await readItemLines(tx, [lot.po_item_id])).get(lot.po_item_id)!;
        const itemDelta = itemQtyOfLine(line, lot.accepted_qty.plus(delta), ["qty"]).minus(itemQtyOfLine(line, lot.accepted_qty, ["qty"]));
        const [posting] = await postItemQcEntries(tx, [{
            item_id: lot.item_id, item_type: lot.item_type, warehouse_id: incoming.qc_warehouse_id, stock_condition: "GOOD", delta: itemDelta,
        }], { actor: actor.email, reason: () => "QC count correction reversal" });
        postingGroupId = posting!.posting_group_id;
    }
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
    if (!coverageDelta.isZero()) {
        await tx.purchaseReceiptQuantityCorrection.create({
            data: {
                slug: `prqc-${crypto.randomUUID()}`,
                po_id: incoming.po_id,
                po_item_id: lot.po_item_id,
                receipt_item_id: lot.receipt_item_id,
                incoming_correction_id: correctionId,
                reversal_of_id: count.receipt_correction!.id,
                delta_qty: coverageDelta,
                over_receipt_reason: overReceiptReason,
                occurred_on: occurredOn.date,
                created_by: actor.email,
            },
        });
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
    await writeAuditEvents(tx, [{
        event_type: "INCOMING_CORRECTED", owner: { incoming_id: incoming.id }, actor, lot_id: lot.id, idempotency,
        source_type: "QC_INCOMING_CORRECTION", source_id: correctionId, posting_group_id: postingGroupId,
        payload: { kind: "COUNT", source_event_slug: data.source_event_slug, delta_qty: delta.toFixed(2) },
    }]);
    if (!replacement) return !coverageDelta.isZero();

    // BR12: the replacement runs the shared count checks on the lot as the reversal left it, in this transaction.
    // Any refusal throws here and rolls the reversal back with it.
    const [reversed] = await lockItemLots(tx, [lot.id]);
    const posted = await postCounts({ tx, incoming, po, actor, occurredOn }, replacement, new Map([[reversed!.slug, reversed!]]));
    return !coverageDelta.isZero() || posted.coverageMoved;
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
            // AB9: the replacement is part of the request. The key stays absent without one, so older stored hashes still match.
            ...(data.count_items && { count_items: countItemsHash(data.count_items) }),
        }),
    };
    const affectsCoverage = data.correction_kind !== "DECISION";
    // BR15: a COUNT correction needs the keys of a count (count + category receive). RECEIVE and DECISION
    // corrections need qc:incoming:correct; RECEIVE also needs the category reverse key. The key check runs before any read or write.
    assertPermission(actor, data.correction_kind === "COUNT" ? PERMISSIONS.qc.incomingCount : PERMISSIONS.qc.incomingCorrect);
    const categoryAction: PurchaseCategoryAction = data.correction_kind === "COUNT" ? "receive" : data.correction_kind === "RECEIVE" ? "reverse" : "read";
    const access: ReplayAccess = { actor, action: categoryAction };
    const replay = await storedReplay(idempotency, access);
    if (replay) return replay;
    const occurredOn = serverBusinessDate();
    const identity = await findIncomingIdentity(slug);

    return settleMutation(idempotency, access, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        // Every kind takes the PO row lock first (plan N2, D14): a DECISION correction can void a follow-up and reverse its coverage.
        const po = await lockPurchaseOrder(tx, identity.po_id);
        assertPurchaseCategory(actor, po, categoryAction);
        const incoming = await lockIncoming(tx, identity.id);
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.incoming_id) return null;
        if (incoming.status === "AWAITING_RECEIPT" || incoming.status === "CANCELLED") throw stateInvalid("Incoming belum diterima atau sudah dibatalkan");
        if (incoming.version !== data.expected_version) throw staleVersion();
        if (affectsCoverage && po.version !== data.expected_po_version) throw staleVersion();
        const context: CorrectionContext = { tx, incoming, po, data, actor, occurredOn, idempotency };
        if (data.correction_kind === "RECEIVE") await correctReceive(context);
        else if (data.correction_kind === "COUNT") {
            // One PO version step for the reversal and the replacement together, after both moved the coverage.
            if (await correctCount(context)) await updatePurchaseOrderCoverage(tx, incoming.po_id, data.expected_po_version!, actor.email);
        } else await correctDecision(context);
        return storeResult(tx, idempotency, incoming.id);
    }, TX_OPTIONS));
};

async function correctDecision({ tx, incoming, po, data, actor, occurredOn, idempotency }: CorrectionContext): Promise<void> {
    const decision = await tx.qCDecision.findFirst({
        where: { incoming_id: incoming.id, slug: data.source_event_slug },
        include: { corrections: { select: { id: true } } },
    });
    if (!decision) throw qcNotFound("Keputusan sumber koreksi tidak ditemukan pada Incoming ini");
    const [lot] = await lockItemLots(tx, [decision.lot_id]);
    if (!lot) throw qcNotFound("Lot tidak ditemukan");
    if (decision.corrections.length > 0) throw stateInvalid("Keputusan sudah dikoreksi");
    // BR45: a lot with a `Penyerahan` that is not reversed cannot take a decision correction.
    if (lot.handed_over_qty.gt(0)) throw lotHandedOver(lot.lot_code);
    // GOOD that is allocated or consumed downstream blocks an unsafe reversal.
    if (lot.good_qty.minus(lot.allocated_good_qty).lt(decision.good_qty) || lot.reject_qty.lt(decision.reject_qty)) {
        throw downstreamExists("Saldo keputusan sudah dialokasikan atau dipakai dokumen lain; selesaikan dokumen terkait");
    }
    const total = decision.good_qty.plus(decision.reject_qty);
    // BR14, BR32: the good part never moved at Q, so only the rejected part returns from REJECT to GOOD, in the one group of this correction.
    // A correction with no rejected part posts nothing and keeps a fresh group id for its row.
    let postingGroupId: string = crypto.randomUUID();
    if (decision.reject_qty.gt(0)) {
        const line = (await readItemLines(tx, [lot.po_item_id])).get(lot.po_item_id)!;
        const rejected = itemQtyOfLine(line, decision.reject_qty, ["qty"]);
        const [posting] = await postItemQcGroups(tx, [[
            { item_id: lot.item_id, item_type: lot.item_type, warehouse_id: incoming.qc_warehouse_id, stock_condition: "REJECT", delta: rejected.negated() },
            { item_id: lot.item_id, item_type: lot.item_type, warehouse_id: incoming.qc_warehouse_id, stock_condition: "GOOD", delta: rejected },
        ]], { actor: actor.email, reason: () => "QC decision correction" });
        postingGroupId = posting!.posting_group_id;
    }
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
    // BR40, N7: the lot lost its decided GOOD, so its DRAFT line goes.
    await syncPenyerahanDrafts(tx, [lot.id]);
    // The follow-up of the decision is voided; a REPLACE one also reverses its coverage and moves the PO version.
    await voidRejectFollowupForDecision(tx, {
        qc_decision_id: decision.id, correction_id: correctionId, receipt_item_id: lot.receipt_item_id,
        po: { id: po.id, version: po.version }, actor_email: actor.email, occurred_on: occurredOn.date,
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
        // Only an item with the key carries it: the hash of an item without it stays the hash of the code before the
        // key, so the retry of an older decision still replays (AB15, L464).
        ...(item.sampling_plan_key !== undefined && { sampling_plan_key: item.sampling_plan_key }),
        // The same for the chosen version and its reason (sampling-standard-simplify api.md → Decision item, L464).
        ...(item.sampling_standard_slug !== undefined && { sampling_standard_slug: item.sampling_standard_slug }),
        ...(item.sampling_reason !== undefined && { sampling_reason: item.sampling_reason.trim() }),
    })).sort((left, right) => left.lot_slug.localeCompare(right.lot_slug));

/** The default version and each chosen PUBLISHED version of one decision, by slug (sampling-standard-simplify BR12). */
type DecisionStandards = { active: ActiveStandard; chosen: ReadonlyMap<string, NonNullable<ActiveStandard>> };

/**
 * One read of the versions of a decision after its table lock (flow.md → Locks step 5): the default and each chosen
 * slug that names a PUBLISHED version, with their matrices, one statement per table and none per lot (D09). A slug of
 * the draft, of an archived version, or of no version has no entry in `chosen`.
 */
async function readDecisionStandards(tx: QCClient, chosenSlugs: readonly string[]): Promise<DecisionStandards> {
    const rows = await tx.qCSamplingStandard.findMany({
        where: chosenSlugs.length === 0
            ? { is_default: true }
            : { OR: [{ is_default: true }, { slug: { in: [...chosenSlugs] }, status: "PUBLISHED" }] },
        include: samplingStandardInclude,
    });
    const versions = rows.map((row) => ({ row, version: { id: row.id, standard: toSamplingPlanStandard(row) } }));
    return {
        active: versions.find(({ row }) => row.is_default)?.version ?? null,
        chosen: new Map(versions.filter(({ row }) => chosenSlugs.includes(row.slug)).map(({ row, version }) => [row.slug, version])),
    };
}

/**
 * Moves HOLD quantities of counted lots to GOOD and REJECT in one posting group. The rest stays HOLD,
 * other lots keep their own state, and REJECT creates no supplier claim or replacement obligation.
 * After the lot locks the service takes the table lock of the sampling standard in SHARE mode, then computes the
 * sampling plan of each decided lot from the default version or from the version that the item chose
 * (sampling-standard-simplify BR12, flow.md → Locks). A chosen version that is not PUBLISHED, a chosen version for a
 * lot without a plan, or a `sampling_plan_key` that is not the key of the plan refuses the whole request; each plan of
 * row 6 is stored with its decision, whether its version was the default, and the reason of a chosen version (BR13, S10).
 */
export const recordDecisions = async (slug: string, data: DecideIncomingInput, actor: QCActor): Promise<IncomingResult> => {
    const idempotency: QCIdempotency = {
        scope: qcScope("QC_INCOMING_DECIDE", actor.id),
        key: data.idempotency_key,
        hash: qcRequestHash({ slug, expected_version: data.expected_version, items: decisionItemsHash(data.decision_items) }),
    };
    const chosenSlugs = [...new Set(data.decision_items.flatMap((item) => (item.sampling_standard_slug === undefined ? [] : [item.sampling_standard_slug])))];
    // BR12, AB1: an item that names its version needs the choose key. The key check runs before any read or write.
    if (chosenSlugs.length > 0) assertPermission(actor, PERMISSIONS.qc.incomingSamplingChoose);
    const replay = await storedReplay(idempotency, { actor, action: "read" });
    if (replay) return replay;
    const occurredOn = serverBusinessDate();
    const identity = await findIncomingIdentity(slug);

    return settleMutation(idempotency, { actor, action: "read" }, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        // A REJECT creates a follow-up of the PO, so the PO row lock comes first (plan N2, D14).
        const po = await lockPurchaseOrder(tx, identity.po_id);
        assertPurchaseCategory(actor, po, "read");
        const incoming = await lockIncoming(tx, identity.id);
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.incoming_id) return null;
        if (incoming.status === "AWAITING_RECEIPT" || incoming.status === "CANCELLED") throw stateInvalid("Incoming belum diterima atau sudah dibatalkan");
        if (incoming.version !== data.expected_version) throw staleVersion();
        const lots = await lockIncomingLots(tx, incoming.id, data.decision_items);
        const itemLines = await readItemLines(tx, [...lots.values()].map((lot) => lot.po_item_id));

        const decisions = data.decision_items.map((row, index) => {
            const lot = lots.get(row.lot_slug)!;
            if (lot.counted_at === null) throw stateInvalid(`Lot ${lot.lot_code} belum selesai dihitung`);
            const good = new Prisma.Decimal(row.good_qty);
            const reject = new Prisma.Decimal(row.reject_qty);
            // BR15: both quantities in the item unit (× the line factor), by the item type of the line, before the ledger. Only the
            // REJECT part moves stock at Q, so its item-unit value is the one that posts.
            const line = itemLines.get(lot.po_item_id)!;
            itemQtyOfLine(line, good, ["decision_items", index, "good_qty"]);
            const itemReject = itemQtyOfLine(line, reject, ["decision_items", index, "reject_qty"]);
            if (good.plus(reject).lte(0)) throw quantityMismatch("Jumlah GOOD dan REJECT harus lebih dari 0");
            if (good.plus(reject).gt(lot.hold_qty)) throw insufficientBalance(`Keputusan lot ${lot.lot_code} melebihi saldo HOLD`);
            return { row, lot, good, reject, itemReject, id: crypto.randomUUID() };
        });

        // D14, flow.md → Locks step 4: after the lot locks, the table lock in SHARE mode waits for a standard write in
        // progress and keeps the next one out until this commit. Two decisions do not block each other.
        await tx.$executeRaw`LOCK TABLE qc_sampling_standards IN SHARE MODE`;
        // Step 5, BR12, AB12, AB13: the plan of each locked lot, from one read of the default and the chosen versions and
        // one read of the lot units. Both reads run after the locks, so a default move, an archive, or a unit change
        // that committed while the request waited counts.
        const { active, chosen } = await readDecisionStandards(tx, chosenSlugs);
        const planLines = await readLotLines(tx, decisions.map(({ lot }) => lot.id));
        const planned = decisions.map((decision) => {
            const chosenSlug = decision.row.sampling_standard_slug;
            const version = chosenSlug === undefined ? active : chosen.get(chosenSlug);
            // BR14, AC18, AC20: the chosen version is the draft, an archived version, or no version.
            if (version === undefined) throw samplingPlanChanged();
            // BR16: the units by id and the lot quantity in `PCS`, read after the lot locks.
            const input = lotPlanInput(planLines.get(decision.lot.id)!, decision.lot.accepted_qty);
            const plan = computeSamplingPlan(
                { unit: input.unit, quantity: input.quantity, is_counted: true },
                version?.standard ?? null,
            );
            // BR12, AC29: a lot without a plan carries no version.
            if (chosenSlug !== undefined && plan.state !== "APPLICABLE") throw samplingPlanChanged();
            return { ...decision, version, plan };
        });
        if (planned.some(({ row, plan }) => row.sampling_plan_key !== undefined && row.sampling_plan_key !== plan.plan_key)) throw samplingPlanChanged();

        // BR14, BR32: the rejected part of a decision row moves GOOD → REJECT at Q in the item unit, both entries in the one posting
        // group of the row; the good part stays GOOD at Q. A row with no rejected part posts nothing and keeps a fresh group id.
        const rejecting = decisions.filter(({ reject }) => reject.gt(0));
        const rejectPostings = await postItemQcGroups(tx, rejecting.map(({ lot, itemReject }) => [
            { item_id: lot.item_id, item_type: lot.item_type, warehouse_id: incoming.qc_warehouse_id, stock_condition: "GOOD" as const, delta: itemReject.negated() },
            { item_id: lot.item_id, item_type: lot.item_type, warehouse_id: incoming.qc_warehouse_id, stock_condition: "REJECT" as const, delta: itemReject },
        ]), { actor: actor.email, reason: () => "QC quality decision" });
        const groupOfDecision = new Map(rejecting.map((decision, index) => [decision.id, rejectPostings[index]!.posting_group_id]));
        const decisionGroups = new Map(decisions.map(({ id }) => [id, groupOfDecision.get(id) ?? crypto.randomUUID()]));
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
                posting_group_id: decisionGroups.get(id)!,
                occurred_on: occurredOn.date,
                created_by: actor.email,
                created_by_id: actor.id,
            })),
        });
        // S10, AB5: the stored plan is the server plan of a lot in row 6, never a value of the request. BR13: it keeps
        // whether its version was the default read under the table lock. The reason stays only for a named version
        // other than that default (data.md → chosen_reason); the request hash still holds it (L464).
        const planRows = planned.flatMap(({ id, row, plan, version }) => (plan.state === "APPLICABLE" && version ? [{
            decision_id: id,
            standard_id: version.id,
            was_default: version.id === active?.id,
            chosen_reason: row.sampling_standard_slug === undefined || version.id === active?.id ? null : row.sampling_reason?.trim() ?? null,
            level: plan.level,
            lot_min: plan.lot_min,
            lot_max: plan.lot_max,
            lot_qty: plan.lot_qty,
            cell_sample_size: plan.cell_sample_size,
            cell_ac: plan.cell_ac,
            sample_size: plan.sample_size,
            ac: plan.ac,
            full_inspection_reason: plan.full_inspection,
        }] : []));
        if (planRows.length > 0) await tx.qCDecisionSamplingPlan.createMany({ data: planRows });
        // BR6, BR18: a REJECT of a COUNT or DIRECT incoming waits for Purchasing, one follow-up per lot. A LEGACY incoming keeps today's behavior (BR12).
        if (incoming.coverage_rule === "COUNT" || incoming.coverage_rule === "DIRECT") {
            await createRejectFollowups(tx, decisions.filter(({ reject }) => reject.gt(0)).map(({ id, lot, reject }) => ({
                po_id: po.id, po_item_id: lot.po_item_id, qc_lot_id: lot.id, qc_decision_id: id, reject_qty: reject,
            })));
        }
        const lotUpdates = decisions.map(({ lot, good, reject }) => Prisma.sql`(${lot.id}::uuid, ${good.toFixed(2)}::numeric, ${reject.toFixed(2)}::numeric)`);
        await tx.$executeRaw`
            UPDATE qc_lots AS lot
            SET hold_qty = lot.hold_qty - change.good - change.reject, good_qty = lot.good_qty + change.good,
                reject_qty = lot.reject_qty + change.reject, version = lot.version + 1, updated_at = NOW() AT TIME ZONE 'UTC'
            FROM (VALUES ${Prisma.join(lotUpdates)}) AS change(id, good, reject)
            WHERE lot.id = change.id
        `;
        // BR40, N7: a lot with decided GOOD joins the open DRAFT of its incoming and destination type, or creates it.
        await syncPenyerahanDrafts(tx, decisions.map(({ lot }) => lot.id));
        await refreshIncomingStatuses(tx, [incoming.id]);
        await writeAuditEvents(tx, decisions.map(({ id, lot, good, reject }, index) => ({
            event_type: "INCOMING_DECIDED" as const,
            owner: { incoming_id: incoming.id },
            actor,
            lot_id: lot.id,
            source_type: "QC_DECISION",
            source_id: id,
            posting_group_id: decisionGroups.get(id)!,
            ...(index === 0 && { idempotency }),
            payload: { good_qty: good.toFixed(2), reject_qty: reject.toFixed(2) },
        })));
        return storeResult(tx, idempotency, incoming.id, { active });
    }, TX_OPTIONS));
};
