import { Prisma } from "@prisma/client";
import { logActivityForTransaction } from "../../../../../lib/activity-logger.js";
import { NotFoundError } from "../../../../../lib/errors.js";
import type {
    QueryForecastRmDTO,
    ResponseForecastRmResetDTO,
} from "@erp/shared/forecast/rm/rm-forecast.schema";
import type { ForecastRmResetDb } from "./rm-forecast.db.shared.js";
import type { ForecastRmPeriodKey } from "./rm-forecast.types.shared.js";

export const periodForwardRm = (
    month: number,
    year: number,
): Prisma.RMForecastWhereInput => ({
    OR: [{ year: { gt: year } }, { year, month: { gte: month } }],
});

export const resettableRmPeriod = (
    month: number,
    year: number,
): Prisma.RMForecastWhereInput => ({
    status: { not: "FINALIZED" },
    ...periodForwardRm(month, year),
});

export const buildForecastRmKeyWhere = (
    keys: ForecastRmPeriodKey[],
): Prisma.RMForecastWhereInput => ({
    OR: keys.map(({ rm_id, month, year }) => ({ rm_id, month, year })),
});

export const buildSafetyStockRmResetWhere = (
    keys: ForecastRmPeriodKey[],
): Prisma.RMSafetyStockWhereInput => {
    const rmIdsByPeriod = new Map<
        string,
        { month: number; year: number; rm_ids: string[] }
    >();
    for (const key of keys) {
        const periodKey = `${key.year}-${key.month}`;
        const period =
            rmIdsByPeriod.get(periodKey) ?? {
                month: key.month,
                year: key.year,
                rm_ids: [],
            };
        period.rm_ids.push(key.rm_id);
        rmIdsByPeriod.set(periodKey, period);
    }
    return {
        OR: [...rmIdsByPeriod.values()].map(({ month, year, rm_ids }) => ({
            month,
            year,
            rm_id: { in: rm_ids },
        })),
    };
};

const lockResetRmForecasts = async (
    tx: Prisma.TransactionClient,
    where: Prisma.RMForecastWhereInput,
): Promise<ForecastRmPeriodKey[]> => {
    const rows = await tx.rMForecast.findMany({
        where,
        select: { rm_id: true, month: true, year: true },
        orderBy: [{ rm_id: "asc" }, { year: "asc" }, { month: "asc" }],
    });
    if (rows.length === 0) return [];
    return tx.$queryRaw<ForecastRmPeriodKey[]>`
        SELECT rm_id, month, year
        FROM "rm_forecasts"
        WHERE (${Prisma.join(
            rows.map(
                (row) =>
                    Prisma.sql`(rm_id = ${row.rm_id} AND month = ${row.month} AND year = ${row.year})`,
            ),
            " OR ",
        )})
          AND status <> 'FINALIZED'
        ORDER BY rm_id ASC, year ASC, month ASC
        FOR UPDATE
    `;
};

export const deleteForecastRmByPeriod = async (
    db: ForecastRmResetDb,
    data: Required<Pick<QueryForecastRmDTO, "month" | "year">>,
    actorEmail: string,
): Promise<ResponseForecastRmResetDTO> => {
    const month = Number(data.month);
    const year = Number(data.year);
    return db.$transaction(async (tx) => {
        const periodWhere: Prisma.RMForecastWhereInput = { month, year };
        const where: Prisma.RMForecastWhereInput = {
            ...periodWhere,
            status: { not: "FINALIZED" },
        };
        const total = await tx.rMForecast.count({ where: periodWhere });
        const resettableRows = await lockResetRmForecasts(tx, where);
        const forecastResult =
            resettableRows.length > 0
                ? await tx.rMForecast.deleteMany({
                      where: buildForecastRmKeyWhere(resettableRows),
                  })
                : { count: 0 };
        const safetyStockResult =
            resettableRows.length > 0
                ? await tx.rMSafetyStock.deleteMany({
                      where: buildSafetyStockRmResetWhere(resettableRows),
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
            `Forecast RM Delete Period: ${result.forecast} forecast, ${result.safety_stock} safety stock untuk ${month}/${year}`,
        );
        return result;
    });
};

export const resetForecastRmByRm = async (
    db: ForecastRmResetDb,
    rmSlug: string,
    month: number,
    year: number,
    actorEmail: string,
): Promise<ResponseForecastRmResetDTO> => {
    const rm = await db.rawMaterial.findFirst({
        where: { slug: rmSlug, deleted_at: null },
        select: { id: true },
    });
    if (!rm) throw new NotFoundError("RM tidak ditemukan / sudah dihapus");
    const rm_id = rm.id;
    return db.$transaction(async (tx) => {
        const scopedWhere: Prisma.RMForecastWhereInput = {
            rm_id,
            ...periodForwardRm(month, year),
        };
        const where: Prisma.RMForecastWhereInput = {
            rm_id,
            ...resettableRmPeriod(month, year),
        };
        const scopedCount = await tx.rMForecast.count({ where: scopedWhere });
        const resettableRows = await lockResetRmForecasts(tx, where);
        const forecastResult =
            resettableRows.length > 0
                ? await tx.rMForecast.deleteMany({
                      where: buildForecastRmKeyWhere(resettableRows),
                  })
                : { count: 0 };
        const safetyStockResult =
            resettableRows.length > 0
                ? await tx.rMSafetyStock.deleteMany({
                      where: buildSafetyStockRmResetWhere(resettableRows),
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
            `Forecast RM Reset RM: ${rmSlug} - ${result.forecast} forecast, ${result.safety_stock} safety stock removed, ${result.skipped_count} dilewati`,
        );
        return result;
    });
};

export const bulkResetForecastRm = async (
    db: ForecastRmResetDb,
    rmSlugs: string[],
    month: number,
    year: number,
    actorEmail: string,
): Promise<ResponseForecastRmResetDTO> => {
    const requestedRmSlugs = [...new Set(rmSlugs)];
    const rms = await db.rawMaterial.findMany({
        where: { slug: { in: requestedRmSlugs }, deleted_at: null },
        select: { id: true },
    });
    const requestedRmIds = rms.map((rm) => rm.id);
    return db.$transaction(async (tx) => {
        const where: Prisma.RMForecastWhereInput = {
            rm_id: { in: requestedRmIds },
            ...resettableRmPeriod(month, year),
        };
        const resettableRows = await lockResetRmForecasts(tx, where);
        const touchedRmIds = new Set(resettableRows.map((row) => row.rm_id));
        const forecastResult =
            resettableRows.length > 0
                ? await tx.rMForecast.deleteMany({
                      where: buildForecastRmKeyWhere(resettableRows),
                  })
                : { count: 0 };
        const safetyStockResult =
            resettableRows.length > 0
                ? await tx.rMSafetyStock.deleteMany({
                      where: buildSafetyStockRmResetWhere(resettableRows),
                  })
                : { count: 0 };
        const result = {
            forecast: forecastResult.count,
            safety_stock: safetyStockResult.count,
            skipped_count: requestedRmSlugs.length - touchedRmIds.size,
        };
        await logActivityForTransaction(
            tx,
            actorEmail,
            "DELETE",
            `Forecast RM Bulk Reset: ${requestedRmSlugs.length} RM diminta, ${result.forecast} forecast + ${result.safety_stock} safety-stock terhapus, ${result.skipped_count} dilewati (tidak ditemukan atau tidak resettable)`,
        );
        return result;
    });
};