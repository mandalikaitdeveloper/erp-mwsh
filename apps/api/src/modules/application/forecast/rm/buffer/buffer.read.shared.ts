import type { Prisma, PrismaClient } from "@prisma/client";
import { applyRmForecastBuffer } from "@erp/shared/forecast/rm/buffer.schema";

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
