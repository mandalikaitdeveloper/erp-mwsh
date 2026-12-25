import { Prisma } from "@prisma/client";

export const MAX_CANDIDATES = 500; // ponytail: fixed capacity of the shown legacy rows; add pagination when a single bucket can exceed one selection view.

export type CandidateBucket = { isFragrance: boolean; source: "LOCAL" | "IMPORT" | null };

/** The item of `itemRef` has a preferred active supplier in the bucket (BR5). The list scans and the totals scan share it. */
export const preferredSupplierInBucket = (itemRef: Prisma.Sql, bucket: CandidateBucket): Prisma.Sql => Prisma.sql`
      EXISTS (
        SELECT 1 FROM "item_suppliers" sm JOIN "suppliers" s ON s.id = sm.supplier_id
        WHERE sm.item_id = ${itemRef} AND sm.is_preferred = true AND s.deleted_at IS NULL
          AND s.is_fragrance = ${bucket.isFragrance} ${bucket.source === null ? Prisma.empty : Prisma.sql`AND s.source = ${bucket.source}::"SupplierSource"`}
      )`;

/** What decides the unit of an open Work Order (`unitsOfWorkOrders`). */
export type OpenWorkOrderRef = { id: number; rm_id: string | null; item_id: string | null; month: number; year: number; source: "GENERAL" | "PRODEV" | "DISCONTINUE"; prodev_projection_id: string | null };

/**
 * The open Work Orders of a bucket and month before their unit is known, in list order (BR4: `item_id` set, any source:
 * General, Prodev (S9a BR12), or Discontinue (S9b BR11); the join to `items` leaves out every old `rm_id` Work Order, so those
 * are never candidates; DRAFT or APPROVED; preferred item supplier in the bucket (BR5); quantity left after the PO allocations).
 * There is no row limit here: the flow and the closing of the unit decide which Work Orders may be shown (BR21, BR27), so the
 * limit of MAX_CANDIDATES applies to the Work Orders that pass that filter, never to the ones that do not (L1-R1-F6). One
 * query, a few narrow columns per Work Order. The list and the approvers read share it, so the approver boxes always match
 * the shown rows (BR15).
 */
export const findOpenWorkOrderRefs = (
    db: Prisma.TransactionClient,
    bucket: CandidateBucket,
    month: number,
    year: number,
    excludeIds: readonly number[] = [],
): Promise<OpenWorkOrderRef[]> => db.$queryRaw<OpenWorkOrderRef[]>(Prisma.sql`
    SELECT wo.id, wo.rm_id, wo.item_id, wo.month, wo.year, wo.source::text AS source, wo.prodev_projection_id FROM "rm_work_orders" wo
    JOIN "items" item ON item.id = wo.item_id AND item.deleted_at IS NULL
    WHERE wo.month = ${month} AND wo.year = ${year} AND wo.status IN ('DRAFT', 'APPROVED')
      AND ${preferredSupplierInBucket(Prisma.sql`wo.item_id`, bucket)}
      AND wo.quantity > COALESCE((
        SELECT SUM(a.allocated_qty - a.cancelled_qty)
        FROM "po_work_order_allocations" a
        JOIN "purchase_order_items" poi ON poi.id = a.po_item_id
        JOIN "purchase_orders" po ON po.id = poi.po_id
        WHERE a.work_order_id = wo.id AND po.status <> 'CANCELLED'
      ), 0)
      ${excludeIds.length === 0 ? Prisma.empty : Prisma.sql`AND wo.id <> ALL(${[...excludeIds]}::int[])`}
    ORDER BY item.name ASC, item.sku ASC, wo.id ASC
  `);
