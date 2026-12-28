import { Prisma } from "@prisma/client";

type ReservedRow = { work_order_id: number; total: Prisma.Decimal };

/**
 * Σ (allocated − cancelled) per Work Order over every PO except CANCELLED: the Work Order cap and the candidate remainder. A
 * RECEIVED PO already bought its allocation, so it counts (audit review F2: RECEIVED was left out and let the same need be
 * bought twice). The approve, its preview, and the Recommendation read take the remainder of a WO from this one reader
 * (recommendation approval B1-R1-F2).
 */
export async function fetchReservedByWorkOrder(
    tx: Pick<Prisma.TransactionClient, "$queryRaw">,
    workOrderIds: readonly number[],
    excludePoId?: string,
): Promise<Map<number, Prisma.Decimal>> {
    if (workOrderIds.length === 0) return new Map();
    const ids = [...new Set(workOrderIds)];
    const rows = await tx.$queryRaw<ReservedRow[]>(Prisma.sql`
        SELECT a.work_order_id, COALESCE(SUM(a.allocated_qty - a.cancelled_qty), 0) AS total
        FROM "po_work_order_allocations" a
        JOIN "purchase_order_items" poi ON poi.id = a.po_item_id
        JOIN "purchase_orders" po ON po.id = poi.po_id
        WHERE a.work_order_id IN (${Prisma.join(ids)})
          AND po.status <> 'CANCELLED'
          ${excludePoId ? Prisma.sql`AND poi.po_id <> ${excludePoId}` : Prisma.sql``}
        GROUP BY a.work_order_id
    `);
    return new Map(rows.map((row) => [row.work_order_id, row.total]));
}
