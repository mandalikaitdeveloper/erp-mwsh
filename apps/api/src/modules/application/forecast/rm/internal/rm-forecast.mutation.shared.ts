import { Prisma } from "@prisma/client";
import { ConflictError, NotFoundError } from "../../../../../lib/errors.js";
import { isPrismaUniqueError } from "../../../../../lib/prisma-errors.js";
import type {
    RequestForecastRmDTO,
    ResponseForecastRmCountDTO,
    ResponseForecastRmMutationDTO,
} from "@erp/shared/forecast/rm/rm-forecast.schema";
import { DEFAULT_RM_Z_VALUE } from "@erp/shared/inventory/rm/rm.schema";
import type { ForecastRmMutationDb } from "./rm-forecast.db.shared.js";
import {
    calculateNeedProduce,
    getTrend,
    resolveFinalForecast,
} from "../../internal/forecast.formula.utils.js";
import { monthDate } from "../../internal/forecast.period.utils.js";

export type ManualForecastRmRequest = Required<
    Pick<RequestForecastRmDTO, "rm_slug" | "month" | "year">
> &
    Pick<RequestForecastRmDTO, "final_forecast" | "additional_ratio">;

export type SafetyRatioRmRequest = Required<
    Pick<RequestForecastRmDTO, "rm_slug" | "month" | "year" | "add_ss_ratio">
>;

type LockedForecastRmRow = {
    base_forecast: Prisma.Decimal;
    additional_ratio: Prisma.Decimal | null;
    is_actionable: boolean;
    status: "DRAFT" | "ADJUSTED" | "FINALIZED";
};

const lockRmForecast = async (
    tx: Prisma.TransactionClient,
    rmId: string,
    month: number,
    year: number,
): Promise<LockedForecastRmRow | null> => {
    const [forecast] = await tx.$queryRaw<LockedForecastRmRow[]>`
        SELECT base_forecast, additional_ratio, is_actionable, status
        FROM "rm_forecasts"
        WHERE rm_id = ${rmId}
          AND month = ${month}
          AND year = ${year}
        FOR UPDATE
    `;
    return forecast ?? null;
};

export const updateManualRmForecast = async (
    db: ForecastRmMutationDb,
    body: ManualForecastRmRequest,
    actorEmail: string,
): Promise<ResponseForecastRmMutationDTO> => {
    const rm = await db.rawMaterial.findFirst({
        where: { slug: body.rm_slug, deleted_at: null },
        select: { id: true },
    });
    if (!rm) throw new NotFoundError("RM tidak ditemukan / sudah dihapus");
    const rm_id = rm.id;
    const month = Number(body.month);
    const year = Number(body.year);
    const final_forecast =
        body.final_forecast !== undefined
            ? Number(body.final_forecast)
            : undefined;
    const additional_ratio =
        body.additional_ratio !== undefined
            ? Number(body.additional_ratio)
            : undefined;

    try {
        await db.$transaction(async (tx) => {
            const existing = await lockRmForecast(tx, rm_id, month, year);
            if (!existing)
                throw new NotFoundError("Forecast RM untuk periode ini belum di-run");
            if (existing.status === "FINALIZED") {
                throw new ConflictError(
                    `Periode ${month}/${year} sudah di-finalize, reopen dulu`,
                );
            }
            const ss = await tx.rMSafetyStock.findFirst({
                where: { rm_id, month, year },
            });
            const resolvedBase = Number(existing.base_forecast);
            const resolvedRatio =
                additional_ratio ?? Number(existing.additional_ratio ?? 0);
            const ssRatio = ss ? Number(ss.safety_stock_ratio) : 0;
            const addSsRatio = ss ? Number(ss.additional_ratio) : 0;
            const resolvedFinal =
                final_forecast !== undefined
                    ? final_forecast
                    : resolveFinalForecast(
                          existing.is_actionable,
                          resolvedBase,
                          ssRatio,
                          addSsRatio,
                          resolvedRatio,
                      );
            const stockAgg = await tx.rMStock.aggregate({
                where: { rm_id, period_month: monthDate(year, month) },
                _sum: { qty: true },
            });
            const currentStock = Number(stockAgg._sum.qty ?? 0);
            const needProduce = calculateNeedProduce(
                existing.is_actionable,
                resolvedFinal,
                currentStock,
            );
            const adjustedAt = new Date();
            const updateData: Prisma.RMForecastUpdateManyMutationInput =
                final_forecast !== undefined
                    ? {
                          final_forecast: resolvedFinal,
                          status: "ADJUSTED",
                          need_produce: needProduce,
                          adjusted_at: adjustedAt,
                          updated_by: actorEmail,
                      }
                    : {
                          final_forecast: resolvedFinal,
                          additional_ratio: resolvedRatio,
                          status: "ADJUSTED",
                          need_produce: needProduce,
                          trend: getTrend(resolvedFinal, resolvedBase),
                          adjusted_at: adjustedAt,
                          updated_by: actorEmail,
                      };
            const result = await tx.rMForecast.updateMany({
                where: { rm_id, month, year, status: { not: "FINALIZED" } },
                data: updateData,
            });
            if (result.count === 0)
                throw new ConflictError(
                    `Periode ${month}/${year} sudah di-finalize, reopen dulu`,
                );
            await tx.rMSafetyStock.updateMany({
                where: { rm_id, month, year },
                data: { need_produce: needProduce },
            });
        });
    } catch (err) {
        if (err instanceof ConflictError) throw err;
        if (isPrismaUniqueError(err))
            throw new ConflictError(
                "Safety stock periode ini sedang diproses request lain, coba lagi",
            );
        throw err;
    }

    return { message: "Forecast RM berhasil diperbarui secara manual." };
};

export const updateSafetyRatioRm = async (
    db: ForecastRmMutationDb,
    body: SafetyRatioRmRequest,
    actorEmail: string,
): Promise<ResponseForecastRmMutationDTO> => {
    const rm = await db.rawMaterial.findFirst({
        where: { slug: body.rm_slug, deleted_at: null },
        select: { id: true },
    });
    if (!rm) throw new NotFoundError("RM tidak ditemukan / sudah dihapus");
    const rm_id = rm.id;
    const month = Number(body.month);
    const year = Number(body.year);
    const add_ss_ratio = Number(body.add_ss_ratio);

    try {
        await db.$transaction(async (tx) => {
            const existing = await lockRmForecast(tx, rm_id, month, year);
            if (!existing)
                throw new NotFoundError("Forecast RM untuk periode ini belum di-run");
            if (existing.status === "FINALIZED") {
                throw new ConflictError(
                    `Periode ${month}/${year} sudah di-finalize, reopen dulu`,
                );
            }
            const resolvedBase = Number(existing.base_forecast);
            const existingSs = await tx.rMSafetyStock.findUnique({
                where: { rm_id_month_year: { rm_id, month, year } },
            });
            const ssRatio = existingSs
                ? Number(existingSs.safety_stock_ratio)
                : 0;
            const manualRatio = Number(existing.additional_ratio ?? 0);
            const resolvedFinal = resolveFinalForecast(
                existing.is_actionable,
                resolvedBase,
                ssRatio,
                add_ss_ratio,
                manualRatio,
            );
            const stockAgg = await tx.rMStock.aggregate({
                where: { rm_id, period_month: monthDate(year, month) },
                _sum: { qty: true },
            });
            const currentStock = Number(stockAgg._sum.qty ?? 0);
            const needProduce = calculateNeedProduce(
                existing.is_actionable,
                resolvedFinal,
                currentStock,
            );
            await tx.rMSafetyStock.upsert({
                where: { rm_id_month_year: { rm_id, month, year } },
                create: {
                    rm_id,
                    month,
                    year,
                    mean_absolute_error: 0,
                    safety_stock_quantity: 0,
                    safety_stock_ratio: 0,
                    z_value_used: DEFAULT_RM_Z_VALUE,
                    additional_ratio: add_ss_ratio,
                    need_produce: needProduce,
                },
                update: {
                    additional_ratio: add_ss_ratio,
                    need_produce: needProduce,
                },
            });
            const result = await tx.rMForecast.updateMany({
                where: { rm_id, month, year, status: { not: "FINALIZED" } },
                data: {
                    final_forecast: resolvedFinal,
                    need_produce: needProduce,
                    status: "ADJUSTED",
                    adjusted_at: new Date(),
                    updated_by: actorEmail,
                },
            });
            if (result.count === 0)
                throw new ConflictError(
                    `Periode ${month}/${year} sudah di-finalize, reopen dulu`,
                );
        });
    } catch (err) {
        if (err instanceof ConflictError) throw err;
        if (isPrismaUniqueError(err))
            throw new ConflictError(
                "Safety stock periode ini sedang diproses request lain, coba lagi",
            );
        throw err;
    }

    return { message: "Safety ratio RM berhasil diperbarui." };
};

export const finalizeForecastRmPeriod = async (
    db: ForecastRmMutationDb,
    data: Required<Pick<RequestForecastRmDTO, "month" | "year">>,
    actorEmail: string,
): Promise<ResponseForecastRmCountDTO> => {
    const month = Number(data.month);
    const year = Number(data.year);
    const result = await db.$transaction(async (tx) => {
        await tx.$queryRaw<Array<{ id: number }>>`
            SELECT id FROM "rm_forecasts"
            WHERE month = ${month} AND year = ${year}
              AND status IN ('DRAFT', 'ADJUSTED')
            ORDER BY rm_id ASC
            FOR UPDATE
        `;
        return tx.rMForecast.updateMany({
            where: { month, year, status: { in: ["DRAFT", "ADJUSTED"] } },
            data: { status: "FINALIZED", updated_by: actorEmail },
        });
    });
    return { count: result.count };
};

export type TotalNeedHorizonRmRequest = Required<
    Pick<RequestForecastRmDTO, "rm_slug" | "total_need_horizon">
>;

// Persists the per-RM Total Need horizon (mirrors recomendation-v2's
// work_order_horizon): upserts the RM's forecast_param row so the chosen
// horizon survives reloads. The value is capped 1..12 by the shared schema.
export const upsertTotalNeedHorizonRm = async (
    db: ForecastRmMutationDb,
    body: TotalNeedHorizonRmRequest,
    actorEmail: string,
): Promise<ResponseForecastRmMutationDTO> => {
    const rm = await db.rawMaterial.findFirst({
        where: { slug: body.rm_slug, deleted_at: null },
        select: { id: true },
    });
    if (!rm) throw new NotFoundError("RM tidak ditemukan / sudah dihapus");
    const horizon = Number(body.total_need_horizon);
    await db.rawMaterialForecastParam.upsert({
        where: { rm_id: rm.id },
        create: { rm_id: rm.id, total_need_horizon: horizon },
        update: { total_need_horizon: horizon },
    });
    return { message: "Horizon Total Need berhasil disimpan." };
};
