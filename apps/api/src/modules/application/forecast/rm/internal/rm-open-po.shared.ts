import { Prisma } from "@prisma/client";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import { itemUnitQuantitySql, supplierCoverageCtes, uncountedReceiptsCte } from "../../../../../lib/purchase-coverage/coverage.js";
import type { ForecastRmReadDb } from "./rm-forecast.db.shared.js";
import { monthDate, shiftMonth } from "../../internal/forecast.period.utils.js";
import { generalWorkOrderSql } from "./rm-work-order-source.shared.js";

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

// S12e (release BR23): the Open PO window of `main` (`forecast/rm/internal/rm-forecast.read.shared.ts:60-62` on `main`).
const OPEN_PO_HISTORY_MONTHS = 24;
const OPEN_PO_HORIZON_MONTHS = 12;

const windowBounds = (anchorYear: number, anchorMonth: number) => {
    const floor = shiftMonth(anchorYear, anchorMonth, -OPEN_PO_HISTORY_MONTHS);
    const ceiling = shiftMonth(anchorYear, anchorMonth, OPEN_PO_HORIZON_MONTHS);
    return { floor, ceiling, floorDate: monthDate(floor.year, floor.month), ceilingDate: monthDate(ceiling.year, ceiling.month) };
};

type ItemOpenPoMonthlyRow = { item_id: string; year: number; month: number; open_po_quantity: Prisma.Decimal };
export type ItemOpenPoMonthly = Array<{ year: number; month: number; quantity: number }>;

/**
 * S12e BR23: open quantity per item and `po_date` month in the Open PO window, as `fetchOpenPoMonthlyMap` of `main`, on item
 * PO lines, summed in the item unit through the frozen line factor (BR8). One statement for all items of a page (D09).
 */
export const fetchItemOpenPoMonthlyMap = async (
    db: Pick<ForecastRmReadDb, "$queryRaw">,
    itemIds: string[],
    anchorYear: number,
    anchorMonth: number,
): Promise<Map<string, ItemOpenPoMonthly>> => {
    if (itemIds.length === 0) return new Map();
    const { floorDate, ceilingDate } = windowBounds(anchorYear, anchorMonth);
    const rows = await db.$queryRaw<ItemOpenPoMonthlyRow[]>(Prisma.sql`
        WITH scoped_items AS (
            SELECT poi.id, poi.item_id, poi.ordered_qty, poi.cancelled_qty, poi.item_unit_ratio_n, poi.item_unit_ratio_d,
                   EXTRACT(YEAR FROM po.po_date)::int AS po_year,
                   EXTRACT(MONTH FROM po.po_date)::int AS po_month
            FROM purchase_order_items poi
            JOIN purchase_orders po ON po.id = poi.po_id
            WHERE poi.item_id = ANY(${itemIds}::text[])
              AND ${OPEN_PO_STATUS}
              AND po.po_date >= ${floorDate}
              AND po.po_date < ${ceilingDate}
        ),
        ${OPEN_PO_COVERAGE},
        ${OPEN_PO_UNCOUNTED},
        monthly AS (
            SELECT si.item_id, si.po_year AS year, si.po_month AS month,
                   COALESCE(SUM(${itemUnitQuantitySql(FORECAST_OPEN_QTY, Prisma.raw("si"))}), 0) AS open_po_quantity
            FROM scoped_items si
            JOIN supplier_coverage sc ON sc.po_item_id = si.id
            LEFT JOIN uncounted_receipts ur ON ur.po_item_id = si.id
            GROUP BY si.item_id, si.po_year, si.po_month
        )
        SELECT monthly.item_id, monthly.year, monthly.month, monthly.open_po_quantity
        FROM monthly
        WHERE monthly.open_po_quantity > 0
        ORDER BY monthly.item_id, monthly.year, monthly.month
    `);
    const result = new Map<string, ItemOpenPoMonthly>();
    for (const row of rows) {
        const bucket = result.get(row.item_id) ?? [];
        bucket.push({ year: Number(row.year), month: Number(row.month), quantity: Number(row.open_po_quantity) });
        result.set(row.item_id, bucket);
    }
    return result;
};

type ItemWorkOrderPoGapRow = { item_id: string; year: number; month: number; work_order_quantity: Prisma.Decimal; po_quantity: Prisma.Decimal };
export type ItemWorkOrderPoGaps = Array<{ year: number; month: number; work_order_quantity: number; po_quantity: number }>;

/**
 * S12e BR23: approved GENERAL Work Order months of an item in the Open PO window whose allocated PO quantity (ORDERED,
 * PARTIALLY_RECEIVED, RECEIVED, minus cancelled) is above 0 and differs from the Work Order quantity, as
 * `fetchWorkOrderPoGapMap` of `main`. Allocations and Work Orders are in the item unit. One statement (D09).
 */
export const fetchItemWorkOrderPoGapMap = async (
    db: Pick<ForecastRmReadDb, "$queryRaw">,
    itemIds: string[],
    anchorYear: number,
    anchorMonth: number,
): Promise<Map<string, ItemWorkOrderPoGaps>> => {
    if (itemIds.length === 0) return new Map();
    const { floor, ceiling } = windowBounds(anchorYear, anchorMonth);
    const floorKey = floor.year * 12 + floor.month;
    const ceilingKey = ceiling.year * 12 + ceiling.month;
    const rows = await db.$queryRaw<ItemWorkOrderPoGapRow[]>(Prisma.sql`
        SELECT wo.item_id, wo.year::int AS year, wo.month::int AS month, wo.quantity AS work_order_quantity,
               SUM(a.allocated_qty - a.cancelled_qty) AS po_quantity
        FROM rm_work_orders wo
        JOIN po_work_order_allocations a ON a.work_order_id = wo.id
        JOIN purchase_order_items poi ON poi.id = a.po_item_id
        JOIN purchase_orders po ON po.id = poi.po_id
        WHERE wo.item_id = ANY(${itemIds}::text[])
          AND wo.status = 'APPROVED'
          AND ${generalWorkOrderSql("wo")}
          AND wo.year * 12 + wo.month >= ${floorKey}
          AND wo.year * 12 + wo.month < ${ceilingKey}
          AND po.status IN ('ORDERED', 'PARTIALLY_RECEIVED', 'RECEIVED')
        GROUP BY wo.id
        HAVING SUM(a.allocated_qty - a.cancelled_qty) > 0
           AND SUM(a.allocated_qty - a.cancelled_qty) <> wo.quantity
        ORDER BY wo.item_id, wo.year, wo.month
    `);
    const result = new Map<string, ItemWorkOrderPoGaps>();
    for (const row of rows) {
        const bucket = result.get(row.item_id) ?? [];
        bucket.push({ year: Number(row.year), month: Number(row.month), work_order_quantity: Number(row.work_order_quantity), po_quantity: Number(row.po_quantity) });
        result.set(row.item_id, bucket);
    }
    return result;
};

/**
 * PU2 BR25: approved GENERAL Work Order months of an item before the current business month (Asia/Jakarta), from the
 * floor of the Open PO window, whose ordered quantity is below the Work Order quantity. The ordered quantity is the sum of
 * (allocated − cancelled) on a PO with status ORDERED, PARTIALLY_RECEIVED, or RECEIVED; a DRAFT, PENDING_APPROVAL, or
 * CANCELLED PO counts 0. Oldest first, at most 24 entries (the newest 24 when more). A derived read: it writes nothing
 * (BR27). One statement for all items of a page (D09).
 */
export const fetchItemWorkOrderUnboughtMap = async (
    db: Pick<ForecastRmReadDb, "$queryRaw">,
    itemIds: string[],
    anchorYear: number,
    anchorMonth: number,
    now: Date = new Date(),
): Promise<Map<string, ItemWorkOrderPoGaps>> => {
    if (itemIds.length === 0) return new Map();
    const { floor } = windowBounds(anchorYear, anchorMonth);
    const floorKey = floor.year * 12 + floor.month;
    const [currentYear, currentMonth] = currentPeriodMonth(now).split("-").map(Number) as [number, number];
    const currentKey = currentYear * 12 + currentMonth;
    const rows = await db.$queryRaw<ItemWorkOrderPoGapRow[]>(Prisma.sql`
        SELECT wo.item_id, wo.year::int AS year, wo.month::int AS month, wo.quantity AS work_order_quantity,
               COALESCE(SUM(a.allocated_qty - a.cancelled_qty) FILTER (
                   WHERE po.status IN ('ORDERED', 'PARTIALLY_RECEIVED', 'RECEIVED')
               ), 0) AS po_quantity
        FROM rm_work_orders wo
        LEFT JOIN po_work_order_allocations a ON a.work_order_id = wo.id
        LEFT JOIN purchase_order_items poi ON poi.id = a.po_item_id
        LEFT JOIN purchase_orders po ON po.id = poi.po_id
        WHERE wo.item_id = ANY(${itemIds}::text[])
          AND wo.status = 'APPROVED'
          AND ${generalWorkOrderSql("wo")}
          AND wo.year * 12 + wo.month >= ${floorKey}
          AND wo.year * 12 + wo.month < ${currentKey}
        GROUP BY wo.id
        HAVING COALESCE(SUM(a.allocated_qty - a.cancelled_qty) FILTER (
                   WHERE po.status IN ('ORDERED', 'PARTIALLY_RECEIVED', 'RECEIVED')
               ), 0) < wo.quantity
        ORDER BY wo.item_id, wo.year, wo.month
    `);
    const result = new Map<string, ItemWorkOrderPoGaps>();
    for (const row of rows) {
        const bucket = result.get(row.item_id) ?? [];
        bucket.push({ year: Number(row.year), month: Number(row.month), work_order_quantity: Number(row.work_order_quantity), po_quantity: Number(row.po_quantity) });
        result.set(row.item_id, bucket);
    }
    for (const [itemId, bucket] of result) if (bucket.length > OPEN_PO_HISTORY_MONTHS) result.set(itemId, bucket.slice(-OPEN_PO_HISTORY_MONTHS));
    return result;
};

type ItemOpenPoLineRow = {
    po_slug: string;
    po_number: string | null;
    po_status: "ORDERED" | "PARTIALLY_RECEIVED";
    po_date: Date;
    expected_delivery_date: Date | null;
    supplier_name: string;
    ordered_qty: Prisma.Decimal;
    received_qty: Prisma.Decimal;
    open_qty: Prisma.Decimal;
    uom: string | null;
    total_count: number;
};

export type ItemOpenPoLine = {
    po_slug: string;
    po_number: string | null;
    po_status: "ORDERED" | "PARTIALLY_RECEIVED";
    po_date: Date;
    expected_delivery_date: Date | null;
    supplier_name: string;
    ordered_qty: number;
    received_qty: number;
    open_qty: number;
    uom: string | null;
};

/** The scoped lines of the dialog: open item PO lines of the item whose `po_date` is in the month (S12e BR23). */
const dialogScopeSql = (itemId: string, monthStart: Date, monthEnd: Date): Prisma.Sql => Prisma.sql`
    WITH scoped_items AS (
        SELECT poi.id, poi.ordered_qty, poi.cancelled_qty, COALESCE(poi.rm_uom_snapshot, u.name) AS uom,
               po.slug AS po_slug, po.po_number, po.po_number_sort, po.status::text AS po_status, po.po_date,
               COALESCE(poi.expected_delivery_date, po.expected_delivery_date) AS expected_delivery_date,
               s.name AS supplier_name
        FROM purchase_order_items poi
        JOIN purchase_orders po ON po.id = poi.po_id
        JOIN suppliers s ON s.id = po.supplier_id
        LEFT JOIN units u ON u.id = poi.unit_id
        WHERE poi.item_id = ${itemId}
          AND ${OPEN_PO_STATUS}
          AND po.po_date >= ${monthStart}
          AND po.po_date < ${monthEnd}
    ),
    ${OPEN_PO_COVERAGE},
    ${OPEN_PO_UNCOUNTED},
    lines AS (
        SELECT si.id AS po_item_id, si.po_slug, si.po_number, si.po_number_sort, si.po_status, si.po_date,
               si.expected_delivery_date, si.supplier_name, si.uom,
               si.ordered_qty - si.cancelled_qty AS ordered_qty,
               sc.supplier_received_qty AS received_qty,
               ${FORECAST_OPEN_QTY} AS open_qty
        FROM scoped_items si
        JOIN supplier_coverage sc ON sc.po_item_id = si.id
        LEFT JOIN uncounted_receipts ur ON ur.po_item_id = si.id
    )`;

/**
 * S12e BR23: the Open PO dialog of an item for one month, as `getForecastRmOpenPo` of `main`: open lines (open above 0)
 * of POs dated in the month, ordered by `po_date`, PO number, line; quantities and `uom` in the line unit.
 */
export const fetchItemOpenPoLines = async (
    db: Pick<ForecastRmReadDb, "$queryRaw">,
    itemId: string,
    query: { year: number; month: number; page: number; take: number },
): Promise<{ items: ItemOpenPoLine[]; total: number }> => {
    const monthStart = monthDate(query.year, query.month);
    const next = shiftMonth(query.year, query.month, 1);
    const monthEnd = monthDate(next.year, next.month);
    const skip = (query.page - 1) * query.take;
    const rows = await db.$queryRaw<ItemOpenPoLineRow[]>(Prisma.sql`
        ${dialogScopeSql(itemId, monthStart, monthEnd)}
        SELECT lines.po_slug, lines.po_number, lines.po_status, lines.po_date, lines.expected_delivery_date,
               lines.supplier_name, lines.uom, lines.ordered_qty, lines.received_qty, lines.open_qty,
               COUNT(*) OVER()::int AS total_count
        FROM lines
        WHERE lines.open_qty > 0
        ORDER BY lines.po_date ASC, lines.po_number_sort ASC NULLS LAST, lines.po_item_id ASC
        LIMIT ${query.take} OFFSET ${skip}
    `);
    const items = rows.map((row) => ({
        po_slug: row.po_slug,
        po_number: row.po_number,
        po_status: row.po_status,
        po_date: row.po_date,
        expected_delivery_date: row.expected_delivery_date,
        supplier_name: row.supplier_name,
        ordered_qty: Number(row.ordered_qty),
        received_qty: Number(row.received_qty),
        open_qty: Number(row.open_qty),
        uom: row.uom,
    }));
    if (rows[0]) return { items, total: rows[0].total_count };
    // A page past the end has no row to carry the count; count the open lines alone (as `main`).
    const count = await db.$queryRaw<Array<{ total_count: number }>>(Prisma.sql`
        ${dialogScopeSql(itemId, monthStart, monthEnd)}
        SELECT COUNT(*)::int AS total_count FROM lines WHERE lines.open_qty > 0
    `);
    return { items, total: count[0]?.total_count ?? 0 };
};
