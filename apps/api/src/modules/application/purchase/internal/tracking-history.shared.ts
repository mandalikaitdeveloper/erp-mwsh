import { Prisma } from "@prisma/client";

// The supplier history of PO Tracking, for the automatic production start (termin-tracking BR16) and the PO detail
// segments (po-eta-lead-time BR5, BR6). One grouped query per source; each read filters on the PO supplier.

const MIN_DAYS = 1;
const MAX_DAYS = 999;
/** termin-tracking BR26: the transit bound of one shipment. */
const MAX_SHIPPING_DAYS = 365;

/**
 * BR16, BR25: round_half_up(avg(actual finish − actual start)) per item for this supplier, over the earlier productions of
 * item lines of the same `item_id`. An old `rm_id` line is never read (BR3). One grouped query over the item ids.
 */
export const productionHistoryDaysByItem = async (db: Prisma.TransactionClient, supplierId: number, itemIds: readonly string[]): Promise<Map<string, number>> => {
    if (itemIds.length === 0) return new Map();
    const rows = await db.$queryRaw<Array<{ item_id: string; days: number }>>(Prisma.sql`
        SELECT poi.item_id AS item_id, ROUND(AVG(tp.actual_finish_date - tp.actual_start_date))::int AS days
        FROM purchase_tracking_productions tp
        JOIN purchase_order_items poi ON poi.id = tp.po_item_id
        JOIN purchase_orders po ON po.id = tp.po_id
        WHERE po.supplier_id = ${supplierId}
          AND poi.item_id IN (${Prisma.join(itemIds)})
          AND tp.actual_start_date IS NOT NULL
          AND tp.actual_finish_date IS NOT NULL
        GROUP BY poi.item_id
    `);
    return new Map(rows.filter((row) => row.days >= MIN_DAYS && row.days <= MAX_DAYS).map((row) => [row.item_id, row.days]));
};

/**
 * po-eta-lead-time BR6: round_half_up(avg(ATA − ship date)) over the arrived shipments of the supplier. A span outside the
 * transit bound is left out. Null without a span.
 */
export const shippingHistoryDaysBySupplier = async (db: Prisma.TransactionClient, supplierId: number): Promise<number | null> => {
    const rows = await db.$queryRaw<Array<{ days: number | null }>>(Prisma.sql`
        SELECT ROUND(AVG(s.arrived_on - s.shipped_on))::int AS days
        FROM purchase_tracking_shipments s
        JOIN purchase_orders po ON po.id = s.po_id
        WHERE po.supplier_id = ${supplierId}
          AND s.arrived_on - s.shipped_on BETWEEN 0 AND ${MAX_SHIPPING_DAYS}
    `);
    return rows[0]?.days ?? null;
};
