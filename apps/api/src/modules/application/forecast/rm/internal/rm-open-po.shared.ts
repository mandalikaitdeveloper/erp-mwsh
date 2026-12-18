import { Prisma } from "@prisma/client";
import { itemUnitQuantitySql, supplierCoverageCtes, uncountedReceiptsCte } from "../../../../../lib/purchase-coverage/coverage.js";
import type { ForecastRmReadDb } from "./rm-forecast.db.shared.js";

type OpenPoAggregateRow = {
    rm_id: string;
    open_po_quantity: Prisma.Decimal;
};

export const OPEN_PO_STATUS = Prisma.sql`po.status IN ('ORDERED', 'PARTIALLY_RECEIVED')`;

// Open PO uses the Purchase supplier coverage (receipts, count corrections, legacy missing) on scoped_items.
export const OPEN_PO_COVERAGE = supplierCoverageCtes(Prisma.raw("scoped_items"));

// BR6 (note N3): the forecast Open PO of a PO item is its coverage open quantity less the received, uncounted quantity.
// A reader adds OPEN_PO_UNCOUNTED to its CTE chain and `LEFT JOIN uncounted_receipts ur ON ur.po_item_id = <item id>`.
export const OPEN_PO_UNCOUNTED = uncountedReceiptsCte(Prisma.raw("scoped_items"));
export const FORECAST_OPEN_QTY = Prisma.sql`GREATEST(sc.open_qty - COALESCE(ur.uncounted_received_qty, 0), 0)`;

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
        ${OPEN_PO_COVERAGE},
        ${OPEN_PO_UNCOUNTED}
        SELECT
            si.rm_id,
            COALESCE(SUM(${FORECAST_OPEN_QTY}), 0) AS open_po_quantity
        FROM scoped_items si
        JOIN supplier_coverage sc ON sc.po_item_id = si.id
        LEFT JOIN uncounted_receipts ur ON ur.po_item_id = si.id
        GROUP BY si.rm_id
    `);

    return new Map(
        rows.map((row) => [row.rm_id, Number(row.open_po_quantity)]),
    );
};

type ItemOpenPoAggregateRow = {
    item_id: string;
    open_po_quantity: Prisma.Decimal;
};

/**
 * Total outstanding open PO per item in the item unit, with no period filter (BR17). The open quantity of a line
 * follows the RM rules (status, coverage, uncounted receipts) in the line unit; the sum takes it in the item unit
 * through the line factor frozen at save (BR8). An old RM line has no `item_id` and never matches.
 */
export const fetchItemOpenPoQuantityMap = async (
    db: Pick<ForecastRmReadDb, "$queryRaw">,
    itemIds: string[],
): Promise<Map<string, number>> => {
    if (itemIds.length === 0) return new Map();

    const rows = await db.$queryRaw<ItemOpenPoAggregateRow[]>(Prisma.sql`
        WITH scoped_items AS (
            SELECT poi.id, poi.item_id, poi.ordered_qty, poi.cancelled_qty, poi.item_unit_ratio_n, poi.item_unit_ratio_d
            FROM purchase_order_items poi
            JOIN purchase_orders po ON po.id = poi.po_id
            WHERE poi.item_id = ANY(${itemIds}::text[])
              AND ${OPEN_PO_STATUS}
        ),
        ${OPEN_PO_COVERAGE},
        ${OPEN_PO_UNCOUNTED}
        SELECT
            si.item_id,
            COALESCE(SUM(${itemUnitQuantitySql(FORECAST_OPEN_QTY, Prisma.raw("si"))}), 0) AS open_po_quantity
        FROM scoped_items si
        JOIN supplier_coverage sc ON sc.po_item_id = si.id
        LEFT JOIN uncounted_receipts ur ON ur.po_item_id = si.id
        GROUP BY si.item_id
    `);

    return new Map(rows.map((row) => [row.item_id, Number(row.open_po_quantity)]));
};

/**
 * Prodev part of the General supply per item (S9a BR13, note N3). For each item PO line `L` of an item that has a
 * Prodev allocation: counted(L) = the open quantity the Open PO read counts for L (same status set) + the
 * received quantity of L, in the item unit (the line quantity × the frozen line factor, as the Open PO read; an
 * allocation is in the item unit). Active allocations of L (General and Prodev, `created_at` then `id`) take counted(L)
 * in order, each up to its active quantity: share(a) = LEAST(active, GREATEST(counted − Σ earlier active, 0)).
 * - RESERVATION: Σ share(a) of Prodev Work Orders of OPEN Projections.
 * - FINISHED, per Work Order period: max(0, approved quantity − Σ share(a)) of APPROVED Work Orders of
 *   FINISHED Projections; the caller keeps the periods up to the horizon end.
 * Each allocation counts once. Only Work Orders with `item_id` count: an old `rm_id` row never does (BR1).
 * One statement for all item ids of a page.
 */
export const prodevSupplySql = (itemIds: string[]): Prisma.Sql => Prisma.sql`
    WITH prodev_lines AS (
        SELECT DISTINCT a.po_item_id
        FROM po_work_order_allocations a
        JOIN rm_work_orders wo ON wo.id = a.work_order_id
        WHERE wo.item_id = ANY(${itemIds}::text[]) AND wo.prodev_projection_id IS NOT NULL
    ),
    scoped_items AS (
        SELECT poi.id, poi.ordered_qty, poi.cancelled_qty, poi.item_unit_ratio_n, poi.item_unit_ratio_d, po.status AS po_status
        FROM purchase_order_items poi
        JOIN purchase_orders po ON po.id = poi.po_id
        WHERE poi.id IN (SELECT po_item_id FROM prodev_lines) AND poi.item_id IS NOT NULL
    ),
    ${OPEN_PO_COVERAGE},
    counted AS (
        SELECT si.id AS po_item_id,
            ${itemUnitQuantitySql(
                Prisma.sql`CASE WHEN si.po_status IN ('ORDERED', 'PARTIALLY_RECEIVED') THEN sc.open_qty ELSE 0 END
                    + GREATEST(sc.supplier_received_qty, 0)`,
                Prisma.raw("si"),
            )} AS counted_qty
        FROM scoped_items si
        JOIN supplier_coverage sc ON sc.po_item_id = si.id
    ),
    line_allocations AS (
        SELECT a.work_order_id, a.po_item_id, a.allocated_qty - a.cancelled_qty AS active_qty, c.counted_qty,
            COALESCE(SUM(a.allocated_qty - a.cancelled_qty) OVER (
                PARTITION BY a.po_item_id ORDER BY a.created_at, a.id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
            ), 0) AS earlier_qty
        FROM po_work_order_allocations a
        JOIN counted c ON c.po_item_id = a.po_item_id
        WHERE a.allocated_qty - a.cancelled_qty > 0
    ),
    shares AS (
        SELECT work_order_id, LEAST(active_qty, GREATEST(counted_qty - earlier_qty, 0)) AS share_qty
        FROM line_allocations
    )
    SELECT wo.item_id, 'RESERVATION'::text AS kind, 0::int AS year, 0::int AS month, SUM(s.share_qty) AS quantity
    FROM shares s
    JOIN rm_work_orders wo ON wo.id = s.work_order_id
    JOIN prodev_projections p ON p.id = wo.prodev_projection_id AND p.status = 'OPEN'
    WHERE wo.item_id = ANY(${itemIds}::text[])
    GROUP BY wo.item_id
    UNION ALL
    SELECT wo.item_id, 'FINISHED'::text AS kind, wo.year::int AS year, wo.month::int AS month,
        SUM(GREATEST(wo.quantity - COALESCE(w.shared_qty, 0), 0)) AS quantity
    FROM rm_work_orders wo
    JOIN prodev_projections p ON p.id = wo.prodev_projection_id AND p.status = 'FINISHED'
    LEFT JOIN (SELECT work_order_id, SUM(share_qty) AS shared_qty FROM shares GROUP BY work_order_id) w ON w.work_order_id = wo.id
    WHERE wo.item_id = ANY(${itemIds}::text[]) AND wo.status = 'APPROVED'
    GROUP BY wo.item_id, wo.year, wo.month`;

export type ProdevItemSupply = { reservation: number; finished: Array<{ year: number; month: number; quantity: number }> };

type ProdevSupplyRow = { item_id: string; kind: "RESERVATION" | "FINISHED"; year: number; month: number; quantity: Prisma.Decimal };

/** Reservation and finished supply per item for one page (N3). An item without a Prodev Work Order has no entry. */
export const fetchProdevSupplyMap = async (
    db: ForecastRmReadDb,
    itemIds: string[],
): Promise<Map<string, ProdevItemSupply>> => {
    const result = new Map<string, ProdevItemSupply>();
    if (itemIds.length === 0) return result;
    const rows = await db.$queryRaw<ProdevSupplyRow[]>(prodevSupplySql(itemIds));
    for (const row of rows) {
        const entry = result.get(row.item_id) ?? { reservation: 0, finished: [] };
        if (row.kind === "RESERVATION") entry.reservation = Number(row.quantity);
        else entry.finished.push({ year: row.year, month: row.month, quantity: Number(row.quantity) });
        result.set(row.item_id, entry);
    }
    return result;
};

export type ProdevSupplyAdjustment = {
    /** Reservation of OPEN Projections; shown as "Cadangan Prodev". */
    reservation: number;
    /** `finished supply − reservation`, clamped so that `base + adjustment` is never below 0. */
    adjustment: number;
};

/**
 * General supply = stock + "Di QC" + Open PO − reservation + finished supply (BR8, BR16). `base` is the sum of the
 * first three. Finished supply counts the Work Order periods up to the last month of the horizon that starts at `anchor`.
 */
export const prodevSupplyAdjustment = (
    supply: ProdevItemSupply | undefined,
    anchor: { month: number; year: number },
    horizon: number,
    base: Prisma.Decimal.Value,
): ProdevSupplyAdjustment => {
    if (!supply) return { reservation: 0, adjustment: 0 };
    const endIndex = anchor.year * 12 + (anchor.month - 1) + Math.max(horizon, 1) - 1;
    const finished = supply.finished
        .filter((row) => row.year * 12 + (row.month - 1) <= endIndex)
        .reduce((total, row) => total.add(row.quantity), new Prisma.Decimal(0));
    const floor = Prisma.Decimal.max(new Prisma.Decimal(base), 0).neg();
    const adjustment = Prisma.Decimal.max(finished.sub(supply.reservation), floor);
    return { reservation: supply.reservation, adjustment: adjustment.toNumber() };
};
