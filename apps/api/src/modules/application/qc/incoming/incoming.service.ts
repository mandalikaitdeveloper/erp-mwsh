import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { ValidationError } from "../../../../lib/errors.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import {
    assertPermission,
    assertQcCategory,
    dateOnly,
    findQcReplay,
    qcNotFound,
    qcRequestHash,
    qcScope,
    readableQcCategories,
    serverBusinessDate,
    staleVersion,
    stateInvalid,
    supplierCategoryWhere,
    writeAuditEvents,
    type QcCategoryAction,
    type QCActor,
    type QCIdempotency,
} from "../internal/qc.shared.js";
import { incomingFromShipment, lockArrivalShipment, lockPurchaseOrder } from "./internal/incoming-arrival.shared.js";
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
import { incomingListSelect, itemIncomingOnly, loadIncomingRows, projectIncoming, projectIncomingList } from "./internal/incoming-read.shared.js";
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

// QC Incoming aggregate: arrival from a Tracking shipment, receipt into QC HOLD, counts, quality decisions, and corrections.
// Lock order on every path: PO, shipment (when linked), Incoming, lots, then (decision only) the sampling standard table lock in
// SHARE mode (sampling-standard-simplify flow.md → Locks), then the document-number lock; the Warehouse and item locks of the item
// ledger come last, inside the posting adapter (qc/internal/qc-item-stock.shared.ts).
// The parts live in their own files: incoming.receive.service.ts, incoming.count.service.ts, incoming.decision.service.ts.
// `correct` opens the transaction of a correction; the reversal of each kind stands in internal/ (R003).

// The moved functions keep their names here, so the callers of the aggregate stay as they are.
export { listDestinationWarehouses, receive, type ReceiveIncomingInput } from "./incoming.receive.service.js";
export { recordCounts, type CountIncomingInput } from "./incoming.count.service.js";
export { recordDecisions, samplingPlans, type DecideIncomingInput } from "./incoming.decision.service.js";
export type { IncomingResult } from "./internal/incoming-lock.shared.js";

export type CancelIncomingInput = { expected_version: number; idempotency_key: string; reason: string };
export type CorrectIncomingInput = CorrectionInput & {
    correction_kind: "RECEIVE" | "COUNT" | "DECISION";
    /** One replacement count for the lot of the source count; only for a COUNT correction (BR12). */
    count_items?: CountIncomingInput["count_items"] | undefined;
};

// ─── Read ────────────────────────────────────────────────────────────────────
export const list = async (query: QueryQCIncomingDTO, actor: QCActor): Promise<PaginatedResponse<ResponseQCIncomingListRowDTO, QueryQCIncomingDTO>> => {
    const { skip, take } = GetPagination(query.page, query.take);
    const categories = readableQcCategories(actor);
    if (categories.length === 0) return { items: [], total: 0, page: query.page, take, query };
    // An incoming of the old RM key is not an incoming of this module any more: the list hides it (BR3, staging S4-2b).
    const and: Prisma.QCIncomingWhereInput[] = [itemIncomingOnly, { po: { supplier: supplierCategoryWhere(categories) } }];
    if (query.status) and.push({ status: query.status });
    if (query.po_slug) and.push({ po: { slug: query.po_slug } });
    if (query.qc_warehouse_slug) and.push({ qc_warehouse: { slug: query.qc_warehouse_slug } });
    if (query.destination_warehouse_slug) and.push({ destination_warehouse: { slug: query.destination_warehouse_slug } });
    if (query.date_from || query.date_to) {
        and.push({ delivery_note_date: {
            ...(query.date_from && { gte: new Date(`${query.date_from}T00:00:00.000Z`) }),
            ...(query.date_to && { lte: new Date(`${query.date_to}T00:00:00.000Z`) }),
        } });
    }
    if (query.search) {
        // Prefix search on the indexed numbers: the incoming number, the delivery note (SJ) number, and the PO number.
        and.push({ OR: [
            { incoming_number: { startsWith: query.search.toUpperCase() } },
            { delivery_note_number: { startsWith: query.search } },
            { po: { po_number: { startsWith: query.search.toUpperCase() } } },
        ] });
    }
    const where: Prisma.QCIncomingWhereInput = { AND: and };
    // Only the delivery note date can be empty, and an empty date is last in both directions (arrival-document AC5).
    const order: Prisma.QCIncomingOrderByWithRelationInput = query.sortBy === "delivery_note_date"
        ? { delivery_note_date: { sort: query.sortOrder, nulls: "last" } }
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
 * The detail of one Incoming. 404 `QC_DOCUMENT_NOT_FOUND` for an unknown slug or an old RM incoming; 403 without the PO category
 * read key. The rows, the category check, and the projection (coverage, plans, batch history, texts of the HOLDs) read one snapshot, so a batch and its
 * history always agree (BR45, BE1-11), and so do the inspection form and the lot that it describes (form-templates BR13).
 */
export const detail = async (slug: string, actor: QCActor): Promise<ResponseQCIncomingDTO> =>
    prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        const [row] = await loadIncomingRows(tx, { slug });
        if (!row) throw qcNotFound("Incoming QC tidak ditemukan");
        assertQcCategory(actor, row.po.supplier, "read");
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
    assertQcCategory(actor, incoming.po.supplier, "receive");
    if (incoming.internal_batch_number !== null) return { number: incoming.internal_batch_number, stored: true };
    const businessDate = incoming.received_on ? dateOnly(incoming.received_on) : query.received_on;
    if (businessDate === undefined) {
        throw new ValidationError(SUGGESTION_DATE_MESSAGE, [{ path: ["received_on"], message: SUGGESTION_DATE_MESSAGE }]);
    }
    return { number: await suggestInternalBatch(prisma, internalBatchHead(incoming.po.supplier.source, businessDate)), stored: false };
};

// ─── Edit refusal and cancel ─────────────────────────────────────────────────
/** The PO category grant of the arrival edit and of the cancel, checked before any state read. */
async function assertReceiveCategory(poId: string, actor: QCActor): Promise<void> {
    const po = await prisma.purchaseOrder.findUnique({ where: { id: poId }, select: { supplier: { select: { is_fragrance: true, source: true } } } });
    if (!po) throw qcNotFound("PO tidak ditemukan");
    assertQcCategory(actor, po.supplier, "receive");
}

/**
 * N11 (S4-2b T20): the LEGACY `create` and `update` services are gone. An arrival starts from a Tracking shipment, and the
 * Tracking save is its only editor (BR12). The PATCH route keeps its order for an incoming of a client: 404 for an unknown
 * document, 403 without the PO category grant, then 409 INCOMING_FROM_SHIPMENT. It writes nothing.
 */
export const refuseEdit = async (slug: string, actor: QCActor): Promise<never> => {
    const identity = await findIncomingIdentity(prisma, slug);
    await assertReceiveCategory(identity.po_id, actor);
    throw incomingFromShipment();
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
        assertQcCategory(actor, po, "receive");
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
    const categoryAction: QcCategoryAction = data.correction_kind === "COUNT" ? "receive" : data.correction_kind === "RECEIVE" ? "reverse" : "read";
    const access: ReplayAccess = { actor, action: categoryAction };
    const replay = await storedReplay(prisma, idempotency, access);
    if (replay) return replay;
    const occurredOn = serverBusinessDate();
    const identity = await findIncomingIdentity(prisma, slug);

    return settleMutation(prisma, idempotency, access, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        // Every kind takes the PO row lock first (plan N2, D14): a DECISION correction can void a follow-up and reverse its coverage.
        const po = await lockPurchaseOrder(tx, identity.po_id);
        assertQcCategory(actor, po, categoryAction);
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
