import { Prisma } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { NotFoundError } from "../../../../../lib/errors.js";
import {
    ResponsePurchaseOrderOpenByRmSchema,
    type
    ResponsePurchaseOrderOpenByRmDTO,
} from "./open-by-rm.schema.js";
import type { PurchaseOrderStatusActive } from "../po.service.js";
import { purchaseOrderCategoriesForAction } from "../po.service.js";
import type { RequestUser } from "../../../../../types/index.js";


type OpenPoLineRow = {
    po_slug: string | null;
    po_number: string | null;
    po_date: Date | null;
    status: "ORDERED" | "PARTIALLY_RECEIVED" | null;
    supplier_slug: string | null;
    supplier_name: string | null;
    ordered_qty: Prisma.Decimal | null;
    net_received_qty: Prisma.Decimal | null;
    cancelled_qty: Prisma.Decimal | null;
    open_qty: Prisma.Decimal | null;
    uom: string | null;
    total_ordered_qty: Prisma.Decimal;
    total_net_received_qty: Prisma.Decimal;
    total_cancelled_qty: Prisma.Decimal;
    total_open_qty: Prisma.Decimal;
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

export type OpenByRmTotals = Pick<
    OpenByRmLinePayload,
    "ordered_qty" | "net_received_qty" | "cancelled_qty" | "open_qty"
>;

const sumLineTotals = (lines: OpenByRmLinePayload[]): OpenByRmTotals => ({
    ordered_qty: lines.reduce((sum, line) => sum.plus(line.ordered_qty), new Prisma.Decimal(0)),
    net_received_qty: lines.reduce((sum, line) => sum.plus(line.net_received_qty), new Prisma.Decimal(0)),
    cancelled_qty: lines.reduce((sum, line) => sum.plus(line.cancelled_qty), new Prisma.Decimal(0)),
    open_qty: lines.reduce((sum, line) => sum.plus(line.open_qty), new Prisma.Decimal(0)),
});

export function mapPurchaseOrderOpenByRm(
    rm: { slug: string; code: string | null; name: string; uom: string | null },
    lines: OpenByRmLinePayload[],
    totals: OpenByRmTotals = sumLineTotals(lines),
): ResponsePurchaseOrderOpenByRmDTO {
    return ResponsePurchaseOrderOpenByRmSchema.parse({
        rm,
        ordered_qty: toNumber(totals.ordered_qty),
        net_received_qty: toNumber(totals.net_received_qty),
        cancelled_qty: toNumber(totals.cancelled_qty),
        open_qty: toNumber(totals.open_qty),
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
    actor: RequestUser,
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
    const categories = purchaseOrderCategoriesForAction(actor, "read");
    const canFragrance = categories.includes("FRAGRANCE");
    const canImport = categories.includes("IMPORT");
    const canLocal = categories.includes("LOCAL");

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
        ),
        eligible_lines AS (
            SELECT
                si.id AS line_id,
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
              AND (
                (${canFragrance} AND supplier.is_fragrance = TRUE)
                OR (${canImport} AND supplier.is_fragrance = FALSE AND supplier.source = 'IMPORT')
                OR (${canLocal} AND supplier.is_fragrance = FALSE AND supplier.source = 'LOCAL')
              )
        ),
        aggregate_totals AS (
            SELECT
                COALESCE(SUM(ordered_qty), 0) AS total_ordered_qty,
                COALESCE(SUM(net_received_qty), 0) AS total_net_received_qty,
                COALESCE(SUM(cancelled_qty), 0) AS total_cancelled_qty,
                COALESCE(SUM(open_qty), 0) AS total_open_qty
            FROM eligible_lines
        ),
        detail_lines AS (
            SELECT *
            FROM eligible_lines
            ORDER BY po_date ASC, po_number ASC, line_id ASC
            LIMIT ${MAX_OPEN_PO_LINES}
        )
        SELECT
            dl.po_slug,
            dl.po_number,
            dl.po_date,
            dl.status,
            dl.supplier_slug,
            dl.supplier_name,
            dl.ordered_qty,
            dl.net_received_qty,
            dl.cancelled_qty,
            dl.open_qty,
            dl.uom,
            at.total_ordered_qty,
            at.total_net_received_qty,
            at.total_cancelled_qty,
            at.total_open_qty
        FROM aggregate_totals at
        LEFT JOIN detail_lines dl ON TRUE
        ORDER BY dl.po_date ASC NULLS LAST, dl.po_number ASC NULLS LAST, dl.line_id ASC NULLS LAST
    `);

    const totals: OpenByRmTotals = lines[0]
        ? {
              ordered_qty: lines[0].total_ordered_qty,
              net_received_qty: lines[0].total_net_received_qty,
              cancelled_qty: lines[0].total_cancelled_qty,
              open_qty: lines[0].total_open_qty,
          }
        : sumLineTotals([]);
    const mappedLines: OpenByRmLinePayload[] = lines.flatMap((row) => {
        if (row.po_slug === null) return [];
        if (row.po_number === null) {
            throw new Error("Invariant violation: PO aktif tanpa nomor PO");
        }
        if (
            row.po_date === null ||
            row.status === null ||
            row.supplier_slug === null ||
            row.supplier_name === null ||
            row.ordered_qty === null ||
            row.net_received_qty === null ||
            row.cancelled_qty === null ||
            row.open_qty === null
        ) {
            throw new Error("Invariant violation: baris PO terbuka tidak lengkap");
        }
        return [{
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
        }];
    });

    return mapPurchaseOrderOpenByRm(
        {
            slug: rm.slug,
            code: rm.barcode,
            name: rm.name,
            uom: rm.unit?.name ?? null,
        },
        mappedLines,
        totals,
    );
};
