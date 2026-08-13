import { Prisma } from "@prisma/client";
import {
    ConflictError,
    NotFoundError,
    ValidationError,
} from "../../../../../lib/errors.js";
import type {
    PurchaseOrderSource,
    PurchaseOrderStatus,
} from "./po-invariants.shared.js";

export type LockedPurchaseOrderRow = {
    id: string;
    slug: string;
    po_number: string | null;
    supplier_id: number;
    source: PurchaseOrderSource;
    status: PurchaseOrderStatus;
    currency: "IDR" | "USD" | "CNY" | "EUR";
    exchange_rate: Prisma.Decimal;
    exchange_rate_date: Date | null;
    version: number;
    po_date: Date;
    expected_delivery_date: Date | null;
    notes: string | null;
    total_amount: Prisma.Decimal;
    total_amount_idr: Prisma.Decimal;
    ordered_by: string | null;
    ordered_at: Date | null;
    cancelled_by: string | null;
    cancelled_at: Date | null;
};

export type LockedWorkOrderRow = {
    id: number;
    rm_id: string;
    month: number;
    year: number;
    quantity: Prisma.Decimal;
    status: "DRAFT" | "APPROVED";
};

export type LockedPurchaseOrderItemRow = {
    id: string;
    slug: string;
    po_id: string;
    rm_id: string;
    ordered_qty: Prisma.Decimal;
    cancelled_qty: Prisma.Decimal;
    manual_qty: Prisma.Decimal;
    unit_price: Prisma.Decimal;
};

const PURCHASE_ORDER_COLUMNS = `
    id, slug, po_number, supplier_id, source, status, currency,
    exchange_rate, exchange_rate_date, version, po_date, expected_delivery_date,
    notes, total_amount, total_amount_idr, ordered_by, ordered_at,
    cancelled_by, cancelled_at
`;

export async function lockPurchaseOrder(
    tx: Prisma.TransactionClient,
    slug: string,
): Promise<LockedPurchaseOrderRow> {
    const rows = await tx.$queryRaw<LockedPurchaseOrderRow[]>(Prisma.sql`
        SELECT ${Prisma.raw(PURCHASE_ORDER_COLUMNS)}
        FROM "purchase_orders"
        WHERE slug = ${slug}
        FOR UPDATE
    `);
    const row = rows[0];
    if (!row) throw new NotFoundError("Purchase Order tidak ditemukan");
    return row;
}

export async function lockWorkOrders(
    tx: Prisma.TransactionClient,
    workOrderIds: readonly number[],
): Promise<LockedWorkOrderRow[]> {
    const ids = [...new Set(workOrderIds)].sort((a, b) => a - b);
    if (ids.length === 0) return [];

    const rows = await tx.$queryRaw<LockedWorkOrderRow[]>(Prisma.sql`
        SELECT id, rm_id, month, year, quantity, status
        FROM "rm_work_orders"
        WHERE id IN (${Prisma.join(ids)})
        ORDER BY id
        FOR UPDATE
    `);
    if (rows.length !== ids.length) throw new NotFoundError("Work Order tidak ditemukan");
    return rows;
}

const PURCHASE_ORDER_ITEM_COLUMNS = `
    id, slug, po_id, rm_id, ordered_qty, cancelled_qty, manual_qty, unit_price
`;

export async function lockPurchaseOrderItems(
    tx: Prisma.TransactionClient,
    poId: string,
): Promise<LockedPurchaseOrderItemRow[]> {
    return tx.$queryRaw<LockedPurchaseOrderItemRow[]>(Prisma.sql`
        SELECT ${Prisma.raw(PURCHASE_ORDER_ITEM_COLUMNS)}
        FROM "purchase_order_items"
        WHERE po_id = ${poId}
        ORDER BY id
        FOR UPDATE
    `);
}

export type PurchaseDocumentType = "PO" | "RECEIPT";

export async function lockPurchaseDocumentSequence(
    tx: Prisma.TransactionClient,
    documentType: PurchaseDocumentType,
    periodKey: string,
): Promise<number> {
    await tx.$executeRaw(Prisma.sql`
        INSERT INTO "purchase_document_sequences" (document_type, period_key, next_value, updated_at)
        VALUES (${documentType}::"PurchaseDocumentType", ${periodKey}, 1, now())
        ON CONFLICT (document_type, period_key) DO NOTHING
    `);
    const rows = await tx.$queryRaw<Array<{ next_value: number }>>(Prisma.sql`
        SELECT next_value
        FROM "purchase_document_sequences"
        WHERE document_type = ${documentType}::"PurchaseDocumentType"
          AND period_key = ${periodKey}
        FOR UPDATE
    `);
    const row = rows[0];
    if (!row) {
        throw new ValidationError("Gagal mengalokasikan nomor dokumen");
    }
    if (row.next_value > 9999) {
        throw new ConflictError("Nomor dokumen bulan ini sudah melebihi batas (9999)");
    }
    const value = row.next_value;
    const updated = await tx.$executeRaw(Prisma.sql`
        UPDATE "purchase_document_sequences"
        SET next_value = ${value + 1}, updated_at = now()
        WHERE document_type = ${documentType}::"PurchaseDocumentType"
          AND period_key = ${periodKey}
          AND next_value = ${value}
    `);
    if (updated !== 1) {
        throw new ConflictError("Terjadi konflik saat mengalokasikan nomor dokumen");
    }
    return value;
}

export function formatPurchaseDocumentNumber(
    documentType: PurchaseDocumentType,
    periodKey: string,
    sequence: number,
): string {
    const prefix = documentType === "PO" ? "PO" : "RCV";
    return `${prefix}-${periodKey}-${String(sequence).padStart(4, "0")}`;
}