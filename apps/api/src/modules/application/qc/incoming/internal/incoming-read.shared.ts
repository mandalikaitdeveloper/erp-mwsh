import type { Prisma } from "@prisma/client";
import { buildInspectionForm } from "@erp/shared/qc/incoming/inspection-form-calculation";
import { loadSupplierCoverageForItems, toItemQuantities, type SupplierCoverageRow } from "../../../purchase/internal/purchase.coverage.shared.js";
import { dateOnly, purchaseCategoryOf, qcNotFound, sumDecimal, toQcAttachment, toQty, type QCClient } from "../../internal/qc.shared.js";
import { lastHandoverDestination, lastHandoverSelect } from "../../internal/handover.shared.js";
import { effectiveLotUnit } from "../../internal/lot-unit.shared.js";
import { countLotInclude, mapCountPart } from "./incoming-count-view.shared.js";
import {
    decisionLotInclude,
    mapDecisionPart,
    samplingPlanSourceFor,
    type KnownActiveStandard,
    type SamplingPlanSource,
} from "./incoming-decision-view.shared.js";
import {
    HOLD_ACTION_SOURCE,
    holdsOf,
    loadCurrentHoldActions,
    loadHoldActionHistory,
    type CurrentHoldActions,
    type HoldActionHistory,
} from "./incoming-hold-action.shared.js";
import { shipmentOverdueDays } from "./incoming-shipment-list.shared.js";
import { QCTimelineSjChangeSchema, type ResponseQCIncomingDTO, type ResponseQCIncomingListRowDTO } from "../incoming.schema.js";

// The reads of an Incoming: the list row, the detail, and the answer of each write. The count part and the decision
// part of a lot come from their own view files.

/** The source type of the audit event of a batch change (final-decision flow.md → "Change the supplier batch"). */
export const SUPPLIER_BATCH_SOURCE = "QC_SUPPLIER_BATCH";
/** The source type of the event of an SJ number replacement (flow.md → Replacement, step 4). The timeline shows it (BR71). */
export const SJ_NUMBER_SOURCE = "QC_SJ_NUMBER";
/** The detail shows the newest changes of the batch of each lot; older rows stay in qc_lot_batch_changes (api.md, BR45). */
const BATCH_HISTORY_LIMIT = 20;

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
// The items keep the detail order and their slugs for the item names of the row (qc/incoming-item BR1).
export const incomingListSelect = {
    slug: true, incoming_number: true, version: true, status: true, sj_number: true, sj_date: true, sj_number_internal: true, received_on: true,
    internal_batch_number: true,
    coverage_rule: true, destination_kind: true, notes: true, cancel_reason: true, cancelled_by: true, cancelled_at: true,
    created_by: true, created_at: true, updated_at: true,
    ...incomingHeaderInclude,
    items: {
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        select: {
            slug: true, po_item_id: true, sj_qty: true,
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
            po_item: {
                select: {
                    slug: true, rm_code_snapshot: true, rm_name_snapshot: true, rm_uom_snapshot: true,
                    rm: { select: { slug: true, barcode: true, name: true, unit: { select: { name: true } }, paired_fg: { select: { slug: true, code: true, name: true, deleted_at: true } } } },
                },
            },
            lots: {
                orderBy: { lot_code: "asc" },
                include: {
                    receipt_item: { select: { slug: true } },
                    receive_corrections: { select: { id: true } },
                    packing_lines: { orderBy: { position: "asc" }, select: { box_content_qty: true, box_count: true } },
                    // The batch history is not a nested read: Prisma pages a nested `take` in memory (S22). See loadBatchHistory.
                    ...countLotInclude,
                    ...decisionLotInclude,
                    ...lastHandoverSelect,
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
    // The batch changes and the text changes have their own history on the lot, so the timeline and the stored answers do not grow
    // with them (S22; form-templates plan N9).
    // A plain `notIn` would also drop the events without a source type.
    audit_events: {
        where: { OR: [{ source_type: null }, { source_type: { notIn: [SUPPLIER_BATCH_SOURCE, HOLD_ACTION_SOURCE] } }] },
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        // The payloads hold the stored answers, so the read leaves them out; withSjChanges reads the one of a replacement.
        select: { slug: true, event_type: true, source_type: true, actor_email: true, created_at: true, lot: { select: { slug: true } } },
    },
    attachments: { orderBy: [{ created_at: "asc" }, { id: "asc" }] },
} satisfies Prisma.QCIncomingInclude;

type IncomingListRow = Prisma.QCIncomingGetPayload<{ select: typeof incomingListSelect }>;
type IncomingRow = Prisma.QCIncomingGetPayload<{ include: typeof incomingInclude }>;
type LotRow = IncomingRow["items"][number]["lots"][number];

const isActiveLot = (lot: Pick<LotRow, "receive_corrections">) => lot.receive_corrections.length === 0;

type BatchChangeRow = {
    lot_id: string; slug: string; old_value: string | null; new_value: string; old_internal: boolean; new_internal: boolean; changed_by: string; changed_at: Date;
};
/** The shown batch changes of each lot id, oldest first. */
type BatchHistory = Map<string, BatchChangeRow[]>;

/**
 * final-decision BR45: the newest changes of the batch of each lot, bounded per lot in SQL (S22, D10), in one statement for
 * all lots (D09, plan N10). The index (lot_id, changed_at) serves each lateral read. Ties of time follow the id.
 */
async function loadBatchHistory(client: QCClient, lotIds: readonly string[]): Promise<BatchHistory> {
    const history: BatchHistory = new Map();
    if (lotIds.length === 0) return history;
    const rows = await client.$queryRaw<BatchChangeRow[]>`
        SELECT change.lot_id, change.slug, change.old_value, change.new_value, change.old_internal, change.new_internal, change.changed_by, change.changed_at
        FROM unnest(${lotIds}::uuid[]) AS lot(id)
        CROSS JOIN LATERAL (
            SELECT bc.id, bc.lot_id, bc.slug, bc.old_value, bc.new_value, bc.old_internal, bc.new_internal, bc.changed_by, bc.changed_at
            FROM qc_lot_batch_changes AS bc
            WHERE bc.lot_id = lot.id
            ORDER BY bc.changed_at DESC, bc.id DESC
            LIMIT ${BATCH_HISTORY_LIMIT}
        ) AS change
        ORDER BY change.lot_id, change.changed_at ASC, change.id ASC
    `;
    for (const row of rows) {
        const lotRows = history.get(row.lot_id);
        if (lotRows) lotRows.push(row);
        else history.set(row.lot_id, [row]);
    }
    return history;
}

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
        // BR67: the stored mark of an internal SJ number (I22); equal texts without it prove nothing.
        sj_number_internal: row.sj_number_internal,
        received_on: row.received_on ? dateOnly(row.received_on) : null,
        // BR57: the internal batch number of the Incoming; null before one is set. A header field, so the list row equals the
        // detail (ADR 0026 §3).
        internal_batch_number: row.internal_batch_number,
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

/**
 * What the projection of one Incoming reads next to its rows. `holdTexts` comes with the detail read only, and with it each lot gets the
 * texts of its HOLDs, their history, and its inspection form.
 */
type IncomingSources = {
    coverageByItem: Map<string, SupplierCoverageRow>;
    plans: SamplingPlanSource;
    history: BatchHistory;
    holdTexts?: { current: CurrentHoldActions; history: HoldActionHistory };
};

function mapIncoming(row: IncomingRow, { coverageByItem, plans, history, holdTexts }: IncomingSources): ResponseQCIncomingDTO {
    const allLots = row.items.flatMap((item) => item.lots);
    const sourceSlug = (correction: IncomingRow["corrections"][number]) =>
        correction.kind === "RECEIVE"
            ? allLots.find((lot) => lot.id === correction.lot?.id)?.slug ?? ""
            : correction.kind === "COUNT" ? correction.count?.slug ?? "" : correction.decision?.slug ?? "";
    const correctionLotId = (correction: IncomingRow["corrections"][number]) =>
        correction.lot?.id ?? correction.count?.lot_id ?? correction.decision?.lot_id ?? null;
    const mapLotState = (lot: LotRow, unit: string | null) => ({
        slug: lot.slug,
        lot_code: lot.lot_code,
        version: lot.version,
        supplier_batch: lot.supplier_batch,
        // BR60: the batch is the internal batch number of the Incoming ("Tanpa batch supplier"). An old lot gives false.
        supplier_batch_internal: lot.supplier_batch_internal,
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
        packing_lines: lot.packing_lines.map((line) => ({ box_content_qty: toQty(line.box_content_qty), box_count: line.box_count })),
        batch_changes: (history.get(lot.id) ?? []).map((change) => ({
            slug: change.slug,
            from: change.old_value,
            to: change.new_value,
            // BR60, BR62: the mark of each value, for "(Tanpa batch supplier)" in the history.
            from_internal: change.old_internal,
            to_internal: change.new_internal,
            changed_by: change.changed_by,
            changed_at: change.changed_at,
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
        ...mapCountPart({ lot, coverage: coverageByItem.get(lot.po_item_id), holdActions: holdTexts?.current }),
        ...mapDecisionPart(lot, unit, plans, holdTexts?.current),
    });
    const mapLot = (lot: LotRow, unit: string | null) => {
        const state = mapLotState(lot, unit);
        // form-templates api.md → Response fields: the answer of a write has no text and no form, because its writer can lack
        // qc:incoming:read, and so its stored result does not grow with them (S05, S22).
        // The form reads the mapped lot: its counts and decisions are from the oldest to the newest.
        return holdTexts ? { ...state, hold_action_changes: holdTexts.history.get(lot.id) ?? [], inspection_form: buildInspectionForm(state) } : state;
    };

    return {
        ...mapIncomingSummary(row, coverageByItem),
        items: row.items.map((item) => {
            const itemLots = item.lots.filter(isActiveLot);
            const accepted = sumDecimal(itemLots, (lot) => lot.accepted_qty);
            // The shown unit is the unit of the plan of each lot of the item (flow.md → one resolver for both paths).
            const unit = effectiveLotUnit(item);
            // BR14: the destination of a DIRECT item (a snapshot); null for an old row.
            const destination = item.destination_warehouse && item.destination_kind
                ? { slug: item.destination_warehouse.slug, name: item.destination_warehouse.name, kind: item.destination_kind }
                : null;
            const pairedFg = item.po_item.rm.paired_fg;
            return {
                slug: item.slug,
                po_item_slug: item.po_item.slug,
                rm: {
                    slug: item.po_item.rm.slug,
                    code: item.po_item.rm_code_snapshot ?? item.po_item.rm.barcode,
                    name: item.po_item.rm_name_snapshot || item.po_item.rm.name,
                    uom: unit,
                },
                sj_qty: toQty(item.sj_qty),
                allocated_qty: toQty(item.allocated_qty),
                received_qty: toQty(item.received_qty),
                accepted_qty: toQty(accepted),
                difference_qty: toQty(accepted.minus(item.sj_qty)),
                // The four PO item quantities from the one coverage source, equal to the PO and Tracking reads (BR15).
                po_coverage: toItemQuantities(coverageByItem.get(item.po_item_id)),
                destination_warehouse: destination,
                // BR13: the active paired FG of the item RM; null without a pair.
                paired_fg: pairedFg && pairedFg.deleted_at === null ? { slug: pairedFg.slug, name: pairedFg.name } : null,
                // README handover-to-fg: an FG incoming shows the paired FG each lot becomes.
                lots: item.lots.map((lot) => ({ lot, last: lastHandoverDestination(lot) })).map(({ lot, last }) => ({
                    ...mapLot(lot, unit),
                    // A DIRECT item carries its own destination kind (BR15); a legacy lot uses the incoming kind.
                    fg: (last?.kind ?? (row.coverage_rule === "DIRECT" ? item.destination_kind : row.destination_kind)) === "FG" && item.po_item.rm.paired_fg
                        ? { code: item.po_item.rm.paired_fg.code, name: item.po_item.rm.paired_fg.name }
                        : null,
                    // The destination of a DIRECT lot is the one of its item (BR14), until a Penyerahan went to another warehouse.
                    destination_warehouse: last ? { slug: last.slug, name: last.name, kind: last.kind } : lot.destination_warehouse_id ? destination : null,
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

export async function loadIncomingRows(client: QCClient, where: Prisma.QCIncomingWhereInput): Promise<IncomingRow[]> {
    return client.qCIncoming.findMany({ where, include: incomingInclude });
}

/** The distinct PO item ids of the loaded rows: the input of the coverage and of the item names. */
const poItemIdsOf = (rows: readonly IncomingListRow[]): string[] => [...new Set(rows.flatMap((row) => row.items.map((item) => item.po_item_id)))];

async function coverageFor(client: QCClient, rows: readonly IncomingListRow[]): Promise<Map<string, SupplierCoverageRow>> {
    const coverage = await loadSupplierCoverageForItems(client, poItemIdsOf(rows));
    return new Map(coverage.map((line) => [line.po_item_id, line]));
}

/**
 * qc/incoming-item BR1, N5: the display name of each PO item, the same as the detail shows: the PO snapshot, else the RM
 * name, else empty. A deleted RM still names its item. One statement with one array bind for the page (D09, L132).
 */
async function loadPoItemNames(client: QCClient, poItemIds: readonly string[]): Promise<Map<string, string>> {
    if (poItemIds.length === 0) return new Map();
    const rows = await client.$queryRaw<Array<{ po_item_id: string; name: string }>>`
        SELECT poi.id AS po_item_id, COALESCE(NULLIF(poi.rm_name_snapshot, ''), rm.name, '') AS name
        FROM purchase_order_items AS poi
        JOIN raw_materials AS rm ON rm.id = poi.rm_id
        WHERE poi.id = ANY(${[...poItemIds]}::text[])
    `;
    return new Map(rows.map((row) => [row.po_item_id, row.name]));
}

/** List row: the summary plus the item slug and name pairs in detail order (qc/incoming-item BR1, BR5). No item record. */
export function mapIncomingListRow(
    row: IncomingListRow, coverageByItem: Map<string, SupplierCoverageRow>, names: ReadonlyMap<string, string>,
): ResponseQCIncomingListRowDTO {
    return {
        ...mapIncomingSummary(row, coverageByItem),
        item_previews: row.items.map((item) => {
            const name = names.get(item.po_item_id);
            // Each Incoming item references its PO item and RM (restricted keys), so a missing name is a defect, not a gap.
            if (name === undefined) throw new Error(`No display name for PO item ${item.po_item_id} of Incoming ${row.slug}`);
            return { slug: item.slug, name };
        }),
    };
}

/** The list rows of one page: one coverage and one name statement, whatever the row and item count (data.md → Page cost). */
export async function projectIncomingList(client: QCClient, rows: readonly IncomingListRow[]): Promise<ResponseQCIncomingListRowDTO[]> {
    // In sequence, like sourcesOf: a transaction client runs one statement at a time.
    const coverage = await coverageFor(client, rows);
    const names = await loadPoItemNames(client, poItemIdsOf(rows));
    return rows.map((row) => mapIncomingListRow(row, coverage, names));
}

const lotsOf = (row: IncomingRow): LotRow[] => row.items.flatMap((item) => item.lots);

/** The sources of every answer: the coverage, the sampling plans, and the batch history. */
async function sourcesOf(client: QCClient, row: IncomingRow, known?: KnownActiveStandard): Promise<IncomingSources> {
    const lots = lotsOf(row);
    // In sequence: a transaction client runs one statement at a time.
    const coverageByItem = await coverageFor(client, [row]);
    const plans = await samplingPlanSourceFor(client, lots, known);
    return { coverageByItem, plans, history: await loadBatchHistory(client, lots.map((lot) => lot.id)) };
}

/**
 * final-decision BR71: Riwayat shows the old and the new SJ number and date of a replacement (`timeline[].sj_change`). An Incoming
 * has at most one (I23), so the payload read runs only when the timeline has that event, and it reads one small payload (S22).
 */
async function withSjChanges(client: QCClient, row: IncomingRow, view: ResponseQCIncomingDTO): Promise<ResponseQCIncomingDTO> {
    const slugs = row.audit_events.filter((event) => event.source_type === SJ_NUMBER_SOURCE).map((event) => event.slug);
    if (slugs.length === 0) return view;
    const events = await client.qCAuditEvent.findMany({ where: { slug: { in: slugs } }, select: { slug: true, payload: true } });
    const changes = new Map(events.map((event) => [event.slug, QCTimelineSjChangeSchema.parse(event.payload)]));
    return {
        ...view,
        timeline: view.timeline?.map((event) => {
            const sjChange = changes.get(event.slug);
            return sjChange === undefined ? event : { ...event, sj_change: sjChange };
        }),
    };
}

/** The detail answer of one loaded Incoming. Only it has the texts, their history, and the inspection form (form-templates api.md → Response fields). */
export async function projectIncoming(client: QCClient, row: IncomingRow): Promise<ResponseQCIncomingDTO> {
    const sources = await sourcesOf(client, row);
    const holds = holdsOf(lotsOf(row));
    const current = await loadCurrentHoldActions(client, holds);
    const view = mapIncoming(row, { ...sources, holdTexts: { current, history: await loadHoldActionHistory(client, holds) } });
    return withSjChanges(client, row, view);
}

/**
 * The answer of a write, which is also its stored first result: the detail without the fields that only the detail read returns.
 * The timeline of a write answer keeps `sj_change`, so the answer of a replacement shows it (BR71).
 */
export async function loadIncoming(client: QCClient, id: string, known?: KnownActiveStandard): Promise<ResponseQCIncomingDTO> {
    const [row] = await loadIncomingRows(client, { id });
    if (!row) throw qcNotFound("Incoming QC tidak ditemukan");
    return withSjChanges(client, row, mapIncoming(row, await sourcesOf(client, row, known)));
}
