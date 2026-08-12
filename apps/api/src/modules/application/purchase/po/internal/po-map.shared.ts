import { Prisma } from "@prisma/client";
import type {
    ResponsePurchaseOrderDTO,
    ResponsePurchaseOrderOpenByRmDTO,
} from "@erp/shared/purchase/po/po.schema";
import { z } from "zod";
import {
    PurchaseOrderTimelineEntrySchema,
    ResponsePurchaseOrderListRowSchema,
    ResponsePurchaseOrderOpenByRmLineSchema,
    ResponsePurchaseOrderSchema,
} from "@erp/shared/purchase/po/po.schema";
import type {
    LockedPurchaseOrderRow,
} from "./po-lock.shared.js";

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
    rm_slug: string;
    rm_code: string | null;
    rm_name: string;
    rm_uom: string | null;
    ordered_qty: Prisma.Decimal;
    cancelled_qty: Prisma.Decimal;
    manual_qty: Prisma.Decimal;
    unit_price: Prisma.Decimal;
    expected_delivery_date: Date | null;
    notes: string | null;
    override_reason: string | null;
    net_received_qty: Prisma.Decimal;
    line_total: Prisma.Decimal;
    line_total_idr: Prisma.Decimal;
    open_qty: Prisma.Decimal;
    allocations: WorkOrderAllocationPayload[];
};

export type ReceiptItemPayload = {
    slug: string;
    po_item_slug: string;
    rm: { slug: string; code: string | null; name: string; uom: string | null };
    type: "RECEIPT" | "REVERSAL";
    qty: Prisma.Decimal;
    over_receipt_reason: string | null;
    reversal_reason: string | null;
    reversal_of_item_slug: string | null;
    reversed_by_item_slug: string | null;
    is_reversible: boolean;
    created_by: string;
    created_at: Date;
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
    items: ReceiptItemPayload[];
};

export type PurchaseOrderDetailPayload = {
    po: LockedPurchaseOrderRow & {
        created_by: string;
        updated_by: string;
        created_at: Date;
        updated_at: Date;
    };
    supplier: { slug: string; code: string; name: string };
    items: PurchaseOrderItemPayload[];
    receipts: ReceiptSummaryPayload[];
};

export type TimelinePayload = Array<{
    type: "ORDERED" | "AMENDED" | "REMAINDER_CANCELLED";
    reason: string | null;
    before: unknown;
    after: unknown;
    created_by: string;
    created_at: Date;
}>;

const toNumber = (value: Prisma.Decimal): number => Number(value.toFixed());
const toDate = (value: Date | null): Date | null => (value ? new Date(value.toISOString()) : null);

export function mapPurchaseOrderDetail(
    payload: PurchaseOrderDetailPayload,
): ResponsePurchaseOrderDTO {
    const raw = {
        slug: payload.po.slug,
        po_number: payload.po.po_number,
        supplier: payload.supplier,
        source: payload.po.source,
        status: payload.po.status,
        currency: payload.po.currency,
        exchange_rate: toNumber(payload.po.exchange_rate),
        exchange_rate_date: toDate(payload.po.exchange_rate_date),
        version: payload.po.version,
        po_date: payload.po.po_date,
        expected_delivery_date: toDate(payload.po.expected_delivery_date),
        notes: payload.po.notes,
        total_amount: toNumber(payload.po.total_amount),
        total_amount_idr: toNumber(payload.po.total_amount_idr),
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
            rm: {
                slug: item.rm_slug,
                code: item.rm_code,
                name: item.rm_name,
                uom: item.rm_uom,
            },
            ordered_qty: toNumber(item.ordered_qty),
            net_received_qty: toNumber(item.net_received_qty),
            cancelled_qty: toNumber(item.cancelled_qty),
            open_qty: toNumber(item.open_qty),
            manual_qty: toNumber(item.manual_qty),
            unit_price: toNumber(item.unit_price),
            line_total: toNumber(item.line_total),
            line_total_idr: toNumber(item.line_total_idr),
            expected_delivery_date: toDate(item.expected_delivery_date),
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
            items: receipt.items.map((item) => ({
                slug: item.slug,
                po_item_slug: item.po_item_slug,
                rm: item.rm,
                type: item.type,
                qty: toNumber(item.qty),
                over_receipt_reason: item.over_receipt_reason,
                reversal_reason: item.reversal_reason,
                reversal_of_item_slug: item.reversal_of_item_slug,
                reversed_by_item_slug: item.reversed_by_item_slug,
                is_reversible: item.is_reversible,
                created_by: item.created_by,
                created_at: item.created_at,
            })),
        })),
        timeline: [],
    };
    return ResponsePurchaseOrderSchema.parse(raw);
}

export type PurchaseOrderListRowPayload = {
    slug: string;
    po_number: string | null;
    supplier: { slug: string; code: string; name: string };
    source: "FORECAST_WORK_ORDER" | "MANUAL" | "MIXED";
    status: "DRAFT" | "ORDERED" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED";
    currency: "IDR" | "USD" | "CNY" | "EUR";
    version: number;
    po_date: Date;
    expected_delivery_date: Date | null;
    total_amount: Prisma.Decimal;
    total_amount_idr: Prisma.Decimal;
    created_at: Date;
    updated_at: Date;
    item_count: number;
    ordered_qty: Prisma.Decimal;
    net_received_qty: Prisma.Decimal;
    cancelled_qty: Prisma.Decimal;
    open_qty: Prisma.Decimal;
};

export function mapPurchaseOrderListRow(
    row: PurchaseOrderListRowPayload,
): z.infer<typeof ResponsePurchaseOrderListRowSchema> {
    return {
        slug: row.slug,
        po_number: row.po_number,
        supplier: row.supplier,
        source: row.source,
        status: row.status,
        currency: row.currency,
        version: row.version,
        po_date: row.po_date,
        expected_delivery_date: toDate(row.expected_delivery_date),
        total_amount: toNumber(row.total_amount),
        total_amount_idr: toNumber(row.total_amount_idr),
        created_at: row.created_at,
        updated_at: row.updated_at,
        item_count: row.item_count,
        ordered_qty: toNumber(row.ordered_qty),
        net_received_qty: toNumber(row.net_received_qty),
        cancelled_qty: toNumber(row.cancelled_qty),
        open_qty: toNumber(row.open_qty),
    };
}

type OrderedBefore = { status: "DRAFT"; version: number };
type OrderedAfter = { status: "ORDERED"; version: number; po_number: string };
type AmendPayload = {
    version: number;
    total_amount: number;
    total_amount_idr: number;
};
type CancelledBody = { version: number; status: "DRAFT" | "ORDERED" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED" };

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null;

export function mapPurchaseOrderTimeline(
    rows: TimelinePayload,
): Array<z.infer<typeof PurchaseOrderTimelineEntrySchema>> {
    return rows.map((row) => {
        if (row.type === "ORDERED") {
            const before = row.before as OrderedBefore;
            const after = row.after as OrderedAfter;
            return {
                type: "ORDERED",
                reason: null,
                actor: row.created_by,
                created_at: row.created_at,
                before: { status: "DRAFT" as const, version: before.version },
                after: {
                    status: "ORDERED" as const,
                    version: after.version,
                    po_number: after.po_number,
                },
            };
        }
        if (row.type === "AMENDED") {
            const before = row.before as AmendPayload;
            const after = row.after as AmendPayload;
            return {
                type: "AMENDED",
                reason: row.reason ?? "",
                actor: row.created_by,
                created_at: row.created_at,
                before: {
                    version: before.version,
                    total_amount: before.total_amount,
                    total_amount_idr: before.total_amount_idr,
                },
                after: {
                    version: after.version,
                    total_amount: after.total_amount,
                    total_amount_idr: after.total_amount_idr,
                },
            };
        }
        const before = row.before as CancelledBody;
        const after = row.after as CancelledBody;
        return {
            type: "REMAINDER_CANCELLED",
            reason: row.reason ?? "",
            actor: row.created_by,
            created_at: row.created_at,
            before: { version: before.version, status: before.status },
            after: { version: after.version, status: after.status },
        };
    });
}

export type OpenByRmLinePayload = {
    po_slug: string;
    po_number: string;
    po_date: Date;
    status: "ORDERED" | "PARTIALLY_RECEIVED";
    supplier: { slug: string; name: string };
    ordered_qty: Prisma.Decimal;
    net_received_qty: Prisma.Decimal;
    cancelled_qty: Prisma.Decimal;
    open_qty: Prisma.Decimal;
    uom: string | null;
};

export function mapPurchaseOrderOpenByRm(
    rm: { slug: string; code: string | null; name: string; uom: string | null },
    lines: OpenByRmLinePayload[],
): ResponsePurchaseOrderOpenByRmDTO {
    const orderedQty = lines.reduce((sum, line) => sum.plus(line.ordered_qty), new Prisma.Decimal(0));
    const netReceivedQty = lines.reduce((sum, line) => sum.plus(line.net_received_qty), new Prisma.Decimal(0));
    const cancelledQty = lines.reduce((sum, line) => sum.plus(line.cancelled_qty), new Prisma.Decimal(0));
    const openQty = lines.reduce((sum, line) => sum.plus(line.open_qty), new Prisma.Decimal(0));
    return {
        rm,
        ordered_qty: toNumber(orderedQty),
        net_received_qty: toNumber(netReceivedQty),
        cancelled_qty: toNumber(cancelledQty),
        open_qty: toNumber(openQty),
        lines: lines.map<z.infer<typeof ResponsePurchaseOrderOpenByRmLineSchema>>((line) => ({
            po_slug: line.po_slug,
            po_number: line.po_number,
            po_date: line.po_date,
            status: line.status,
            supplier: line.supplier,
            ordered_qty: toNumber(line.ordered_qty),
            net_received_qty: toNumber(line.net_received_qty),
            cancelled_qty: toNumber(line.cancelled_qty),
            open_qty: toNumber(line.open_qty),
            uom: line.uom,
        })),
    };
}

export { isRecord };