import { Prisma } from "@prisma/client";
import { logActivityForTransaction } from "../../../../lib/activity-logger.js";
import { NotFoundError } from "../../../../lib/errors.js";
import type {
    QueryForecastDTO,
    ResponseForecastResetDTO,
} from "../forecast.schema.js";
import type { ForecastResetDb } from "./forecast.db.shared.js";
import {
    buildForecastKeyWhere,
    buildSafetyStockResetWhere,
    periodForward,
    resettablePeriod,
} from "./forecast.period.utils.js";
import type { ForecastPeriodKey } from "./forecast.types.shared.js";
import { lockItems } from "../../../../lib/item-lock.js";

const lockResetForecasts = async (
    tx: Prisma.TransactionClient,
    where: Prisma.ForecastWhereInput,
): Promise<ForecastPeriodKey[]> => {
    const rows = await tx.forecast.findMany({
        where,
        select: { fg_id: true, month: true, year: true },
        orderBy: [{ fg_id: "asc" }, { year: "asc" }, { month: "asc" }],
    });

    if (rows.length === 0) return [];

    const locked = await tx.$queryRaw<ForecastPeriodKey[]>`
        SELECT fg_id, month, year
        FROM "forecasts"
        WHERE (${Prisma.join(
            rows.map(
                (row) =>
                    Prisma.sql`(fg_id = ${row.fg_id} AND month = ${row.month} AND year = ${row.year})`,
            ),
            " OR ",
        )})
          AND status <> 'FINALIZED'
        ORDER BY fg_id ASC, year ASC, month ASC
        FOR UPDATE
    `;
    return locked;
};

export const deleteForecastByPeriod = async (
    db: ForecastResetDb,
    data: Required<Pick<QueryForecastDTO, "month" | "year">>,
    actorEmail: string,
): Promise<ResponseForecastResetDTO> => {
    const month = Number(data.month);
    const year = Number(data.year);
    return db.$transaction(async (tx) => {
        const periodWhere: Prisma.ForecastWhereInput = { month, year };
        const where: Prisma.ForecastWhereInput = {
            ...periodWhere,
            status: { not: "FINALIZED" },
        };
        const total = await tx.forecast.count({ where: periodWhere });
        const resettableRows = await lockResetForecasts(tx, where);
        const forecastResult =
            resettableRows.length > 0
                ? await tx.forecast.deleteMany({
                      where: buildForecastKeyWhere(resettableRows),
                  })
                : { count: 0 };
        const safetyStockResult =
            resettableRows.length > 0
                ? await tx.fGSafetyStock.deleteMany({
                      where: buildSafetyStockResetWhere(resettableRows),
                  })
                : { count: 0 };
        const result = {
            forecast: forecastResult.count,
            safety_stock: safetyStockResult.count,
            skipped_count: total - resettableRows.length,
        };
        await logActivityForTransaction(
            tx,
            actorEmail,
            "DELETE",
            `Forecast Delete Period: ${result.forecast} forecast, ${result.safety_stock} safety stock untuk ${month}/${year}`,
        );
        return result;
    });
};

export const resetForecastByFg = async (
    db: ForecastResetDb,
    fgSlug: string,
    month: number,
    year: number,
    actorEmail: string,
): Promise<ResponseForecastResetDTO> => {
    // IM4: the id resolves by slug only; the role and Trash state are read from the locked row below.
    const candidate = await db.item.findFirst({ where: { slug: fgSlug }, select: { id: true } });
    if (!candidate) throw new NotFoundError("FG tidak ditemukan / sudah dihapus");
    const fg_id = candidate.id;
    return db.$transaction(async (tx) => {
        // IM4: the item lock first (lock order: items → forecasts), then the role from the locked state.
        const locked = (await lockItems(tx, [fg_id])).get(fg_id);
        if (!locked || locked.deleted_at !== null || !locked.fg_role) throw new NotFoundError("FG tidak ditemukan / sudah dihapus");
        const scopedWhere: Prisma.ForecastWhereInput = {
            fg_id,
            ...periodForward(month, year),
        };
        const where: Prisma.ForecastWhereInput = {
            fg_id,
            ...resettablePeriod(month, year),
        };
        const scopedCount = await tx.forecast.count({ where: scopedWhere });
        const resettableRows = await lockResetForecasts(tx, where);
        const forecastResult =
            resettableRows.length > 0
                ? await tx.forecast.deleteMany({
                      where: buildForecastKeyWhere(resettableRows),
                  })
                : { count: 0 };
        const safetyStockResult =
            resettableRows.length > 0
                ? await tx.fGSafetyStock.deleteMany({
                      where: buildSafetyStockResetWhere(resettableRows),
                  })
                : { count: 0 };
        const result = {
            forecast: forecastResult.count,
            safety_stock: safetyStockResult.count,
            skipped_count:
                scopedCount > 0 && resettableRows.length === 0 ? 1 : 0,
        };
        await logActivityForTransaction(
            tx,
            actorEmail,
            "DELETE",
            `Forecast Reset FG: ${fgSlug} - ${result.forecast} forecast, ${result.safety_stock} safety stock removed, ${result.skipped_count} dilewati`,
        );
        return result;
    });
};

export const bulkResetForecast = async (
    db: ForecastResetDb,
    fgSlugs: string[],
    month: number,
    year: number,
    actorEmail: string,
): Promise<ResponseForecastResetDTO> => {
    const requestedFgSlugs = [...new Set(fgSlugs)];
    const candidates = await db.item.findMany({ where: { slug: { in: requestedFgSlugs } }, select: { id: true } });
    return db.$transaction(async (tx) => {
        // IM4: the item locks first, ids sorted by the helper (lock order: items → forecasts); the role and
        // Trash state are read from the locked rows, never before the lock.
        const lockedItems = await lockItems(tx, candidates.map((item) => item.id));
        const requestedFgIds = [...lockedItems.values()].filter((item) => item.deleted_at === null && item.fg_role).map((item) => item.id);
        const where: Prisma.ForecastWhereInput = {
            fg_id: { in: requestedFgIds },
            ...resettablePeriod(month, year),
        };
        const resettableRows = await lockResetForecasts(tx, where);
        const touchedFgIds = new Set(resettableRows.map((row) => row.fg_id));
        const forecastResult =
            resettableRows.length > 0
                ? await tx.forecast.deleteMany({
                      where: buildForecastKeyWhere(resettableRows),
                  })
                : { count: 0 };
        const safetyStockResult =
            resettableRows.length > 0
                ? await tx.fGSafetyStock.deleteMany({
                      where: buildSafetyStockResetWhere(resettableRows),
                  })
                : { count: 0 };
        const result = {
            forecast: forecastResult.count,
            safety_stock: safetyStockResult.count,
            skipped_count: requestedFgSlugs.length - touchedFgIds.size,
        };
        await logActivityForTransaction(
            tx,
            actorEmail,
            "DELETE",
            `Forecast Bulk Reset: ${requestedFgSlugs.length} FG diminta, ${result.forecast} forecast + ${result.safety_stock} safety-stock terhapus, ${result.skipped_count} dilewati (tidak ditemukan atau tidak resettable)`,
        );
        return result;
    });
};

export const bulkResetOthersForecast = async (
    db: ForecastResetDb,
    fgSlugs: string[],
    month: number,
    year: number,
    actorEmail: string,
): Promise<ResponseForecastResetDTO> => {
    const requestedFgSlugs = [...new Set(fgSlugs)];
    const candidates = await db.item.findMany({ where: { slug: { in: requestedFgSlugs } }, select: { id: true } });
    return db.$transaction(async (tx) => {
        // IM4: lock every candidate, then read the role, Trash state and is_others from the locked rows.
        const lockedItems = await lockItems(tx, candidates.map((item) => item.id));
        const requestedFgIds = [...lockedItems.values()]
            .filter((item) => item.deleted_at === null && item.fg_role && item.is_others)
            .map((item) => item.id);
        const where: Prisma.ForecastWhereInput = {
            fg_id: { in: requestedFgIds },
            ...resettablePeriod(month, year),
        };
        const resettableRows = await lockResetForecasts(tx, where);
        const touchedFgIds = new Set(resettableRows.map((row) => row.fg_id));
        const forecastResult = resettableRows.length > 0
            ? await tx.forecast.deleteMany({ where: buildForecastKeyWhere(resettableRows) })
            : { count: 0 };
        const safetyStockResult = resettableRows.length > 0
            ? await tx.fGSafetyStock.deleteMany({ where: buildSafetyStockResetWhere(resettableRows) })
            : { count: 0 };
        const result = {
            forecast: forecastResult.count,
            safety_stock: safetyStockResult.count,
            skipped_count: requestedFgSlugs.length - touchedFgIds.size,
        };
        await logActivityForTransaction(
            tx,
            actorEmail,
            "DELETE",
            `Forecast Others Bulk Reset: ${requestedFgSlugs.length} FG diminta, ${result.forecast} forecast + ${result.safety_stock} safety-stock terhapus, ${result.skipped_count} dilewati`,
        );
        return result;
    });
};
