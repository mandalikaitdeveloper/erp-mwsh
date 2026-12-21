import { Prisma, type PrismaClient } from "@prisma/client";
import { applyRmForecastBuffer } from "@erp/shared/forecast/rm/buffer.schema";
import { PLANNING_STOCK_CONDITION } from "../../internal/forecast.stock.shared.js";

export type RmForecastActiveBuffer = { name: string; percentage: number };

/** What a read needs from the buffer: `enabled` is false while FG Forecast is active (BA1). */
export type RmForecastBufferContext = {
    enabled: boolean;
    active: RmForecastActiveBuffer | null;
};

export const NO_RM_FORECAST_BUFFER: RmForecastBufferContext = { enabled: false, active: null };

type BufferReadDb = Pick<PrismaClient, "rmForecastBuffer">;

/**
 * Loads the active buffer once per request (N2, D09). With FG Forecast active it returns
 * "no buffer" without a query (BA1).
 */
export const loadRmForecastBufferContext = async (
    db: BufferReadDb,
    fgForecastActive: boolean,
): Promise<RmForecastBufferContext> => {
    if (fgForecastActive) return NO_RM_FORECAST_BUFFER;
    const row = await db.rmForecastBuffer.findFirst({
        where: { is_active: true },
        select: { name: true, percentage: true },
    });
    return { enabled: true, active: row ? { name: row.name, percentage: row.percentage.toNumber() } : null };
};

type BufferRowState = {
    status: string;
    buffer_percentage_snapshot: Prisma.Decimal | null;
};

/**
 * BA4: a FINALIZED month uses its snapshot (null → no buffer). Any other month, and a month
 * without a row, uses the active buffer. A disabled context (BA1, BA2) never buffers.
 */
export const resolveMonthBufferPercentage = (
    context: RmForecastBufferContext,
    row: BufferRowState | undefined,
): number | null => {
    if (!context.enabled) return null;
    if (row?.status === "FINALIZED") return row.buffer_percentage_snapshot?.toNumber() ?? null;
    return context.active?.percentage ?? null;
};

/**
 * Buffered final of one stored row (BA3, BA6). One function for the mapper and `sourceMonthly`,
 * always applied to the stored value, never to an already buffered one (N1).
 */
export const bufferedStoredFinal = (
    context: RmForecastBufferContext,
    row: (BufferRowState & { final_forecast: Prisma.Decimal; base_forecast: Prisma.Decimal }) | undefined,
): number => {
    if (!row) return 0;
    return applyRmForecastBuffer(
        Number(row.final_forecast),
        Number(row.base_forecast),
        resolveMonthBufferPercentage(context, row),
    ).final;
};

// The live Warehouse roles of the item stock; the same set as `readLiveGoodBalance` (`forecast.stock.shared.ts`), so the SQL stock equals the mapper stock.
const LIVE_WAREHOUSE_ROLES = Prisma.sql`('STANDARD', 'QC_INCOMING', 'IN_TRANSIT')`;

/**
 * BA10 on items (BR26): the buffered `need_produce` of the anchor month in SQL, the same formula as the mapper (BA7):
 * GREATEST(0, ROUND(final + base × pct ÷ 100) − live stock) for an actionable row with a non-zero base. `pct` is the snapshot
 * of a FINALIZED row, else the active buffer (a parameter). A row with no `pct`, or one that does not qualify, keeps `stored`.
 * The live stock is the planning stock over the live Warehouses (GOOD plus HOLD in the QC Warehouse, BR16; `loadLiveStockOfItems`), clamped at 0. With the buffer
 * disabled (FG Forecast active) the result is `stored` and no join is added.
 */
export const bufferedItemNeedProduceSql = (input: {
    /** SQL alias of the `rm_forecasts` row of the anchor month, for example `Prisma.sql\`f\``. */
    forecast: Prisma.Sql;
    /** SQL column of the item id, for example `Prisma.sql\`i.id\``. */
    itemId: Prisma.Sql;
    buffer: RmForecastBufferContext | undefined;
    stored: Prisma.Sql;
}): { join: Prisma.Sql; expr: Prisma.Sql } => {
    if (!input.buffer?.enabled) return { join: Prisma.empty, expr: input.stored };
    const f = input.forecast;
    const pct = Prisma.sql`(CASE WHEN ${f}.status = 'FINALIZED' THEN ${f}.buffer_percentage_snapshot ELSE ${input.buffer.active?.percentage ?? null}::numeric END)`;
    const join = Prisma.sql`
        LEFT JOIN LATERAL (
            SELECT SUM(b.qty) AS qty
            FROM item_stock_balances b
            JOIN warehouses w ON w.id = b.warehouse_id
            WHERE b.item_id = ${input.itemId}
              AND ${PLANNING_STOCK_CONDITION}
              AND w.deleted_at IS NULL
              AND w.stock_role IN ${LIVE_WAREHOUSE_ROLES}
        ) bstk ON TRUE
    `;
    const expr = Prisma.sql`(CASE WHEN ${f}.is_actionable AND ${f}.base_forecast <> 0 AND ${pct} IS NOT NULL
        THEN GREATEST(0, ROUND(${f}.final_forecast + ${f}.base_forecast * ${pct} / 100) - GREATEST(0, COALESCE(bstk.qty, 0)))
        ELSE ${input.stored} END)`;
    return { join, expr };
};

/**
 * The sort key of `sortBy=need_produce` for items (BA10): the buffered `need_produce` of the anchor month, or the stored
 * need of that month for a row without a buffer. One statement for any number of items (D09). Empty when the buffer is disabled.
 */
export const loadBufferedItemNeedProduce = async (
    db: Pick<PrismaClient, "$queryRaw">,
    itemIds: readonly string[],
    anchor: { month: number; year: number },
    buffer: RmForecastBufferContext,
): Promise<Map<string, number>> => {
    if (!buffer.enabled || itemIds.length === 0) return new Map();
    const { join, expr } = bufferedItemNeedProduceSql({
        forecast: Prisma.sql`f`,
        itemId: Prisma.sql`i.id`,
        buffer,
        stored: Prisma.sql`COALESCE(f.final_forecast, 0)`,
    });
    const rows = await db.$queryRaw<Array<{ item_id: string; need: number }>>`
        SELECT i.id AS item_id, (${expr})::float8 AS need
        FROM items i
        LEFT JOIN rm_forecasts f ON f.item_id = i.id AND f.month = ${anchor.month} AND f.year = ${anchor.year}
        ${join}
        WHERE i.id IN (${Prisma.join([...itemIds])})
    `;
    return new Map(rows.map((row) => [row.item_id, Number(row.need)]));
};
