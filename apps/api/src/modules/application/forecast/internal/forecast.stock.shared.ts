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

const LIVE_WAREHOUSE_ROLES = Prisma.sql`('STANDARD', 'QC_INCOMING', 'IN_TRANSIT')`;

/**
 * Live GOOD balance per item over the live Warehouses (STANDARD, QC_INCOMING, IN_TRANSIT), in one statement.
 * `typeFilter` narrows the item type; an empty fragment reads every type. Item ids are unique across types.
 */
const readLiveGoodBalance = async (
    db: Pick<PrismaClient, "$queryRaw">,
    itemIds: string[],
    typeFilter: Prisma.Sql,
): Promise<Map<string, number>> => {
    if (itemIds.length === 0) return new Map();
    const rows = await db.$queryRaw<Array<{ item_id: string; qty: number }>>`
        SELECT b.item_id, SUM(b.qty)::float8 AS qty
        FROM "item_stock_balances" AS b
        JOIN "warehouses" AS w ON w.id = b.warehouse_id
        WHERE b.item_id IN (${Prisma.join(itemIds)})
          ${typeFilter}
          AND b.stock_condition = 'GOOD'
          AND w.deleted_at IS NULL
          AND w.stock_role IN ${LIVE_WAREHOUSE_ROLES}
        GROUP BY b.item_id
    `;
    return new Map(rows.map((row) => [row.item_id, Math.max(0, Number(row.qty))]));
};

/**
 * Stock of FG items for a run (S8 BR3, ADR 0023): the live GOOD balance summed over the live Warehouses (STANDARD,
 * QC_INCOMING, IN_TRANSIT). Outlets, RETURN, REJECT, and HOLD do not count. The value is the same for every start month.
 * An item without a balance row has no entry; the caller reads it as 0. One statement for any number of items.
 */
export const loadLiveItemStock = (
    db: Pick<PrismaClient, "$queryRaw">,
    itemIds: string[],
): Promise<Map<string, number>> => readLiveGoodBalance(db, itemIds, Prisma.sql`AND b.item_type = 'FG'`);

/**
 * Stock of RM and FG items for RM Recommendation (S3b-1 BR8): the same live GOOD balance as `loadLiveItemStock`,
 * for items of any type in one call. An item without a balance row has no entry; the caller reads it as 0.
 */
export const loadLiveStockOfItems = (
    db: Pick<PrismaClient, "$queryRaw">,
    itemIds: string[],
): Promise<Map<string, number>> => readLiveGoodBalance(db, itemIds, Prisma.empty);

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
