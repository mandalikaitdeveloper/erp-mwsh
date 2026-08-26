import { Prisma } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { NotFoundError } from "../../../../../lib/errors.js";
import {
    ResponsePurchaseOrderOpenByRmSchema,
    type
    ResponsePurchaseOrderOpenByRmDTO,
} from "./open-by-rm.schema.js";
import type { PurchaseOrderStatusActive } from "../po.service.js";

type OpenPoLineRow = {
    po_slug: string;
    po_number: string | null;
    po_date: Date;
    status: "ORDERED" | "PARTIALLY_RECEIVED";
    supplier_slug: string;
    supplier_name: string;
    ordered_qty: Prisma.Decimal;
    net_received_qty: Prisma.Decimal;
    cancelled_qty: Prisma.Decimal;
    open_qty: Prisma.Decimal;
    uom: string | null;
};

const MAX_OPEN_PO_LINES = 500; // ponytail: fixed capacity; add pagination when an RM can exceed one operational view.

const toNumber = (value: Prisma.Decimal): number => Number(value.toFixed());

export type OpenByRmLinePayload = {
    po_slug: string;
    po_number: string;
    po_date: Date;
    status: PurchaseOrderStatusActive;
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
    const orderedQty = lines.reduce(
        (sum, line) => sum.plus(line.ordered_qty),
        new Prisma.Decimal(0),
    );
    const netReceivedQty = lines.reduce(
        (sum, line) => sum.plus(line.net_received_qty),
        new Prisma.Decimal(0),
    );
    const cancelledQty = lines.reduce(
        (sum, line) => sum.plus(line.cancelled_qty),
        new Prisma.Decimal(0),
    );
    const openQty = lines.reduce(
        (sum, line) => sum.plus(line.open_qty),
        new Prisma.Decimal(0),
    );
    return ResponsePurchaseOrderOpenByRmSchema.parse({
        rm,
        ordered_qty: toNumber(orderedQty),
        net_received_qty: toNumber(netReceivedQty),
        cancelled_qty: toNumber(cancelledQty),
        open_qty: toNumber(openQty),
        lines: lines.map<ResponsePurchaseOrderOpenByRmDTO["lines"][number]>((line) => ({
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
    });
}

export const getOpenByRm = async (
    rmSlug: string,
): Promise<ResponsePurchaseOrderOpenByRmDTO> => {
    const rm = await prisma.rawMaterial.findFirst({
        where: { slug: rmSlug, deleted_at: null },
        select: {
            id: true,
            slug: true,
            barcode: true,
            name: true,
            unit: { select: { name: true } },
        },
    });
    if (!rm) throw new NotFoundError("RM tidak ditemukan");

    const lines = await prisma.$queryRaw<OpenPoLineRow[]>(Prisma.sql`
        WITH scoped_items AS (
            SELECT
                poi.id,
                poi.po_id,
                poi.ordered_qty,
                poi.cancelled_qty,
                poi.rm_uom_snapshot
            FROM purchase_order_items poi
            JOIN purchase_orders po ON po.id = poi.po_id
            WHERE poi.rm_id = ${rm.id}
              AND po.status IN ('ORDERED', 'PARTIALLY_RECEIVED')
        ),
        receipt_totals AS (
            SELECT
                pri.po_item_id,
                COALESCE(SUM(
                    CASE
                        WHEN pri.type = 'RECEIPT' THEN pri.qty
                        WHEN pri.type = 'REVERSAL' THEN -pri.qty
                        ELSE 0
                    END
                ), 0) AS net_received_qty,
                COALESCE(SUM(
                    CASE
                        WHEN pri.type = 'RECEIPT' THEN pri.missing_qty
                        WHEN pri.type = 'REVERSAL' THEN -pri.missing_qty
                        ELSE 0
                    END
                ), 0) AS net_missing_qty
            FROM purchase_receipt_items pri
            JOIN scoped_items si ON si.id = pri.po_item_id
            GROUP BY pri.po_item_id
        )
        SELECT
            po.slug AS po_slug,
            po.po_number,
            po.po_date,
            po.status,
            supplier.slug AS supplier_slug,
            supplier.name AS supplier_name,
            si.ordered_qty,
            COALESCE(rt.net_received_qty, 0) AS net_received_qty,
            si.cancelled_qty,
            GREATEST(
                si.ordered_qty - si.cancelled_qty - COALESCE(rt.net_received_qty, 0)
                - COALESCE(rt.net_missing_qty, 0),
                0
            ) AS open_qty,
            si.rm_uom_snapshot AS uom
        FROM scoped_items si
        JOIN purchase_orders po ON po.id = si.po_id
        JOIN suppliers supplier ON supplier.id = po.supplier_id
        LEFT JOIN receipt_totals rt ON rt.po_item_id = si.id
        WHERE GREATEST(
              si.ordered_qty - si.cancelled_qty - COALESCE(rt.net_received_qty, 0)
              - COALESCE(rt.net_missing_qty, 0),
              0
          ) > 0
        ORDER BY po.po_date ASC, po.po_number ASC, si.id ASC
        LIMIT ${MAX_OPEN_PO_LINES}
    `);

    const mappedLines: OpenByRmLinePayload[] = lines.map((row) => {
        if (row.po_number === null) {
            throw new Error("Invariant violation: PO aktif tanpa nomor PO");
        }
        return {
            po_slug: row.po_slug,
            po_number: row.po_number,
            po_date: row.po_date,
            status: row.status,
            supplier: { slug: row.supplier_slug, name: row.supplier_name },
            ordered_qty: row.ordered_qty,
            net_received_qty: row.net_received_qty,
            cancelled_qty: row.cancelled_qty,
            open_qty: row.open_qty,
            uom: row.uom,
        };
    });

    return mapPurchaseOrderOpenByRm(
        {
            slug: rm.slug,
            code: rm.barcode,
            name: rm.name,
            uom: rm.unit?.name ?? null,
        },
        mappedLines,
    );
};
