import { Prisma } from "@prisma/client";
import { KERTAS_TESTER_SKU_PREFIXES } from "@erp/shared/forecast/rm/planning-constants";

export const MAX_CANDIDATES = 500; // ponytail: fixed capacity of the shown legacy rows; add pagination when a single bucket can exceed one selection view.

export type CandidateBucket = { isFragrance: boolean; source: "LOCAL" | "IMPORT" | null };

/** The item of `itemRef` has a preferred active supplier in the bucket (BR5). The list scans and the totals scan share it. */
export const preferredSupplierInBucket = (itemRef: Prisma.Sql, bucket: CandidateBucket): Prisma.Sql => Prisma.sql`
      EXISTS (
        SELECT 1 FROM "item_suppliers" sm JOIN "suppliers" s ON s.id = sm.supplier_id
        WHERE sm.item_id = ${itemRef} AND sm.is_preferred = true AND s.deleted_at IS NULL
          AND s.is_fragrance = ${bucket.isFragrance} ${bucket.source === null ? Prisma.empty : Prisma.sql`AND s.source = ${bucket.source}::"SupplierSource"`}
      )`;

/** The planning group of a General WO whose item has its one preferred supplier in `bucket` (`resolvePlanningGroup`: fragrance, import, local). */
const bucketGroupOf = (bucket: CandidateBucket): "FFO" | "FP_IMPORT" | "FP_LOCAL" =>
    bucket.isFragrance ? "FFO" : bucket.source === "IMPORT" ? "FP_IMPORT" : "FP_LOCAL";

/**
 * The unit rule of the code (`unitsOfWorkOrders` and `findLegacyUnitKeys`) in SQL, for the Work Orders of one bucket: the Work Order is
 * in a legacy unit (L1-R2-F4, BR21, BR27). `item` is the joined `items` row of `wo`.
 * - DISCONTINUE: the unit is the Discontinue unit of the month.
 * - PRODEV: the unit is the one of its Projection; a Prodev row with no Projection is in no unit (`withoutUnit`).
 * - GENERAL: the unit is the planning group of the item. TESTER wins by the SKU prefix (`isTesterItem`). Otherwise the item has exactly one
 *   preferred supplier (the unique index `item_suppliers_one_preferred_per_item`) and `preferredSupplierInBucket` holds, so the group is the one of
 *   the bucket (`resolvePlanningGroup`). The category fallback applies only to an item with no preferred supplier, which the bucket excludes.
 * `withoutUnit` also admits a WO that is in no unit: the old rules keep it (BR30). A new-flow unit has no legacy row, so it never matches.
 * `candidates.legacy-scope.test.ts` proves this fragment against the code rule for every shape.
 */
const inLegacyUnitSql = (bucket: CandidateBucket, withoutUnit: boolean): Prisma.Sql => Prisma.sql`(
      (wo.source = 'DISCONTINUE' AND EXISTS (
        SELECT 1 FROM "recommendation_legacy_units" l WHERE l.scope = 'DISCONTINUE' AND l.month = wo.month AND l.year = wo.year))
      OR (wo.source = 'PRODEV' AND (${withoutUnit ? Prisma.sql`wo.prodev_projection_id IS NULL OR` : Prisma.empty} EXISTS (
        SELECT 1 FROM "recommendation_legacy_units" l
        WHERE l.scope = 'PRODEV' AND l.prodev_projection_id = wo.prodev_projection_id AND l.month = wo.month AND l.year = wo.year)))
      OR (wo.source = 'GENERAL' AND EXISTS (
        SELECT 1 FROM "recommendation_legacy_units" l
        WHERE l.scope = 'RM_GROUP' AND l.month = wo.month AND l.year = wo.year
          AND l.planning_group::text = (CASE
            WHEN (item.type = 'FG' AND item.plan_purchase AND LEFT(item.sku, ${KERTAS_TESTER_SKU_PREFIXES.FG.length}) = ${KERTAS_TESTER_SKU_PREFIXES.FG})
              OR (item.type <> 'FG' AND LEFT(item.sku, ${KERTAS_TESTER_SKU_PREFIXES.RM.length}) = ${KERTAS_TESTER_SKU_PREFIXES.RM}) THEN 'TESTER'
            ELSE ${bucketGroupOf(bucket)}::text END)))
    )`;

/** The open item Work Orders of a bucket and month (BR4, BR5), before the unit rule. Item Work Orders only: the join to `items` leaves out every old `rm_id` row. */
const openWorkOrdersSql = (bucket: CandidateBucket, month: number, year: number): Prisma.Sql => Prisma.sql`
    FROM "rm_work_orders" wo
    JOIN "items" item ON item.id = wo.item_id AND item.deleted_at IS NULL
    WHERE wo.month = ${month} AND wo.year = ${year} AND wo.status IN ('DRAFT', 'APPROVED')
      AND ${preferredSupplierInBucket(Prisma.sql`wo.item_id`, bucket)}
      AND wo.quantity > COALESCE((
        SELECT SUM(a.allocated_qty - a.cancelled_qty)
        FROM "po_work_order_allocations" a
        JOIN "purchase_order_items" poi ON poi.id = a.po_item_id
        JOIN "purchase_orders" po ON po.id = poi.po_id
        WHERE a.work_order_id = wo.id AND po.status <> 'CANCELLED'
      ), 0)`;

/**
 * One page of the ids of the open Work Orders that the legacy list and the approvers read may show, in list order (BR4: `item_id`
 * set, any source: General, Prodev (S9a BR12), Discontinue (S9b BR11); DRAFT or APPROVED; preferred item supplier in the bucket (BR5);
 * quantity left after the PO allocations). The unit rule runs here, before the page limit (L1-R2-F4, BR21, BR27): a Work Order of a
 * unit of the new flow, however many there are, never takes a place of the page. Only a Work Order in no unit or in a legacy unit stays.
 * The list and the approvers read share it, so the approver boxes always match the shown rows (BR15). `excludeIds` are Work Orders
 * that another read owns (the totals of the new flow).
 */
export const findEligibleOpenWorkOrderIds = async (
    db: Prisma.TransactionClient,
    bucket: CandidateBucket,
    month: number,
    year: number,
    offset: number,
    excludeIds: readonly number[] = [],
): Promise<number[]> => {
    const rows = await db.$queryRaw<Array<{ id: number }>>(Prisma.sql`
    SELECT wo.id ${openWorkOrdersSql(bucket, month, year)}
      AND ${inLegacyUnitSql(bucket, true)}
      ${excludeIds.length === 0 ? Prisma.empty : Prisma.sql`AND wo.id <> ALL(${[...excludeIds]}::int[])`}
    ORDER BY item.name ASC, item.sku ASC, wo.id ASC
    LIMIT ${MAX_CANDIDATES} OFFSET ${offset}
  `);
    return rows.map((row) => row.id);
};

/**
 * True when an unfinished legacy unit has an open Work Order in the bucket and month (AC28d). A legacy unit with an open Work Order
 * has quantity left, so it is not finished. This decides the 403 of a token with only old candidate keys: one existence query, never
 * a scan.
 */
export const existsLegacyOpenWorkOrder = async (db: Prisma.TransactionClient, bucket: CandidateBucket, month: number, year: number): Promise<boolean> => {
    const [row] = await db.$queryRaw<Array<{ found: boolean }>>(Prisma.sql`
    SELECT EXISTS (SELECT 1 ${openWorkOrdersSql(bucket, month, year)} AND ${inLegacyUnitSql(bucket, false)}) AS found
  `);
    return row?.found === true;
};
