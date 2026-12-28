import { Prisma } from "@prisma/client";
import { KERTAS_TESTER_SKU_PREFIXES } from "@erp/shared/forecast/rm/planning-constants";
import type { RmPlanningGroupDTO } from "@erp/shared/forecast/rm/rm-planning.schema";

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
 * - PRODEV: the unit is the one of its Projection; a Prodev row with no Projection is in no unit (`includeUnitless`).
 * - GENERAL: the unit is the planning group of the item. TESTER wins by the SKU prefix (`isTesterItem`). Otherwise the item has exactly one
 *   preferred supplier (the unique index `item_suppliers_one_preferred_per_item`) and `preferredSupplierInBucket` holds, so the group is the one of
 *   the bucket (`resolvePlanningGroup`). The category fallback applies only to an item with no preferred supplier, which the bucket excludes.
 * `includeUnitless` also admits a WO that is in no unit (a Prodev row with no Projection): the old rules keep it (BR30). A new-flow unit has no
 * legacy row, so it never matches. `candidates.legacy-scope.test.ts` proves this fragment against the code rule for every shape.
 */
const inLegacyUnitSql = (bucket: CandidateBucket, options: { includeUnitless: boolean }): Prisma.Sql => Prisma.sql`(
      (wo.source = 'DISCONTINUE' AND EXISTS (
        SELECT 1 FROM "recommendation_legacy_units" l WHERE l.scope = 'DISCONTINUE' AND l.month = wo.month AND l.year = wo.year))
      OR (wo.source = 'PRODEV' AND (${options.includeUnitless ? Prisma.sql`wo.prodev_projection_id IS NULL OR` : Prisma.empty} EXISTS (
        SELECT 1 FROM "recommendation_legacy_units" l
        WHERE l.scope = 'PRODEV' AND l.prodev_projection_id = wo.prodev_projection_id AND l.month = wo.month AND l.year = wo.year)))
      OR (wo.source = 'GENERAL' AND EXISTS (
        SELECT 1 FROM "recommendation_legacy_units" l
        WHERE l.scope = 'RM_GROUP' AND l.month = wo.month AND l.year = wo.year AND l.planning_group::text = ${generalGroupSql(bucket)}))
    )`;

/** The planning group (as text) of the General WO of `item`, for an item with its one preferred supplier in `bucket`: TESTER by the SKU prefix, else the group of the bucket. */
const generalGroupSql = (bucket: CandidateBucket): Prisma.Sql => Prisma.sql`(CASE
            WHEN (item.type = 'FG' AND item.plan_purchase AND LEFT(item.sku, ${KERTAS_TESTER_SKU_PREFIXES.FG.length}) = ${KERTAS_TESTER_SKU_PREFIXES.FG})
              OR (item.type <> 'FG' AND LEFT(item.sku, ${KERTAS_TESTER_SKU_PREFIXES.RM.length}) = ${KERTAS_TESTER_SKU_PREFIXES.RM}) THEN 'TESTER'
            ELSE ${bucketGroupOf(bucket)}::text END)`;

/**
 * The item Work Orders of a bucket and month (BR4, BR5), before the unit rule. Item Work Orders only: the join to `items` leaves out every
 * old `rm_id` row. `quantityLeft` keeps the Work Orders that still have quantity after the PO allocations (the rows of the list). Without it
 * the query names every Work Order of the bucket, open or not: that is the membership of a unit, which can span categories (R5-F1).
 */
const bucketWorkOrdersSql = (bucket: CandidateBucket, month: number, year: number, options: { quantityLeft: boolean }): Prisma.Sql => Prisma.sql`
    FROM "rm_work_orders" wo
    JOIN "items" item ON item.id = wo.item_id AND item.deleted_at IS NULL
    WHERE wo.month = ${month} AND wo.year = ${year} AND wo.status IN ('DRAFT', 'APPROVED')
      AND ${preferredSupplierInBucket(Prisma.sql`wo.item_id`, bucket)}
      ${options.quantityLeft ? Prisma.sql`AND wo.quantity > COALESCE((
        SELECT SUM(a.allocated_qty - a.cancelled_qty)
        FROM "po_work_order_allocations" a
        JOIN "purchase_order_items" poi ON poi.id = a.po_item_id
        JOIN "purchase_orders" po ON po.id = poi.po_id
        WHERE a.work_order_id = wo.id AND po.status <> 'CANCELLED'
      ), 0)` : Prisma.empty}`;

/** Where the open Work Orders are read: a bucket and one month. */
export type OpenWorkOrderScope = { bucket: CandidateBucket; month: number; year: number };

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
    scope: OpenWorkOrderScope,
    page: { offset: number; excludeIds?: readonly number[] },
): Promise<number[]> => {
    const excludeIds = page.excludeIds ?? [];
    const rows = await db.$queryRaw<Array<{ id: number }>>(Prisma.sql`
    SELECT wo.id ${bucketWorkOrdersSql(scope.bucket, scope.month, scope.year, { quantityLeft: true })}
      AND ${inLegacyUnitSql(scope.bucket, { includeUnitless: true })}
      ${excludeIds.length === 0 ? Prisma.empty : Prisma.sql`AND wo.id <> ALL(${[...excludeIds]}::int[])`}
    ORDER BY item.name ASC, item.sku ASC, wo.id ASC
    LIMIT ${MAX_CANDIDATES} OFFSET ${page.offset}
  `);
    return rows.map((row) => row.id);
};

/** The identity of a unit as the SQL names it: the shape of `SignOffUnit` without the period. The caller adds the period. */
export type LegacyUnitIdentity =
    | { scope: "RM_GROUP"; group: RmPlanningGroupDTO }
    | { scope: "PRODEV"; projectionId: string }
    | { scope: "DISCONTINUE" };

/**
 * The legacy units of the bucket and month, one row per unit, whatever the number of Work Orders (R3-F1). It names the candidates for the
 * unit entries and for the 403; whether a unit is finished is decided by the unit content, never by a row filter (`resolveUnitFlows`, R3-F2).
 * A unit belongs to the bucket when
 * - it is the main RM group of the bucket (FFO, FP Local, FP Import: BR20) and has a legacy row: its content decides, so a WO that has no
 *   preferred supplier (it is in the group by its category) still keeps the unit open (R4-F1); or
 * - a Work Order of the bucket is in the unit, open or not (Prodev, Discontinue, and TESTER units span categories): a fully allocated Local
 *   WO and an open Import WO in one Discontinue unit keep that unit in the Local read, because the unit is open by its content (R5-F1).
 */
export const findLegacyUnitsWithOpenWorkOrders = async (db: Prisma.TransactionClient, scope: OpenWorkOrderScope): Promise<LegacyUnitIdentity[]> => {
    const rows = await db.$queryRaw<Array<{ source: "GENERAL" | "PRODEV" | "DISCONTINUE"; prodev_projection_id: string | null; planning_group: string | null }>>(Prisma.sql`
    SELECT DISTINCT wo.source::text AS source, wo.prodev_projection_id,
      CASE WHEN wo.source = 'GENERAL' THEN ${generalGroupSql(scope.bucket)} END AS planning_group
    ${bucketWorkOrdersSql(scope.bucket, scope.month, scope.year, { quantityLeft: false })}
      AND ${inLegacyUnitSql(scope.bucket, { includeUnitless: false })}
    UNION
    SELECT 'GENERAL'::text AS source, NULL::text AS prodev_projection_id, l.planning_group::text AS planning_group
    FROM "recommendation_legacy_units" l
    WHERE l.scope = 'RM_GROUP' AND l.month = ${scope.month} AND l.year = ${scope.year} AND l.planning_group::text = ${bucketGroupOf(scope.bucket)}::text
  `);
    return rows.flatMap((row): LegacyUnitIdentity[] => {
        if (row.source === "DISCONTINUE") return [{ scope: "DISCONTINUE" }];
        if (row.source === "PRODEV") return row.prodev_projection_id ? [{ scope: "PRODEV", projectionId: row.prodev_projection_id }] : [];
        return row.planning_group ? [{ scope: "RM_GROUP", group: row.planning_group as RmPlanningGroupDTO }] : [];
    });
};
