import { Prisma } from "@prisma/client";
import { logActivityForTransaction, type AuditActor } from "../../../../lib/activity-logger.js";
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

const lockResetForecasts = async (
    tx: Prisma.TransactionClient,
    where: Prisma.ForecastWhereInput,
): Promise<ForecastPeriodKey[]> => {
    // Old FG rows (item_id NULL) never reset (BR5).
    const rows = await tx.forecast.findMany({
        where: { AND: [where, { item_id: { not: null } }] },
        select: { item_id: true, month: true, year: true },
        orderBy: [{ item_id: "asc" }, { year: "asc" }, { month: "asc" }],
    });

    const keys = rows.flatMap((row) => (row.item_id === null ? [] : [{ item_id: row.item_id, month: row.month, year: row.year }]));
    if (keys.length === 0) return [];

    const locked = await tx.$queryRaw<ForecastPeriodKey[]>`
        SELECT item_id, month, year
        FROM "forecasts"
        WHERE (${Prisma.join(
            keys.map(
                (row) =>
                    Prisma.sql`(item_id = ${row.item_id} AND month = ${row.month} AND year = ${row.year})`,
            ),
            " OR ",
        )})
          AND status <> 'FINALIZED'
        ORDER BY item_id ASC, year ASC, month ASC
        FOR UPDATE
    `;
    return locked;
};

export const deleteForecastByPeriod = async (
    db: ForecastResetDb,
    data: Required<Pick<QueryForecastDTO, "month" | "year">>,
    actor: AuditActor,
): Promise<ResponseForecastResetDTO> => {
    const month = Number(data.month);
    const year = Number(data.year);
    return db.$transaction(async (tx) => {
        const periodWhere: Prisma.ForecastWhereInput = { month, year, item_id: { not: null } };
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
            actor,
            "DELETE",
            `Forecast Delete Period: ${result.forecast} forecast, ${result.safety_stock} safety stock untuk ${month}/${year}`,
        );
        return result;
    });
};

/** Live FG items among the ids; an unknown, non-FG, or trashed id is absent (BR5, BR18). */
const findLiveFgItemIds = async (db: ForecastResetDb, itemIds: string[], othersOnly = false): Promise<string[]> => {
    const items = await db.item.findMany({
        where: { id: { in: itemIds }, type: "FG", deleted_at: null, ...(othersOnly ? { is_others: true } : {}) },
        select: { id: true },
    });
    return items.map((item) => item.id);
};

export const resetForecastByItem = async (
    db: ForecastResetDb,
    itemId: string,
    month: number,
    year: number,
    actor: AuditActor,
): Promise<ResponseForecastResetDTO> => {
    const [item_id] = await findLiveFgItemIds(db, [itemId]);
    if (!item_id) throw new NotFoundError("FG tidak ditemukan / sudah dihapus");
    return db.$transaction(async (tx) => {
        const scopedWhere: Prisma.ForecastWhereInput = {
            item_id,
            ...periodForward(month, year),
        };
        const where: Prisma.ForecastWhereInput = {
            item_id,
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
            actor,
            "DELETE",
            `Forecast Reset FG: ${itemId} - ${result.forecast} forecast, ${result.safety_stock} safety stock removed, ${result.skipped_count} dilewati`,
        );
        return result;
    });
};

export const bulkResetForecast = async (
    db: ForecastResetDb,
    itemIds: string[],
    month: number,
    year: number,
    actor: AuditActor,
): Promise<ResponseForecastResetDTO> => {
    const requestedItemIds = [...new Set(itemIds)];
    const liveItemIds = await findLiveFgItemIds(db, requestedItemIds);
    return db.$transaction(async (tx) => {
        const where: Prisma.ForecastWhereInput = {
            item_id: { in: liveItemIds },
            ...resettablePeriod(month, year),
        };
        const resettableRows = await lockResetForecasts(tx, where);
        const touchedItemIds = new Set(resettableRows.map((row) => row.item_id));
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
            skipped_count: requestedItemIds.length - touchedItemIds.size,
        };
        await logActivityForTransaction(
            tx,
            actor,
            "DELETE",
            `Forecast Bulk Reset: ${requestedItemIds.length} FG diminta, ${result.forecast} forecast + ${result.safety_stock} safety-stock terhapus, ${result.skipped_count} dilewati (tidak ditemukan atau tidak resettable)`,
        );
        return result;
    });
};

export const bulkResetOthersForecast = async (
    db: ForecastResetDb,
    itemIds: string[],
    month: number,
    year: number,
    actor: AuditActor,
): Promise<ResponseForecastResetDTO> => {
    const requestedItemIds = [...new Set(itemIds)];
    const liveItemIds = await findLiveFgItemIds(db, requestedItemIds, true);
    return db.$transaction(async (tx) => {
        const where: Prisma.ForecastWhereInput = {
            item_id: { in: liveItemIds },
            ...resettablePeriod(month, year),
        };
        const resettableRows = await lockResetForecasts(tx, where);
        const touchedItemIds = new Set(resettableRows.map((row) => row.item_id));
        const forecastResult = resettableRows.length > 0
            ? await tx.forecast.deleteMany({ where: buildForecastKeyWhere(resettableRows) })
            : { count: 0 };
        const safetyStockResult = resettableRows.length > 0
            ? await tx.fGSafetyStock.deleteMany({ where: buildSafetyStockResetWhere(resettableRows) })
            : { count: 0 };
        const result = {
            forecast: forecastResult.count,
            safety_stock: safetyStockResult.count,
            skipped_count: requestedItemIds.length - touchedItemIds.size,
        };
        await logActivityForTransaction(
            tx,
            actor,
            "DELETE",
            `Forecast Others Bulk Reset: ${requestedItemIds.length} FG diminta, ${result.forecast} forecast + ${result.safety_stock} safety-stock terhapus, ${result.skipped_count} dilewati`,
        );
        return result;
    });
};
