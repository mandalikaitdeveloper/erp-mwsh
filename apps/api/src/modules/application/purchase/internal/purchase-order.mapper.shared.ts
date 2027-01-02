import { Prisma, type PurchaseChargeBilledBy, type PurchaseChargeTreatment } from "@prisma/client";
import { PurchaseOrderChangeType, PurchaseOrderSource, PurchaseOrderStatus } from "@erp/shared/enums";
import { PurchaseOrderAmendAuditSchema, ResponsePurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";
import { z } from "zod";
import { zDate } from "@erp/shared/lib/boundary";
import type { PurchaseOrderArrivalSegmentsDTO, ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { ResponsePurchaseApprovalCorrectionDTO } from "@erp/shared/purchase/approval/approval.schema";
import { PurchaseApprovalCorrectionFieldEnumSchema, PurchaseOrderRevisionTypeEnumSchema, PurchaseOrderTermDocumentTypeEnumSchema } from "@erp/shared/enums";
import { ValidationError } from "../../../../lib/errors.js";
import { logger } from "../../../../lib/logger.js";
import { toTermDocumentDTO, type TermDocumentRow } from "../po/term-document/term-document.utils.js";
import { type SupplierCoverageSummary } from "../../../../lib/purchase-coverage/coverage.js";
import { type PurchaseOrderCurrency, type PurchaseOrderSupplierCategory, derivePurchaseOrderCategory, MS_PER_DAY, chargeBreakdownFromRows, chargeDiscountFromRows, isRateLocked, type LockedPurchaseOrderRow, type NumberChangeBlock, toNumber, toMoneyNumber, toUnitPriceNumber, toDate } from "./purchase-order.shared.js";
import type { PurchaseOrderDateRule } from "@erp/shared/purchase/po/po-date-rule";
import type { PurchaseOrderNumberSeriesDTO } from "@erp/shared/purchase/po/po-number-series";
type PurchaseOrderChangeType = (typeof PurchaseOrderChangeType)[number];
type PurchaseOrderSource = (typeof PurchaseOrderSource)[number];
type PurchaseOrderStatus = (typeof PurchaseOrderStatus)[number];

export type WorkOrderAllocationPayload = {
    work_order_id: number;
    month: number;
    year: number;
    approved_qty: Prisma.Decimal;
    allocated_qty: Prisma.Decimal;
    cancelled_qty: Prisma.Decimal;
    active_qty: Prisma.Decimal;
};

export type PurchaseOrderItemPayload = {
    slug: string;
    // S4-1 (BR18, T34): the item fields of an item line; the detail shows no old row (BR3), so no RM field.
    item: { id: string; sku: string; name: string; type: "FG" | "RM" };
    unit: { id: number; name: string };
    item_unit_ratio: { n: string; d: string };
    item_unit: { id: number; name: string };
    item_unit_qty: Prisma.Decimal;
    // BR24: true after the first shipment or receipt of the item line.
    unit_locked: boolean;
    ordered_qty: Prisma.Decimal;
    cancelled_qty: Prisma.Decimal;
    manual_qty: Prisma.Decimal;
    unit_price: Prisma.Decimal;
    unit_price_idr: Prisma.Decimal;
    expected_delivery_date: Date | null;
    lead_time: number | null;
    // po-eta-lead-time (BR1, BR2): set by the PO detail read of `GET /:slug` only (api.md).
    lead_time_days?: number | null;
    arrival_segments?: PurchaseOrderArrivalSegmentsDTO;
    notes: string | null;
    override_reason: string | null;
    manual_reason: string | null;
    // Σ over the line's WOs of (WO quantity − reserved by other active POs); null without an allocation.
    wo_open_qty: Prisma.Decimal | null;
    net_received_qty: Prisma.Decimal;
    missing_qty: Prisma.Decimal;
    line_total: Prisma.Decimal;
    line_total_idr: Prisma.Decimal;
    open_qty: Prisma.Decimal;
    allocations: WorkOrderAllocationPayload[];
    qc?: SupplierCoverageSummary;
};

export type ReceiptItemPayload = {
    slug: string;
    po_item_slug: string;
    // S4-2b (BR29, AC35): the item identity of the PO line, with the line unit and the item-unit quantity. No RM field.
    item: { id: string; sku: string; name: string; type: "FG" | "RM" };
    unit: { id: number; name: string };
    item_unit_ratio: { n: string; d: string };
    item_unit: { id: number; name: string };
    item_unit_qty: Prisma.Decimal;
    type: "RECEIPT" | "REVERSAL";
    qty: Prisma.Decimal;
    missing_qty: Prisma.Decimal;
    over_receipt_reason: string | null;
    reversal_reason: string | null;
    reversal_of_item_slug: string | null;
    reversed_by_item_slug: string | null;
    is_reversible: boolean;
    created_by: string;
    created_at: Date;
    qc_lot?: { slug: string; lot_code: string } | null;
    count_adjustment_qty?: number;
};

export type ReceiptSummaryPayload = {
    slug: string;
    receipt_number: string;
    type: "RECEIPT" | "REVERSAL";
    warehouse: { slug: string; name: string };
    receipt_date: Date;
    original_receipt_slug: string | null;
    created_by: string;
    created_at: Date;
    qc_incoming?: { slug: string; incoming_number: string } | null;
    items: ReceiptItemPayload[];
};

export type PurchaseOrderDetailPayload = {
    po: Omit<LockedPurchaseOrderRow, "supplier_source" | "supplier_is_fragrance"> & {
        destination_warehouse: { slug: string; name: string } | null;
        created_by: string;
        updated_by: string;
        created_at: Date;
        updated_at: Date;
        no_additional_charges: boolean;
        vat_exempt: boolean;
    };
    supplier: { slug: string; code: string; name: string; currency?: ResponsePurchaseOrderDTO["currency"] } & PurchaseOrderSupplierCategory;
    // The gate result for DRAFT and PENDING_APPROVAL (flow.md → Completeness gate); null past it.
    completeness_missing: string[] | null;
    amend_choice_changes: NonNullable<ResponsePurchaseOrderDTO["amend_choice_changes"]>;
    // draft-po-management BR3, BR4, BR10 (api.md → Response fields): the Priority of all lines, the blockers, and the details per line slug.
    priority_summary: ResponsePurchaseOrderDTO["priority_summary"];
    blockers: NonNullable<ResponsePurchaseOrderDTO["blockers"]>;
    line_details: NonNullable<ResponsePurchaseOrderDTO["line_details"]>;
    // recommendation-approval BR18, BR22: the Priority snapshot and the source units per line slug; only a line with a Recommendation allocation.
    recommendation_lines?: NonNullable<ResponsePurchaseOrderDTO["recommendation_lines"]>;
    // draft-flexibility BR21 (api.md → Response fields): the SUPPLIER_CHANGED rows, oldest first; [] when none.
    supplier_changes?: NonNullable<ResponsePurchaseOrderDTO["supplier_changes"]>;
    items: PurchaseOrderItemPayload[];
    receipts: ReceiptSummaryPayload[];
    qc?: SupplierCoverageSummary;
    // The four item quantities by PO item slug, from the one coverage source (receipt flow BR15).
    item_quantities?: NonNullable<ResponsePurchaseOrderDTO["item_quantities"]>;
    // D9 (BR5, BR13): the cancel room of each line and the active_line_qty of each allocation, by PO item slug (api.md → PO detail).
    cancel_capacity?: NonNullable<ResponsePurchaseOrderDTO["cancel_capacity"]>;
    // REJECT follow-ups of the PO with the viewer flag (receipt flow BR6, BR16).
    reject_followups?: NonNullable<ResponsePurchaseOrderDTO["reject_followups"]>;
    // BR6: why the date and number cannot change now (shared with the PATCH); null = allowed.
    number_change_block: NumberChangeBlock | null;
    // BR2, BR3: the allowed PO date range, from the WO months of the lines.
    po_date_rule: PurchaseOrderDateRule;
    // BR11: the replaced numbers of this PO, oldest first.
    retired_po_numbers: string[];
    // po-number-format BR2, BR7, BR8: the number series of the PO; null for FRAGRANCE without a prefix.
    number_series: PurchaseOrderNumberSeriesDTO | null;
    timeline: ResponsePurchaseOrderDTO["timeline"];
    timeline_legacy_skipped?: boolean;
    // transaction-control BR4, BR19, BR21, BR26 (api.md → Response fields): the revision number, the active signed document,
    // the waiting revision with its viewer flags, and the split family. A key with no data is `null` (BR8, AC12).
    revision_no: number;
    signed_document: ResponsePurchaseOrderDTO["signed_document"];
    pending_revision: ResponsePurchaseOrderDTO["pending_revision"];
    split: ResponsePurchaseOrderDTO["split"];
    charges: Array<{
        slug: string; label: string; charge_type: "PERCENT" | "FIXED";
        percent_value: Prisma.Decimal | null; amount: Prisma.Decimal; amount_idr: Prisma.Decimal;
        treatment: PurchaseChargeTreatment; billed_by: PurchaseChargeBilledBy;
        category: { slug: string; name: string };
    }>;
    payment_terms: Array<{
        slug: string; percent_of_total: Prisma.Decimal; due_date: Date; amount: Prisma.Decimal;
        amount_idr: Prisma.Decimal; status: "UNPAID" | "PAID"; paid_at: Date | null;
        planned_amount: Prisma.Decimal; planned_amount_idr: Prisma.Decimal;
        paid_amount: Prisma.Decimal; paid_amount_idr: Prisma.Decimal;
        /** po-payment-term BR6: the payment that created the term; null for a planned term. */
        created_by_payment: { slug: string } | null;
        documents?: TermDocumentRow[];
    }>;
    /** Ledger rows in the order of the wire (paid_on DESC, created_at DESC), read with the PO in one query (D09). */
    payments: Array<{
        slug: string; amount: Prisma.Decimal; amount_idr: Prisma.Decimal; paid_on: Date; note: string | null;
        status: "ACTIVE" | "CANCELLED"; source: "MANUAL" | "LEGACY"; created_by: string; created_at: Date;
        cancel_note: string | null; cancelled_by: string | null; cancelled_at: Date | null;
        legacy_term: { sort_order: number } | null;
        remainder_choice: "KEEP" | "MOVE" | null;
    }>;
    approvals: Prisma.PurchaseApprovalGetPayload<{ include: { corrections: true } }>[];
};

export type TimelinePayload = Array<{
    type: PurchaseOrderChangeType;
    reason: string | null;
    before: Prisma.JsonValue;
    after: Prisma.JsonValue;
    created_by: string;
    created_at: Date;
}>;
type PurchaseOrderTimelineEntry = NonNullable<ResponsePurchaseOrderDTO["timeline"]>[number];


type CorrectionWithAnchor = PurchaseOrderDetailPayload["approvals"][number]["corrections"][number];
// Prisma's JsonValue and Zod's JSON type differ structurally; validate instead of casting.
const CorrectionJsonSchema = z.json().nullable();

// The line of an item correction is `target_id`, the PO line slug (BR21). It carries no RM anchor (BR18, N8).
const correctionLineSlug = (correction: CorrectionWithAnchor): string | null =>
    correction.scope === "PO_ITEM" ? correction.target_id : null;

// Legacy rows (free text, orphan target_id, field outside the enum) stay readable but carry no anchor.
const mapApprovalCorrection = (
    correction: CorrectionWithAnchor,
    lines: ReadonlyMap<string, PurchaseOrderItemPayload>,
): ResponsePurchaseApprovalCorrectionDTO => {
    const parsedField = PurchaseApprovalCorrectionFieldEnumSchema.safeParse(correction.field);
    const field = parsedField.success ? parsedField.data : null;
    const lineSlug = correctionLineSlug(correction);
    const isLegacy = field === null || (lineSlug === null && correction.anchor_sort_order === null);
    const line = lineSlug === null ? undefined : lines.get(lineSlug);
    const anchorLabel = isLegacy ? null
        : lineSlug !== null ? (line ? `${line.item.sku} · ${line.item.name}` : null)
        : correction.scope === "PAYMENT_TERM" ? `Termin #${(correction.anchor_sort_order ?? 0) + 1}`
        : `Biaya #${(correction.anchor_sort_order ?? 0) + 1}`;
    return {
        id: correction.id,
        scope: correction.scope,
        field: isLegacy ? null : field,
        // BR21, BR18 (AC19): an item correction names its line and shows the item fields of that line.
        ...(isLegacy || lineSlug === null ? {} : { anchor_po_item_slug: lineSlug }),
        // A correction whose line a later draft save removed has no line and no item fields.
        ...(line === undefined ? {} : {
            item: line.item,
            unit: line.unit,
            item_unit_ratio: line.item_unit_ratio,
            item_unit: line.item_unit,
            item_unit_qty: toNumber(line.item_unit_qty),
        }),
        anchor_sort_order: correction.anchor_sort_order,
        anchor_label: anchorLabel,
        previous_value: CorrectionJsonSchema.parse(correction.previous_value),
        suggested_value: CorrectionJsonSchema.parse(correction.suggested_value),
        reason: correction.reason,
        status: correction.status,
        outcome: correction.outcome,
        outcome_value: CorrectionJsonSchema.parse(correction.outcome_value),
        is_legacy: isLegacy,
        addressed_at: toDate(correction.addressed_at),
        created_at: correction.created_at,
    };
};

export function mapPurchaseOrderDetail(
    payload: PurchaseOrderDetailPayload,
): ResponsePurchaseOrderDTO {
    const zero = new Prisma.Decimal(0);
    const orderedQty = payload.items.reduce(
        (sum, item) => sum.plus(item.ordered_qty),
        zero,
    );
    const cancelledQty = payload.items.reduce(
        (sum, item) => sum.plus(item.cancelled_qty),
        zero,
    );
    const netReceivedQty = payload.items.reduce(
        (sum, item) => sum.plus(item.net_received_qty),
        zero,
    );
    const missingQty = payload.items.reduce(
        (sum, item) => sum.plus(item.missing_qty),
        zero,
    );
    const openQty = payload.items.reduce(
        (sum, item) => sum.plus(item.open_qty),
        zero,
    );
    const chargeDiscount = chargeDiscountFromRows(payload.charges);
    const linesBySlug = new Map(payload.items.map((item) => [item.slug, item] as const));
    const raw = {
        slug: payload.po.slug,
        po_number: payload.po.po_number,
        supplier: payload.supplier,
        category: derivePurchaseOrderCategory(payload.supplier),
        source: payload.po.source,
        status: payload.po.status,
        destination_warehouse: payload.po.destination_warehouse,
        currency: payload.po.currency,
        exchange_rate: toNumber(payload.po.exchange_rate),
        exchange_rate_date: toDate(payload.po.exchange_rate_date),
        exchange_rate_history_id: payload.po.exchange_rate_history_id,
        rate_locked: isRateLocked(payload.po.status),
        version: payload.po.version,
        po_date: payload.po.po_date,
        expected_delivery_date: toDate(payload.po.expected_delivery_date),
        notes: payload.po.notes,
        total_amount: toMoneyNumber(payload.po.total_amount),
        total_amount_idr: toMoneyNumber(payload.po.total_amount_idr),
        subtotal_amount: toMoneyNumber(payload.po.subtotal_amount),
        subtotal_amount_idr: toMoneyNumber(payload.po.subtotal_amount_idr),
        supplier_payable_amount: toMoneyNumber(payload.po.supplier_payable_amount),
        supplier_payable_amount_idr: toMoneyNumber(payload.po.supplier_payable_amount_idr),
        payment_status: payload.po.payment_status,
        ordered_by: payload.po.ordered_by,
        ordered_at: payload.po.ordered_at,
        cancelled_by: payload.po.cancelled_by,
        cancelled_at: payload.po.cancelled_at,
        created_by: payload.po.created_by,
        updated_by: payload.po.updated_by,
        created_at: payload.po.created_at,
        updated_at: payload.po.updated_at,
        items: payload.items.map((item) => ({
            slug: item.slug,
            item: item.item,
            unit: item.unit,
            item_unit_ratio: item.item_unit_ratio,
            item_unit: item.item_unit,
            item_unit_qty: toNumber(item.item_unit_qty),
            unit_locked: item.unit_locked,
            ordered_qty: toNumber(item.ordered_qty),
            net_received_qty: toNumber(item.net_received_qty),
            missing_qty: toNumber(item.missing_qty),
            cancelled_qty: toNumber(item.cancelled_qty),
            open_qty: toNumber(item.open_qty),
            manual_qty: toNumber(item.manual_qty),
            unit_price: toNumber(item.unit_price),
            unit_price_idr: toUnitPriceNumber(item.unit_price_idr),
            line_total: toMoneyNumber(item.line_total),
            line_total_idr: toMoneyNumber(item.line_total_idr),
            expected_delivery_date: toDate(item.expected_delivery_date),
            estimated_arrival_date:
                item.lead_time === null
                    ? null
                    : new Date(payload.po.po_date.getTime() + item.lead_time * MS_PER_DAY),
            ...(item.arrival_segments === undefined ? {} : { lead_time_days: item.lead_time_days, arrival_segments: item.arrival_segments }),
            notes: item.notes,
            override_reason: item.override_reason,
            allocations: item.allocations.map((allocation) => ({
                work_order_id: allocation.work_order_id,
                month: allocation.month,
                year: allocation.year,
                approved_qty: toNumber(allocation.approved_qty),
                allocated_qty: toNumber(allocation.allocated_qty),
                cancelled_qty: toNumber(allocation.cancelled_qty),
                active_qty: toNumber(allocation.active_qty),
            })),
            qc: item.qc,
        })),
        receipts: payload.receipts.map((receipt) => ({
            slug: receipt.slug,
            receipt_number: receipt.receipt_number,
            type: receipt.type,
            warehouse: receipt.warehouse,
            receipt_date: receipt.receipt_date,
            original_receipt_slug: receipt.original_receipt_slug,
            created_by: receipt.created_by,
            created_at: receipt.created_at,
            qc_incoming: receipt.qc_incoming,
            items: receipt.items.map((item) => ({
                slug: item.slug,
                po_item_slug: item.po_item_slug,
                item: item.item,
                unit: item.unit,
                item_unit_ratio: item.item_unit_ratio,
                item_unit: item.item_unit,
                item_unit_qty: toNumber(item.item_unit_qty),
                type: item.type,
                qty: toNumber(item.qty),
                missing_qty: toNumber(item.missing_qty),
                over_receipt_reason: item.over_receipt_reason,
                reversal_reason: item.reversal_reason,
                reversal_of_item_slug: item.reversal_of_item_slug,
                reversed_by_item_slug: item.reversed_by_item_slug,
                is_reversible: item.is_reversible,
                created_by: item.created_by,
                created_at: item.created_at,
                qc_lot: item.qc_lot,
                count_adjustment_qty: item.count_adjustment_qty,
            })),
        })),
        timeline: payload.timeline,
        timeline_legacy_skipped: payload.timeline_legacy_skipped,
        charges: payload.charges.map((charge) => ({
            slug: charge.slug, label: charge.label, charge_type: charge.charge_type,
            percent_value: charge.percent_value === null ? null : toMoneyNumber(charge.percent_value),
            amount: toMoneyNumber(charge.amount), amount_idr: toMoneyNumber(charge.amount_idr),
            category: charge.category, treatment: charge.treatment, billed_by: charge.billed_by,
        })),
        charge_breakdown: chargeBreakdownFromRows(payload.charges, payload.po.subtotal_amount, payload.po.subtotal_amount_idr),
        // BR7, H06: the key exists only when the PO has a discount row.
        ...(chargeDiscount === undefined ? {} : { charge_discount: chargeDiscount }),
        payment_terms: payload.payment_terms.map((term) => ({
            slug: term.slug, percent_of_total: toMoneyNumber(term.percent_of_total), due_date: term.due_date,
            amount: toMoneyNumber(term.amount), amount_idr: toMoneyNumber(term.amount_idr), status: term.status,
            paid_at: toDate(term.paid_at),
            planned_amount: toMoneyNumber(term.planned_amount), planned_amount_idr: toMoneyNumber(term.planned_amount_idr),
            paid_amount: toMoneyNumber(term.paid_amount), paid_amount_idr: toMoneyNumber(term.paid_amount_idr),
            created_by_payment_slug: term.created_by_payment?.slug ?? null,
            ...(term.documents ? { documents: term.documents.map(toTermDocumentDTO) } : {}),
        })),
        payment_summary: paymentSummary(payload),
        payments: payload.payments.map((payment) => ({
            slug: payment.slug, amount: toMoneyNumber(payment.amount), amount_idr: toMoneyNumber(payment.amount_idr),
            paid_on: payment.paid_on, note: payment.note, status: payment.status, source: payment.source,
            // LEGACY rows only: the position of the term the old payment pinned to.
            term_index: payment.source === "LEGACY" && payment.legacy_term !== null ? payment.legacy_term.sort_order + 1 : null,
            created_by: payment.created_by, created_at: payment.created_at,
            cancel_note: payment.cancel_note, cancelled_by: payment.cancelled_by, cancelled_at: toDate(payment.cancelled_at),
            remainder_choice: payment.remainder_choice,
        })),
        approvals: payload.approvals.map((approval) => ({
            id: approval.id,
            submission_no: approval.submission_no,
            po_version: approval.po_version,
            submitted_by: approval.submitted_by,
            submitted_at: approval.submitted_at,
            decision: approval.decision,
            decided_by: approval.decided_by,
            decided_at: toDate(approval.decided_at),
            reason: approval.reason,
            created_at: approval.created_at,
            corrections: approval.corrections.map((correction) => mapApprovalCorrection(correction, linesBySlug)),
        })),
        pending_submission: payload.approvals.find((approval) => approval.decision === "PENDING")
            ? (() => {
                  const pending = payload.approvals.find((approval) => approval.decision === "PENDING");
                  if (!pending) return null;
                  return {
                      submitted_by: pending.submitted_by,
                      submitted_at: pending.submitted_at,
                      submission_no: pending.submission_no,
                  };
              })()
            : null,
        item_count: payload.items.length,
        ordered_qty: toNumber(orderedQty),
        net_received_qty: toNumber(netReceivedQty),
        missing_qty: toNumber(missingQty),
        cancelled_qty: toNumber(cancelledQty),
        open_qty: toNumber(openQty),
        qc: payload.qc,
        ...(payload.item_quantities && { item_quantities: payload.item_quantities }),
        // PO level only: the item object is strict and its allocation entries strip a new key (H06, L034).
        ...(payload.cancel_capacity && { cancel_capacity: payload.cancel_capacity }),
        ...(payload.reject_followups && { reject_followups: payload.reject_followups }),
        number_change_block: payload.number_change_block,
        po_date_rule: payload.po_date_rule,
        retired_po_numbers: payload.retired_po_numbers,
        number_series: payload.number_series,
        revision_no: payload.revision_no,
        signed_document: payload.signed_document,
        pending_revision: payload.pending_revision,
        split: payload.split,
        no_additional_charges: payload.po.no_additional_charges,
        vat_exempt: payload.po.vat_exempt,
        published_without_approval: publishedWithoutApproval(payload.approvals),
        completeness_missing: payload.completeness_missing,
        priority_summary: payload.priority_summary,
        blockers: payload.blockers,
        line_details: payload.line_details,
        item_extras: Object.fromEntries(payload.items.map((item) => [item.slug, {
            manual_reason: item.manual_reason,
            wo_open_qty: item.wo_open_qty === null ? null : toNumber(item.wo_open_qty),
        }])),
        amend_choice_changes: payload.amend_choice_changes,
        ...(payload.supplier_changes && { supplier_changes: payload.supplier_changes }),
        // Additive (H06): the draft delete needs a reason when a line holds a Recommendation allocation (BR17).
        ...(payload.recommendation_lines && {
            has_recommendation_lines: Object.keys(payload.recommendation_lines).length > 0,
            recommendation_lines: payload.recommendation_lines,
        }),
    };
    return ResponsePurchaseOrderSchema.parse(raw);
}

/** True when the approval row that ordered the PO was written by a flag-off submit (BR3). */
export const publishedWithoutApproval = (approvals: ReadonlyArray<{ decision: string; auto_published: boolean }>): boolean =>
    approvals.some((approval) => approval.decision === "APPROVED" && approval.auto_published);

const CHARGE_CHOICE_FIELDS = ["no_additional_charges", "vat_exempt"] as const;
const ChargeChoiceSideSchema = z.object({ no_additional_charges: z.boolean().optional(), vat_exempt: z.boolean().optional() });

/** BR17: flag changes of AMENDED rows; amend writes a changed flag into both sides of the row. */
export const mapAmendChoiceChanges = (rows: TimelinePayload): NonNullable<ResponsePurchaseOrderDTO["amend_choice_changes"]> =>
    rows.filter((row) => row.type === "AMENDED").flatMap((row) => {
        const before = ChargeChoiceSideSchema.safeParse(row.before);
        const after = ChargeChoiceSideSchema.safeParse(row.after);
        if (!before.success || !after.success) return [];
        return CHARGE_CHOICE_FIELDS.flatMap((field) => {
            const from = before.data[field];
            const to = after.data[field];
            return from === undefined || to === undefined ? [] : [{ change_created_at: row.created_at, field, before: from, after: to }];
        });
    });

export type PurchaseOrderListRowPayload = {
    slug: string;
    po_number: string | null;
    supplier: { slug: string; code: string; name: string } & PurchaseOrderSupplierCategory;
    source: PurchaseOrderSource;
    status: PurchaseOrderStatus;
    currency: PurchaseOrderCurrency;
    exchange_rate: Prisma.Decimal;
    exchange_rate_date: Date | null;
    exchange_rate_history_id: string | null;
    version: number;
    po_date: Date;
    expected_delivery_date: Date | null;
    notes: string | null;
    total_amount: Prisma.Decimal;
    total_amount_idr: Prisma.Decimal;
    subtotal_amount: Prisma.Decimal;
    subtotal_amount_idr: Prisma.Decimal;
    supplier_payable_amount: Prisma.Decimal;
    supplier_payable_amount_idr: Prisma.Decimal;
    payment_status: "UNPAID" | "PARTIALLY_PAID" | "PAID";
    ordered_by: string | null;
    ordered_at: Date | null;
    cancelled_by: string | null;
    cancelled_at: Date | null;
    created_by: string;
    updated_by: string;
    created_at: Date;
    updated_at: Date;
    item_count: number;
    ordered_qty: Prisma.Decimal;
    net_received_qty: Prisma.Decimal;
    missing_qty: Prisma.Decimal;
    cancelled_qty: Prisma.Decimal;
    open_qty: Prisma.Decimal;
    correction_requested?: boolean;
    qc?: SupplierCoverageSummary;
    no_additional_charges: boolean;
    vat_exempt: boolean;
    published_without_approval: boolean;
    // BR14 (S2): only the PO list fills it; other callers leave it out.
    estimated_completion_date?: Date | null;
    // draft-po-management BR4, BR10: only the PO list fills them.
    priority_summary?: ResponsePurchaseOrderDTO["priority_summary"];
    blocker_count?: number | null;
    // Only the PO list fills it, for a PO with exactly one line.
    single_item_name?: string;
};

export function mapPurchaseOrderListRow(
    row: PurchaseOrderListRowPayload,
): ResponsePurchaseOrderDTO {
    return ResponsePurchaseOrderSchema.parse({
        slug: row.slug,
        po_number: row.po_number,
        supplier: row.supplier,
        category: derivePurchaseOrderCategory(row.supplier),
        source: row.source,
        status: row.status,
        currency: row.currency,
        exchange_rate: toNumber(row.exchange_rate),
        exchange_rate_date: toDate(row.exchange_rate_date),
        exchange_rate_history_id: row.exchange_rate_history_id,
        rate_locked: isRateLocked(row.status),
        version: row.version,
        po_date: row.po_date,
        expected_delivery_date: toDate(row.expected_delivery_date),
        estimated_completion_date: row.estimated_completion_date,
        notes: row.notes,
        total_amount: toMoneyNumber(row.total_amount),
        total_amount_idr: toMoneyNumber(row.total_amount_idr),
        subtotal_amount: toMoneyNumber(row.subtotal_amount),
        subtotal_amount_idr: toMoneyNumber(row.subtotal_amount_idr),
        supplier_payable_amount: toMoneyNumber(row.supplier_payable_amount),
        supplier_payable_amount_idr: toMoneyNumber(row.supplier_payable_amount_idr),
        payment_status: row.payment_status,
        ordered_by: row.ordered_by,
        ordered_at: row.ordered_at,
        cancelled_by: row.cancelled_by,
        cancelled_at: row.cancelled_at,
        created_by: row.created_by,
        updated_by: row.updated_by,
        created_at: row.created_at,
        updated_at: row.updated_at,
        item_count: row.item_count,
        ordered_qty: toNumber(row.ordered_qty),
        net_received_qty: toNumber(row.net_received_qty),
        missing_qty: toNumber(row.missing_qty),
        cancelled_qty: toNumber(row.cancelled_qty),
        open_qty: toNumber(row.open_qty),
        correction_requested: row.correction_requested,
        qc: row.qc,
        no_additional_charges: row.no_additional_charges,
        vat_exempt: row.vat_exempt,
        published_without_approval: row.published_without_approval,
        // Other callers (inbox rows) leave the three keys out of the response.
        ...(row.priority_summary !== undefined && { priority_summary: row.priority_summary }),
        ...(row.blocker_count !== undefined && { blocker_count: row.blocker_count }),
        ...(row.single_item_name !== undefined && { single_item_name: row.single_item_name }),
        // Detail-only fields (api.md): null on list and inbox rows.
        completeness_missing: null,
        item_extras: null,
        amend_choice_changes: null,
    });
}

const paymentSummary = (payload: PurchaseOrderDetailPayload): { total_amount: number; paid_amount: number; remaining_amount: number } => {
    const total = payload.payment_terms.reduce((sum, term) => sum.add(term.amount), new Prisma.Decimal(0));
    const paid = payload.payments.filter((payment) => payment.status === "ACTIVE").reduce((sum, payment) => sum.add(payment.amount), new Prisma.Decimal(0));
    return { total_amount: toMoneyNumber(total), paid_amount: toMoneyNumber(paid), remaining_amount: toMoneyNumber(total.sub(paid)) };
};

const OrderedAfterSchema = z.object({ status: z.literal("ORDERED"), version: z.number(), po_number: z.string().min(1), signed_document_slug: z.string().nullish() });
const SubmittedAfterSchema = z.object({ status: z.literal("PENDING_APPROVAL"), version: z.number() });
const ApprovedBeforeSchema = z.object({ status: z.literal("PENDING_APPROVAL"), version: z.number() });
const CorrectionAfterSchema = z.object({ status: z.literal("DRAFT"), version: z.number() });
// Migrated audits carry internal metadata that must not enter the public response.
const PersistedAmendPayloadSchema = PurchaseOrderAmendAuditSchema.strip();

/** SKU and unit name snapshots of the lines of one PO, by line slug (S12e BR22, AB7). */
export type AmendAuditLineSnapshots = ReadonlyMap<string, { sku: string; unit_name: string }>;

// The item entry that `main` wrote before S4-1 (BR18): it names the RM, not the SKU and the line unit.
const OldAmendAuditItemSchema = z.object({
    item_slug: z.string(),
    rm_name: z.string(),
    unit_price: z.number().nonnegative(),
    ordered_qty: z.number().positive().optional(),
}).strict();

/**
 * S12e BR22: maps each old item entry of one audit side to the item entry of the contract. The SKU and the unit come
 * from the line of the same PO with that slug, else empty text (AB7). Any other entry is left for the schema to judge.
 */
const upgradeOldAmendItems = (side: unknown, lines: AmendAuditLineSnapshots): unknown => {
    if (typeof side !== "object" || side === null || !("items" in side) || !Array.isArray(side.items)) return side;
    const items = side.items.map((entry: unknown) => {
        const old = OldAmendAuditItemSchema.safeParse(entry);
        if (!old.success) return entry;
        const line = lines.get(old.data.item_slug);
        return {
            item_slug: old.data.item_slug,
            sku: line?.sku ?? "",
            item_name: old.data.rm_name,
            unit_name: line?.unit_name ?? "",
            unit_price: old.data.unit_price,
            ...(old.data.ordered_qty === undefined ? {} : { ordered_qty: old.data.ordered_qty }),
        };
    });
    return { ...side, items };
};
const CancelledBodySchema = z.object({ version: z.number(), status: z.enum(PurchaseOrderStatus), revision_no: z.number().int().positive().optional() });
// PU3 (api.md → History rows): the timeline rows of a revision and a split keep the changed values in open JSON objects.
const TimelineVersion = { version: z.number().int().min(0).optional() };
const TimelineValuesSchema = z.object(TimelineVersion).catchall(z.json());
const RevisionTypeSchema = PurchaseOrderRevisionTypeEnumSchema;
const TimelineRefSchema = z.object({ po_id: z.string(), slug: z.string(), po_number: z.string() });
const RevisionRequestedAfterSchema = z.object({ ...TimelineVersion, revision_slug: z.string(), type: RevisionTypeSchema, fields: z.array(z.string()) }).catchall(z.json());
const RevisionClosedAfterSchema = z.object({ ...TimelineVersion, revision_slug: z.string(), type: RevisionTypeSchema }).catchall(z.json());
const SplitAppliedAfterSchema = z.object({ ...TimelineVersion, split_to: TimelineRefSchema, revision_no: z.number().int().min(1), signed_document_slug: z.string().nullable() }).catchall(z.json());
const SplitCreatedAfterSchema = z.object({ ...TimelineVersion, split_from: TimelineRefSchema, signed_document_slug: z.string().nullable() }).catchall(z.json());
const requireReason = (type: string, reason: string | null): string => {
    if (!reason?.trim()) throw new ValidationError(`Timeline ${type} wajib memiliki catatan`);
    return reason;
};
const SUPPORTED_TIMELINE_TYPES = new Set([
    "SUBMITTED",
    "APPROVED",
    "CORRECTION_REQUESTED",
    "AMENDED",
    "REMAINDER_CANCELLED",
    "PAYMENT_TERMS_AMENDED",
    "PAYMENT_TERM_PAID",
    "PAYMENT_TERM_UNPAID",
    "PAYMENT_TERM_DOCUMENT_ADDED",
    "PAYMENT_TERM_DOCUMENT_REMOVED",
    // Ledger rows (termin tracking S1): the payment history of the detail shows them, not the timeline.
    "PAYMENT_RECORDED",
    "PAYMENT_CANCELLED",
    // Draft history rows (BR13): View History reads them, the timeline does not (H06). They are not legacy rows.
    "DRAFT_CREATED",
    "DRAFT_GENERATED",
    "DRAFT_UPDATED",
    // Draft flexibility rows (PU2 BR15): View History reads them, the timeline does not (H06).
    "SUPPLIER_CHANGED",
    "DRAFT_MERGED",
    "DRAFT_SPLIT",
    // PU3 (BR19, BR27): the timeline shows the five types of an Ordered PO. The two draft types stay in View History (H06).
    "REVISION_REQUESTED",
    "REVISION_RETURNED",
    "REVISION_WITHDRAWN",
    "SPLIT_APPLIED",
    "SPLIT_CREATED",
    "WORK_ORDERS_RETURNED",
    "DRAFT_ADJUSTED",
]);

export const hasSkippedPurchaseOrderTimeline = (rows: TimelinePayload): boolean =>
    rows.some((row) => row.type === "ORDERED" || !SUPPORTED_TIMELINE_TYPES.has(row.type));

export function mapPurchaseOrderTimeline(
    rows: TimelinePayload,
    lines: AmendAuditLineSnapshots = new Map(),
    /** The original name of each signed document of the PO, by slug: the APPROVED row names its document (QA BB25). */
    documentNames: ReadonlyMap<string, string> = new Map(),
): ResponsePurchaseOrderDTO["timeline"] {
    return rows.map((row): PurchaseOrderTimelineEntry | null => {
        switch (row.type) {
            case "SUBMITTED": {
                const before = z.object({ status: z.literal("DRAFT"), version: z.number() }).parse(row.before);
                const after = SubmittedAfterSchema.parse(row.after);
                return { type: "SUBMITTED", reason: null, actor: row.created_by, created_at: row.created_at, before, after };
            }
            case "APPROVED": {
                const before = ApprovedBeforeSchema.parse(row.before);
                const { signed_document_slug: documentSlug, ...ordered } = OrderedAfterSchema.parse(row.after);
                const documentName = documentSlug ? documentNames.get(documentSlug) : undefined;
                const after = documentName === undefined ? ordered : { ...ordered, signed_document_name: documentName };
                return { type: "APPROVED", reason: null, actor: row.created_by, created_at: row.created_at, before, after };
            }
            case "CORRECTION_REQUESTED": {
                const before = ApprovedBeforeSchema.parse(row.before);
                const after = CorrectionAfterSchema.parse(row.after);
                if (!row.reason?.trim()) throw new ValidationError("Timeline CORRECTION_REQUESTED wajib memiliki catatan");
                return { type: "CORRECTION_REQUESTED", reason: row.reason, actor: row.created_by, created_at: row.created_at, before, after };
            }
            case "PAYMENT_RECORDED":
            case "PAYMENT_CANCELLED":
            case "DRAFT_CREATED":
            case "DRAFT_GENERATED":
            case "DRAFT_UPDATED":
            case "SUPPLIER_CHANGED":
            case "DRAFT_MERGED":
            case "DRAFT_SPLIT":
            case "WORK_ORDERS_RETURNED":
            case "DRAFT_ADJUSTED":
                return null;
            case "REVISION_REQUESTED": {
                const reason = requireReason(row.type, row.reason);
                return { type: "REVISION_REQUESTED", reason, actor: row.created_by, created_at: row.created_at, before: TimelineValuesSchema.parse(row.before), after: RevisionRequestedAfterSchema.parse(row.after) };
            }
            case "REVISION_RETURNED":
            case "REVISION_WITHDRAWN": {
                const reason = requireReason(row.type, row.reason);
                return { type: row.type, reason, actor: row.created_by, created_at: row.created_at, before: TimelineValuesSchema.parse(row.before), after: RevisionClosedAfterSchema.parse(row.after) };
            }
            case "SPLIT_APPLIED": {
                const reason = requireReason(row.type, row.reason);
                return { type: "SPLIT_APPLIED", reason, actor: row.created_by, created_at: row.created_at, before: TimelineValuesSchema.parse(row.before), after: SplitAppliedAfterSchema.parse(row.after) };
            }
            case "SPLIT_CREATED": {
                const reason = requireReason(row.type, row.reason);
                return { type: "SPLIT_CREATED", reason, actor: row.created_by, created_at: row.created_at, before: TimelineValuesSchema.parse(row.before), after: SplitCreatedAfterSchema.parse(row.after) };
            }
            case "ORDERED":
                logger.warn("Skipping unsupported historical PurchaseOrderChange timeline type", { type: row.type, created_by: row.created_by, created_at: row.created_at });
                return null;
            case "AMENDED": {
                if (!row.reason?.trim()) throw new ValidationError("Timeline AMENDED wajib memiliki catatan");
                const before = PersistedAmendPayloadSchema.parse(upgradeOldAmendItems(row.before, lines));
                const after = PersistedAmendPayloadSchema.parse(upgradeOldAmendItems(row.after, lines));
                return { type: "AMENDED", reason: row.reason, actor: row.created_by, created_at: row.created_at, before, after };
            }
            case "PAYMENT_TERMS_AMENDED": {
                if (!row.reason?.trim()) throw new ValidationError("Timeline PAYMENT_TERMS_AMENDED wajib memiliki catatan");
                const auditTerm = z.object({ slug: z.string().nullable(), percent_of_total: z.number(), due_date: zDate, amount: z.number().nonnegative(), amount_idr: z.number().nonnegative(), status: z.enum(["UNPAID", "PAID"]), paid_at: zDate.nullable(), paid_by: z.string().nullable(), sort_order: z.number().int().nonnegative() });
                const before = z.object({ version: z.number().int().positive(), term_count: z.number().int().nonnegative().optional(), terms: z.array(auditTerm).optional() }).parse(row.before);
                const after = z.object({ version: z.number().int().positive(), term_count: z.number().int().nonnegative().optional(), terms: z.array(auditTerm).optional() }).parse(row.after);
                return { type: "PAYMENT_TERMS_AMENDED" as const, reason: row.reason, actor: row.created_by, created_at: row.created_at, before: { version: before.version, ...(before.term_count === undefined ? {} : { term_count: before.term_count }), ...(before.terms === undefined ? {} : { terms: before.terms }) }, after: { version: after.version, ...(after.term_count === undefined ? {} : { term_count: after.term_count }), ...(after.terms === undefined ? {} : { terms: after.terms }) } };
            }
            case "PAYMENT_TERM_PAID": {
                const before = z.object({ version: z.number().int().positive() }).parse(row.before);
                const after = z.object({ version: z.number().int().positive(), term_slug: z.string(), amount: z.number().nonnegative() }).parse(row.after);
                return { type: "PAYMENT_TERM_PAID" as const, reason: null, actor: row.created_by, created_at: row.created_at, before, after };
            }
            case "PAYMENT_TERM_UNPAID": {
                if (!row.reason?.trim()) throw new ValidationError("Timeline PAYMENT_TERM_UNPAID wajib memiliki catatan");
                const before = z.object({ version: z.number().int().positive(), term_slug: z.string(), amount: z.number().nonnegative(), paid_at: zDate, paid_by: z.string() }).parse(row.before);
                const after = z.object({ version: z.number().int().positive() }).parse(row.after);
                return { type: "PAYMENT_TERM_UNPAID" as const, reason: row.reason, actor: row.created_by, created_at: row.created_at, before, after };
            }
            case "PAYMENT_TERM_DOCUMENT_ADDED":
            case "PAYMENT_TERM_DOCUMENT_REMOVED": {
                const before = z.object({ version: z.number().int().positive() }).parse(row.before);
                const after = z.object({
                    version: z.number().int().positive(), term_slug: z.string(), document_slug: z.string(),
                    document_type: PurchaseOrderTermDocumentTypeEnumSchema, title: z.string(),
                }).parse(row.after);
                if (row.type === "PAYMENT_TERM_DOCUMENT_ADDED") {
                    return { type: "PAYMENT_TERM_DOCUMENT_ADDED" as const, reason: null, actor: row.created_by, created_at: row.created_at, before, after };
                }
                if (!row.reason?.trim()) throw new ValidationError("Timeline PAYMENT_TERM_DOCUMENT_REMOVED wajib memiliki catatan");
                return { type: "PAYMENT_TERM_DOCUMENT_REMOVED" as const, reason: row.reason, actor: row.created_by, created_at: row.created_at, before, after };
            }
            case "REMAINDER_CANCELLED": {
                const before = CancelledBodySchema.parse(row.before);
                const after = CancelledBodySchema.parse(row.after);
                if (!row.reason?.trim()) throw new ValidationError("Timeline REMAINDER_CANCELLED wajib memiliki catatan");
                return { type: "REMAINDER_CANCELLED", reason: row.reason, actor: row.created_by, created_at: row.created_at, before: { version: before.version, status: before.status }, after: { version: after.version, status: after.status, ...(after.revision_no === undefined ? {} : { revision_no: after.revision_no }) } };
            }
            default: {
                const exhaustive: never = row.type;
                logger.warn("Skipping unknown PurchaseOrderChange timeline type", { type: exhaustive, created_by: row.created_by, created_at: row.created_at });
                return null;
            }
        }
    }).filter((entry): entry is NonNullable<typeof entry> => entry !== null);
}
