import { Prisma } from "@prisma/client";
import type { RmForecastBufferContext } from "../buffer/buffer.read.shared.js";
import { monthDate } from "../../internal/forecast.period.utils.js";

/**
 * LEGACY (S3b-1 T14): the buffered need of the old RM key. It reads `rm_stocks`. Only the cross-module transfer test still
 * calls it. S3b-2 (BR22) moves the buffer to item stock and removes this file. The item readers never import it (arch AB1).
 */
/**
 * BA10, N4: the buffered `need_produce` of the anchor month in SQL, the same formula as the mapper:
 * GREATEST(0, ROUND(final + base × pct ÷ 100) − operational stock) for an actionable row with a
 * non-zero base. pct is the snapshot of a FINALIZED row, else the active buffer (a parameter).
 * No pct, or a row that does not qualify, keeps `stored`. Operational stock mirrors
 * `loadOperationalRmStock` (GOOD, anchor month, outside QC_INCOMING). With the buffer disabled
 * (FG Forecast active) the result is `stored` and no join is added.
 */
export const bufferedNeedProduceSql = (input: {
    /** SQL alias of the `rm_forecasts` row of the anchor month, for example `Prisma.sql\`rmf\``. */
    forecast: Prisma.Sql;
    /** SQL column of the RM id, for example `Prisma.sql\`rm.id\``. */
    rmId: Prisma.Sql;
    anchor: { month: number; year: number };
    buffer: RmForecastBufferContext | undefined;
    stored: Prisma.Sql;
}): { join: Prisma.Sql; expr: Prisma.Sql } => {
    if (!input.buffer?.enabled) return { join: Prisma.empty, expr: input.stored };
    const f = input.forecast;
    const pct = Prisma.sql`(CASE WHEN ${f}.status = 'FINALIZED' THEN ${f}.buffer_percentage_snapshot ELSE ${input.buffer.active?.percentage ?? null}::numeric END)`;
    const join = Prisma.sql`
        LEFT JOIN LATERAL (
            SELECT SUM(s.qty) AS qty
            FROM rm_stocks s
            WHERE s.rm_id = ${input.rmId}
              AND s.period_month = ${monthDate(input.anchor.year, input.anchor.month)}
              AND s.stock_condition = 'GOOD'
              AND NOT EXISTS (SELECT 1 FROM warehouses w WHERE w.id = s.location_id AND w.stock_role = 'QC_INCOMING')
        ) bstk ON TRUE
    `;
    const expr = Prisma.sql`(CASE WHEN ${f}.is_actionable AND ${f}.base_forecast <> 0 AND ${pct} IS NOT NULL
        THEN GREATEST(0, ROUND(${f}.final_forecast + ${f}.base_forecast * ${pct} / 100) - COALESCE(bstk.qty, 0))
        ELSE ${input.stored} END)`;
    return { join, expr };
};
