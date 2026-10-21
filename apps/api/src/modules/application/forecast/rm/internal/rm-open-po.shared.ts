import { Prisma } from "@prisma/client";
import { supplierCoverageCtes } from "../../../purchase/internal/purchase.coverage.shared.js";
import type { ForecastRmReadDb } from "./rm-forecast.db.shared.js";

type OpenPoAggregateRow = {
    rm_id: string;
    open_po_quantity: Prisma.Decimal;
};

export const OPEN_PO_STATUS = Prisma.sql`po.status IN ('ORDERED', 'PARTIALLY_RECEIVED')`;

// Open PO uses the Purchase supplier coverage (receipts, count corrections, legacy missing) on scoped_items.
export const OPEN_PO_COVERAGE = supplierCoverageCtes(Prisma.raw("scoped_items"));

/** Total outstanding open PO per RM, with no period filter. */
export const fetchOpenPoQuantityMap = async (
    db: ForecastRmReadDb,
    rmIds: string[],
): Promise<Map<string, number>> => {
    if (rmIds.length === 0) return new Map();

    const rows = await db.$queryRaw<OpenPoAggregateRow[]>(Prisma.sql`
        WITH scoped_items AS (
            SELECT poi.id, poi.rm_id, poi.ordered_qty, poi.cancelled_qty
            FROM purchase_order_items poi
            JOIN purchase_orders po ON po.id = poi.po_id
            WHERE poi.rm_id = ANY(${rmIds}::text[])
              AND ${OPEN_PO_STATUS}
        ),
        ${OPEN_PO_COVERAGE}
        SELECT
            si.rm_id,
            COALESCE(SUM(sc.open_qty), 0) AS open_po_quantity
        FROM scoped_items si
        JOIN supplier_coverage sc ON sc.po_item_id = si.id
        GROUP BY si.rm_id
    `);

    return new Map(
        rows.map((row) => [row.rm_id, Number(row.open_po_quantity)]),
    );
};
