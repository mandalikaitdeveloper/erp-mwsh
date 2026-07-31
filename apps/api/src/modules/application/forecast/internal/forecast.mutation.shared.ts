import { Prisma } from "@prisma/client";
import {
    ConflictError,
    NotFoundError,
} from "../../../../lib/errors.js";
import { isPrismaUniqueError } from "../../../../lib/prisma-errors.js";
import type {
    RequestForecastDTO,
    ResponseForecastCountDTO,
    ResponseForecastMutationDTO,
} from "../forecast.schema.js";
import type { ForecastMutationDb } from "./forecast.db.shared.js";
import {
    calculateNeedProduce,
    getTrend,
    resolveFinalForecast,
} from "./forecast.formula.utils.js";
import { monthDate } from "./forecast.period.utils.js";

export type ManualForecastRequest = Required<
    Pick<RequestForecastDTO, "fg_slug" | "month" | "year">
> & Pick<RequestForecastDTO, "final_forecast" | "additional_ratio">;

export type SafetyRatioRequest = Required<
    Pick<
        RequestForecastDTO,
        "fg_slug" | "month" | "year" | "add_ss_ratio"
    >
>;

type LockedForecastRow = {
    base_forecast: Prisma.Decimal;
    additional_ratio: Prisma.Decimal | null;
    is_actionable: boolean;
    status: "DRAFT" | "ADJUSTED" | "FINALIZED";
};

const lockForecast = async (
    tx: Prisma.TransactionClient,
    fgId: string,
    month: number,
    year: number,
): Promise<LockedForecastRow | null> => {
    const [forecast] = await tx.$queryRaw<LockedForecastRow[]>`
        SELECT base_forecast, additional_ratio, is_actionable, status
        FROM "forecasts"
        WHERE fg_id = ${fgId}
          AND month = ${month}
          AND year = ${year}
        FOR UPDATE
    `;
    return forecast ?? null;
};

export const updateManualForecast = async (
    db: ForecastMutationDb,
    body: ManualForecastRequest,
    actorEmail: string,
): Promise<ResponseForecastMutationDTO> => {
    const fg = await db.finishGood.findFirst({
        where: { slug: body.fg_slug, deleted_at: null },
        select: { id: true },
    });
    if (!fg) throw new NotFoundError("FG tidak ditemukan / sudah dihapus");
    const fg_id = fg.id;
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
            const existing = await lockForecast(tx, fg_id, month, year);
            if (!existing)
                throw new NotFoundError(
                    "Forecast untuk periode ini belum di-run",
                );
            if (existing.status === "FINALIZED") {
                throw new ConflictError(
                    `Periode ${month}/${year} sudah di-finalize, reopen dulu`,
                );
            }
            const ss = await tx.fGSafetyStock.findFirst({
                where: { fg_id, month, year },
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
            // need_produce must be recomputed from resolvedFinal on every
            // mutation that changes it — otherwise it goes stale the moment
            // this call diverges from whatever run() last persisted.
            const stockAgg = await tx.fGStock.aggregate({
                where: { fg_id, period_month: monthDate(year, month) },
                _sum: { qty: true },
            });
            const currentStock = Number(stockAgg._sum.qty ?? 0);
            const needProduce = calculateNeedProduce(
                existing.is_actionable,
                resolvedFinal,
                currentStock,
            );
            const adjustedAt = new Date();
            const updateData: Prisma.ForecastUpdateManyMutationInput =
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
            const result = await tx.forecast.updateMany({
                where: { fg_id, month, year, status: { not: "FINALIZED" } },
                data: updateData,
            });
            if (result.count === 0)
                throw new ConflictError(
                    `Periode ${month}/${year} sudah di-finalize, reopen dulu`,
                );
            // Mirror into FGSafetyStock only if a row already exists — a
            // manual-ratio edit must never create one (fix #5's invariant).
            await tx.fGSafetyStock.updateMany({
                where: { fg_id, month, year },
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

    return { message: "Forecast berhasil diperbarui secara manual." };
};

export const updateSafetyRatio = async (
    db: ForecastMutationDb,
    body: SafetyRatioRequest,
    actorEmail: string,
): Promise<ResponseForecastMutationDTO> => {
    const fg = await db.finishGood.findFirst({
        where: { slug: body.fg_slug, deleted_at: null },
        select: { id: true },
    });
    if (!fg) throw new NotFoundError("FG tidak ditemukan / sudah dihapus");
    const fg_id = fg.id;
    const month = Number(body.month);
    const year = Number(body.year);
    const add_ss_ratio = Number(body.add_ss_ratio);

    try {
        await db.$transaction(async (tx) => {
            const existing = await lockForecast(tx, fg_id, month, year);
            if (!existing)
                throw new NotFoundError(
                    "Forecast untuk periode ini belum di-run",
                );
            if (existing.status === "FINALIZED") {
                throw new ConflictError(
                    `Periode ${month}/${year} sudah di-finalize, reopen dulu`,
                );
            }
            const resolvedBase = Number(existing.base_forecast);
            // Read the system ratio before upserting — a brand-new row's
            // safety_stock_ratio is always 0 (unknown until a run()), same
            // value the old upsert-then-read sequence would have produced.
            const existingSs = await tx.fGSafetyStock.findUnique({
                where: { fg_id_month_year: { fg_id, month, year } },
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
            // need_produce must be recomputed here too — it must match
            // Forecast.need_produce exactly, not the stale value run() left.
            const stockAgg = await tx.fGStock.aggregate({
                where: { fg_id, period_month: monthDate(year, month) },
                _sum: { qty: true },
            });
            const currentStock = Number(stockAgg._sum.qty ?? 0);
            const needProduce = calculateNeedProduce(
                existing.is_actionable,
                resolvedFinal,
                currentStock,
            );
            await tx.fGSafetyStock.upsert({
                where: { fg_id_month_year: { fg_id, month, year } },
                create: {
                    fg_id,
                    month,
                    year,
                    mean_absolute_error: 0,
                    safety_stock_quantity: 0,
                    safety_stock_ratio: 0,
                    z_value_used: 1.65,
                    additional_ratio: add_ss_ratio,
                    need_produce: needProduce,
                },
                update: {
                    additional_ratio: add_ss_ratio,
                    need_produce: needProduce,
                },
            });
            const result = await tx.forecast.updateMany({
                where: { fg_id, month, year, status: { not: "FINALIZED" } },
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

    return { message: "Safety ratio berhasil diperbarui." };
};

export const finalizeForecastPeriod = async (
    db: ForecastMutationDb,
    data: Required<Pick<RequestForecastDTO, "month" | "year">>,
    actorEmail: string,
): Promise<ResponseForecastCountDTO> => {
    const month = Number(data.month);
    const year = Number(data.year);
    const result = await db.$transaction(async (tx) => {
        await tx.$queryRaw<Array<{ id: number }>>`
            SELECT id FROM "forecasts"
            WHERE month = ${month} AND year = ${year}
              AND status IN ('DRAFT', 'ADJUSTED')
            ORDER BY fg_id ASC
            FOR UPDATE
        `;
        const updateResult = await tx.forecast.updateMany({
            where: { month, year, status: { in: ["DRAFT", "ADJUSTED"] } },
            data: { status: "FINALIZED", updated_by: actorEmail },
        });
        return updateResult;
    });
    return { count: result.count };
};