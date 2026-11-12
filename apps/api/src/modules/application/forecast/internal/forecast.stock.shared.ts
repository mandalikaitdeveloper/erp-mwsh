import { Prisma } from "@prisma/client";
import type { PrismaClient } from "@prisma/client";
import { monthDate, shiftMonth } from "./forecast.period.utils.js";

/**
 * Opening Finished Goods stock for a run/read window: the latest GOOD
 * `fg_stocks` snapshot per location at or before the anchor month, summed
 * across locations (warehouses and outlets). REJECT is never operational
 * stock (ST-08). Mirrors legacy `loadOpeningFinishedGoodsStock`, which did not
 * require an exact anchor-month row.
 */
export const loadOpeningFgStock = async (
    db: Pick<PrismaClient, "$queryRaw">,
    fgIds: string[],
    month: number,
    year: number,
): Promise<Map<string, number>> => {
    if (fgIds.length === 0) return new Map();
    const rows = await db.$queryRaw<Array<{ fg_id: string; qty: number }>>`
        SELECT latest.fg_id, SUM(latest.qty)::float8 AS qty
        FROM (
            SELECT DISTINCT ON (s.fg_id, s.location_id) s.fg_id, s.qty
            FROM "fg_stocks" AS s
            WHERE s.fg_id IN (${Prisma.join(fgIds)})
              AND s.stock_condition = 'GOOD'
              AND s.period_month <= ${monthDate(year, month)}
            ORDER BY s.fg_id, s.location_id, s.period_month DESC
        ) AS latest
        GROUP BY latest.fg_id
    `;
    return new Map(
        rows.map((row) => [row.fg_id, Math.max(0, Number(row.qty))]),
    );
};

/**
 * Operational Raw Material stock for one month: per location, the latest GOOD
 * balance at or before that month, outside QC_INCOMING warehouses (ST-08).
 * The stock ledger opens a month only on a movement, so a month without its
 * own row keeps the earlier balance, like the RM stock list. HOLD, REJECT, and
 * GOOD in a QC warehouse are not operational.
 */
export const loadOperationalRmStock = async (
    db: Pick<PrismaClient, "$queryRaw">,
    rmIds: string[],
    month: number,
    year: number,
): Promise<Map<string, number>> => {
    if (rmIds.length === 0) return new Map();
    const rows = await db.$queryRaw<Array<{ rm_id: string; qty: number }>>`
        SELECT latest.rm_id, SUM(latest.qty)::float8 AS qty
        FROM (
            SELECT DISTINCT ON (s.rm_id, s.location_id) s.rm_id, s.qty
            FROM "rm_stocks" AS s
            WHERE s.rm_id IN (${Prisma.join(rmIds)})
              AND s.period_month <= ${monthDate(year, month)}
              AND s.stock_condition = 'GOOD'
              AND NOT EXISTS (
                  SELECT 1 FROM "warehouses" AS w
                  WHERE w.id = s.location_id AND w.stock_role = 'QC_INCOMING'
              )
            ORDER BY s.rm_id, s.location_id, s.period_month DESC
        ) AS latest
        GROUP BY latest.rm_id
    `;
    return new Map(rows.map((row) => [row.rm_id, Number(row.qty)]));
};

/**
 * RM still in QC for one month ("Di QC", README handover-to-fg BR9): HOLD + GOOD on QC_INCOMING
 * warehouses, the exact month like the operational stock. REJECT is not counted.
 */
export const loadQcRmStock = async (
    db: Pick<PrismaClient, "$queryRaw">,
    rmIds: string[],
    month: number,
    year: number,
): Promise<Map<string, number>> => {
    if (rmIds.length === 0) return new Map();
    const rows = await db.$queryRaw<Array<{ rm_id: string; qty: number }>>`
        SELECT s.rm_id, SUM(s.qty)::float8 AS qty
        FROM "rm_stocks" AS s
        JOIN "warehouses" AS w ON w.id = s.location_id AND w.stock_role = 'QC_INCOMING'
        WHERE s.rm_id IN (${Prisma.join(rmIds)})
          AND s.period_month = ${monthDate(year, month)}
          AND s.stock_condition IN ('HOLD', 'GOOD')
        GROUP BY s.rm_id
    `;
    return new Map(rows.map((row) => [row.rm_id, Number(row.qty)]));
};

/**
 * Kertas Tester member RM in QC that becomes FG (README handover-to-fg BR11): the exact-month RM in
 * QC (BR9 snapshot) less the current HOLD + GOOD of lots of kind RM received by the end of the read
 * month. A lot of kind RM is not counted, so a handover to an RM warehouse does not change the cover.
 * When every lot of the RM is of kind FG, the value equals the month snapshot; a later handover does
 * not change a past month. A KT lot of kind RM is a setup mistake (anchor-group BR8).
 */
export const loadQcFgLotStock = async (
    db: Pick<PrismaClient, "$queryRaw">,
    rmIds: string[],
    month: number,
    year: number,
): Promise<Map<string, number>> => {
    if (rmIds.length === 0) return new Map();
    const next = shiftMonth(year, month, 1);
    const rows = await db.$queryRaw<Array<{ rm_id: string; qty: number }>>`
        WITH qc_stock AS (
            SELECT s.rm_id, SUM(s.qty) AS qty
            FROM "rm_stocks" AS s
            JOIN "warehouses" AS w ON w.id = s.location_id AND w.stock_role = 'QC_INCOMING'
            WHERE s.rm_id IN (${Prisma.join(rmIds)})
              AND s.period_month = ${monthDate(year, month)}
              AND s.stock_condition IN ('HOLD', 'GOOD')
            GROUP BY s.rm_id
        ), rm_lots AS (
            SELECT lot.rm_id, SUM(lot.hold_qty + lot.good_qty) AS qty
            FROM "qc_lots" AS lot
            JOIN "qc_incomings" AS incoming ON incoming.id = lot.incoming_id AND incoming.destination_kind = 'RM'
            JOIN "purchase_receipt_items" AS receipt_item ON receipt_item.id = lot.receipt_item_id
            JOIN "purchase_receipts" AS receipt ON receipt.id = receipt_item.receipt_id
            WHERE lot.rm_id IN (${Prisma.join(rmIds)})
              AND receipt.receipt_date < ${monthDate(next.year, next.month)}
            GROUP BY lot.rm_id
        )
        SELECT qc_stock.rm_id, GREATEST(qc_stock.qty - COALESCE(rm_lots.qty, 0), 0)::float8 AS qty
        FROM qc_stock
        LEFT JOIN rm_lots ON rm_lots.rm_id = qc_stock.rm_id
    `;
    return new Map(rows.map((row) => [row.rm_id, Number(row.qty)]));
};
