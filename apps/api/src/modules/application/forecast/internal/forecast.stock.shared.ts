import { Prisma } from "@prisma/client";
import type { PrismaClient } from "@prisma/client";
import { monthDate, shiftMonth } from "./forecast.period.utils.js";

/**
 * Opening Finished Goods stock for a run/read window: GOOD `fg_stocks` rows of
 * the exact anchor month, summed across locations (warehouses and outlets).
 * A month without a row reads 0 (rm-stock BR10, the same month rule as the FG
 * and RM stock lists). REJECT is never operational stock (ST-08).
 */
export const loadOpeningFgStock = async (
    db: Pick<PrismaClient, "$queryRaw">,
    fgIds: string[],
    month: number,
    year: number,
): Promise<Map<string, number>> => {
    if (fgIds.length === 0) return new Map();
    const rows = await db.$queryRaw<Array<{ fg_id: string; qty: number }>>`
        SELECT s.fg_id, SUM(s.qty)::float8 AS qty
        FROM "fg_stocks" AS s
        WHERE s.fg_id IN (${Prisma.join(fgIds)})
          AND s.stock_condition = 'GOOD'
          AND s.period_month = ${monthDate(year, month)}
        GROUP BY s.fg_id
    `;
    return new Map(
        rows.map((row) => [row.fg_id, Math.max(0, Number(row.qty))]),
    );
};

/**
 * Operational Raw Material stock for one month: GOOD rows of that exact month
 * outside QC_INCOMING warehouses (ST-08). HOLD, REJECT, and GOOD in a QC
 * warehouse are not operational. Locations that are not QC warehouses keep
 * their baseline scope.
 */
export const loadOperationalRmStock = async (
    db: Pick<PrismaClient, "$queryRaw">,
    rmIds: string[],
    month: number,
    year: number,
): Promise<Map<string, number>> => {
    if (rmIds.length === 0) return new Map();
    const rows = await db.$queryRaw<Array<{ rm_id: string; qty: number }>>`
        SELECT s.rm_id, SUM(s.qty)::float8 AS qty
        FROM "rm_stocks" AS s
        WHERE s.rm_id IN (${Prisma.join(rmIds)})
          AND s.period_month = ${monthDate(year, month)}
          AND s.stock_condition = 'GOOD'
          AND NOT EXISTS (
              SELECT 1 FROM "warehouses" AS w
              WHERE w.id = s.location_id AND w.stock_role = 'QC_INCOMING'
          )
        GROUP BY s.rm_id
    `;
    return new Map(rows.map((row) => [row.rm_id, Number(row.qty)]));
};

/**
 * "Belum SO bulan ini" on the Recommendation (rm-stock BR9): for each RM without an operational
 * row (GOOD outside QC_INCOMING) in the month, the latest earlier operational GOOD total per
 * location and the newest month among those rows. An RM whose earlier total is 0 gets no entry.
 */
export const loadLastOperationalRmStock = async (
    db: Pick<PrismaClient, "$queryRaw">,
    rmIds: string[],
    month: number,
    year: number,
): Promise<Map<string, { period_month: string; qty: number }>> => {
    if (rmIds.length === 0) return new Map();
    const target = monthDate(year, month);
    const rows = await db.$queryRaw<Array<{ rm_id: string; period_month: string; qty: number }>>`
        SELECT latest.rm_id, to_char(MAX(latest.period_month), 'YYYY-MM') AS period_month, SUM(latest.qty)::float8 AS qty
        FROM (
            SELECT DISTINCT ON (s.rm_id, s.location_id) s.rm_id, s.qty, s.period_month
            FROM "rm_stocks" AS s
            WHERE s.rm_id IN (${Prisma.join(rmIds)})
              AND s.period_month < ${target}
              AND s.stock_condition = 'GOOD'
              AND NOT EXISTS (SELECT 1 FROM "warehouses" AS w WHERE w.id = s.location_id AND w.stock_role = 'QC_INCOMING')
              AND NOT EXISTS (
                  SELECT 1 FROM "rm_stocks" AS c
                  WHERE c.rm_id = s.rm_id AND c.period_month = ${target} AND c.stock_condition = 'GOOD'
                    AND NOT EXISTS (SELECT 1 FROM "warehouses" AS w WHERE w.id = c.location_id AND w.stock_role = 'QC_INCOMING')
              )
            ORDER BY s.rm_id, s.location_id, s.period_month DESC
        ) AS latest
        GROUP BY latest.rm_id
    `;
    return new Map(rows
        .filter((row) => Number(row.qty) !== 0)
        .map((row) => [row.rm_id, { period_month: row.period_month, qty: Number(row.qty) }]));
};

/**
 * HOLD + GOOD per RM on the QC_INCOMING warehouses at the end of a month: the newest balance row up to that month per
 * warehouse and condition (lot-release BR21). Gudang QC has no stock opname, so a month without a posting has no row of its own.
 */
const qcStockRows = (rmIds: string[], month: number, year: number): Prisma.Sql => Prisma.sql`
    SELECT latest.rm_id, SUM(latest.qty) AS qty
    FROM (
        SELECT DISTINCT ON (s.rm_id, s.location_id, s.stock_condition) s.rm_id, s.qty
        FROM "rm_stocks" AS s
        JOIN "warehouses" AS w ON w.id = s.location_id AND w.stock_role = 'QC_INCOMING'
        WHERE s.rm_id IN (${Prisma.join(rmIds)})
          AND s.period_month <= ${monthDate(year, month)}
          AND s.stock_condition IN ('HOLD', 'GOOD')
        ORDER BY s.rm_id, s.location_id, s.stock_condition, s.period_month DESC
    ) AS latest
    GROUP BY latest.rm_id`;

/** RM still in QC at the end of one month ("Di QC", handover-to-fg BR9, lot-release BR4). REJECT is not counted. */
export const loadQcRmStock = async (
    db: Pick<PrismaClient, "$queryRaw">,
    rmIds: string[],
    month: number,
    year: number,
): Promise<Map<string, number>> => {
    if (rmIds.length === 0) return new Map();
    const rows = await db.$queryRaw<Array<{ rm_id: string; qty: number }>>`
        SELECT qc_stock.rm_id, qc_stock.qty::float8 AS qty FROM (${qcStockRows(rmIds, month, year)}) AS qc_stock
    `;
    return new Map(rows.map((row) => [row.rm_id, Number(row.qty)]));
};

/**
 * Kertas Tester member RM in QC that becomes FG (README handover-to-fg BR11): the RM in QC at the end of the read month
 * less the current HOLD + GOOD of the lots for an RM warehouse that are in Gudang QC and were received by then. RM that stays RM
 * does not change the cover. A lot of the direct flow is not in that balance, so it lowers nothing (lot-release AC27). The kind
 * is the one of the item; an older lot has it on its Incoming. A KT lot of kind RM is a setup mistake (anchor-group BR8).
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
        WITH qc_stock AS (${qcStockRows(rmIds, month, year)}), rm_lots AS (
            SELECT lot.rm_id, SUM(lot.hold_qty + lot.good_qty) AS qty
            FROM "qc_lots" AS lot
            JOIN "qc_incomings" AS incoming ON incoming.id = lot.incoming_id
            JOIN "qc_incoming_items" AS item ON item.id = lot.incoming_item_id
            JOIN "purchase_receipt_items" AS receipt_item ON receipt_item.id = lot.receipt_item_id
            JOIN "purchase_receipts" AS receipt ON receipt.id = receipt_item.receipt_id
            WHERE lot.rm_id IN (${Prisma.join(rmIds)})
              AND receipt.receipt_date < ${monthDate(next.year, next.month)}
              AND COALESCE(item.destination_kind, incoming.destination_kind) = 'RM'
              AND COALESCE(lot.stock_place = 'QC_WAREHOUSE', incoming.coverage_rule <> 'DIRECT')
            GROUP BY lot.rm_id
        )
        SELECT qc_stock.rm_id, GREATEST(qc_stock.qty - COALESCE(rm_lots.qty, 0), 0)::float8 AS qty
        FROM qc_stock
        LEFT JOIN rm_lots ON rm_lots.rm_id = qc_stock.rm_id
    `;
    return new Map(rows.map((row) => [row.rm_id, Number(row.qty)]));
};
