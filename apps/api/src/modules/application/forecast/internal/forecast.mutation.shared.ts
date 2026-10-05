import { Prisma } from "@prisma/client";
import {
    BadRequestError,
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
import { monthDate, shiftMonth } from "./forecast.period.utils.js";
import { FORECAST_ELIGIBLE_FG_STATUSES } from "./forecast.types.shared.js";

const isEligibleForecastFgStatus = (status: string): boolean =>
    FORECAST_ELIGIBLE_FG_STATUSES.some((eligibleStatus) => eligibleStatus === status);

export type ManualForecastRequest = Required<
    Pick<RequestForecastDTO, "fg_slug" | "month" | "year">
> & Pick<RequestForecastDTO, "final_forecast" | "additional_ratio">;

export type SafetyRatioRequest = Required<
    Pick<
        RequestForecastDTO,
        "fg_slug" | "month" | "year" | "add_ss_ratio"
    >
>;

export type OthersSafetyPercentageRequest = Required<
    Pick<RequestForecastDTO, "fg_slug" | "safety_percentage">
>;

type LockedForecastRow = {
    base_forecast: Prisma.Decimal;
    additional_ratio: Prisma.Decimal | null;
    is_actionable: boolean;
    status: "DRAFT" | "ADJUSTED" | "FINALIZED";
    model_used: string;
};

const PERCENTAGE_MANUAL_EDIT_MESSAGE =
    "Forecast mode Percentage tidak mendukung penyesuaian manual. Ubah growth atau EDAR lalu jalankan ulang.";

type OthersForecastRowInput = {
    fg_id: string;
    month: number;
    year: number;
    base_forecast: number;
    final_forecast: number;
    is_actionable: boolean;
    need_produce: number;
    status: "DRAFT" | "ADJUSTED";
    actorEmail: string;
};

const getOthersSafetyReserve = async (
    tx: Prisma.TransactionClient,
    fg_id: string,
    year: number,
    month: number,
    safetyPercentage: number,
): Promise<number> => {
    if (safetyPercentage <= 0) return 0;
    const setting = await tx.forecastSetting.findUnique({
        where: { id: 1 },
        select: { safety_window_months: true },
    });
    const safetyWindowMonths = setting?.safety_window_months ?? 4;
    const periods = Array.from({ length: safetyWindowMonths }, (_, index) =>
        shiftMonth(year, month, -(index + 1)),
    );
    const issuance = await tx.fGIssuance.groupBy({
        by: ["year", "month"],
        where: {
            fg_id,
            OR: periods.map((period) => ({ year: period.year, month: period.month })),
        },
        _sum: { qty: true },
    });
    const total = issuance.reduce((sum, row) => sum + Number(row._sum.qty ?? 0), 0);
    return (total / safetyWindowMonths * safetyPercentage) / 100;
};

const upsertOthersForecastRow = async (
    tx: Prisma.TransactionClient,
    input: OthersForecastRowInput,
    onlyDraft = false,
): Promise<boolean> => {
    const forecastFor = monthDate(input.year, input.month);
    const updated = await tx.forecast.updateMany({
        where: {
            fg_id: input.fg_id,
            month: input.month,
            year: input.year,
            status: onlyDraft ? "DRAFT" : { not: "FINALIZED" },
        },
        data: {
            base_forecast: input.base_forecast,
            final_forecast: input.final_forecast,
            additional_ratio: 0,
            system_ratio: 0,
            trend: "STABLE",
            status: input.status,
            is_actionable: input.is_actionable,
            need_produce: input.need_produce,
            adjusted_at: new Date(),
            updated_by: input.actorEmail,
        },
    });
    if (updated.count > 0) return true;

    const existing = await tx.forecast.findUnique({
        where: {
            fg_id_month_year: {
                fg_id: input.fg_id,
                month: input.month,
                year: input.year,
            },
        },
        select: { status: true },
    });
    if (existing) return false;

    await tx.forecast.create({
        data: {
            fg_id: input.fg_id,
            month: input.month,
            year: input.year,
            base_forecast: input.base_forecast,
            final_forecast: input.final_forecast,
            system_ratio: 0,
            additional_ratio: 0,
            absolute_error: 0,
            mape: null,
            trend: "STABLE",
            status: input.status,
            is_actionable: input.is_actionable,
            need_produce: input.need_produce,
            forecast_for: forecastFor,
            generated_in: forecastFor,
            adjusted_at: new Date(),
            updated_by: input.actorEmail,
        },
    });
    return true;
};

const propagateOthersBaseForward = async (
    tx: Prisma.TransactionClient,
    fg_id: string,
    anchorMonth: number,
    anchorYear: number,
    base: number,
    actorEmail: string,
): Promise<void> => {
    const periods = Array.from({ length: 11 }, (_, index) =>
        shiftMonth(anchorYear, anchorMonth, index + 1),
    );
    const existing = await tx.forecast.findMany({
        where: {
            fg_id,
            OR: periods.map((period) => ({ month: period.month, year: period.year })),
        },
        select: { month: true, year: true, status: true },
    });
    const blocked = new Set(
        existing
            .filter((row) => row.status !== "DRAFT")
            .map((row) => `${row.year}|${row.month}`),
    );
    for (const period of periods) {
        if (blocked.has(`${period.year}|${period.month}`)) continue;
        const written = await upsertOthersForecastRow(tx, {
            fg_id,
            month: period.month,
            year: period.year,
            base_forecast: base,
            final_forecast: base,
            is_actionable: false,
            need_produce: 0,
            status: "DRAFT",
            actorEmail,
        }, true);
        if (!written) continue;
    }
};

const lockForecast = async (
    tx: Prisma.TransactionClient,
    fgId: string,
    month: number,
    year: number,
): Promise<LockedForecastRow | null> => {
    const [forecast] = await tx.$queryRaw<LockedForecastRow[]>`
        SELECT base_forecast, additional_ratio, is_actionable, status, model_used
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
        where: {
            slug: body.fg_slug,
            deleted_at: null,
            status: { in: [...FORECAST_ELIGIBLE_FG_STATUSES] },
        },
        select: {
            id: true,
            is_others: true,
            status: true,
            forecast_param: { select: { safety_percentage: true } },
        },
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
            let lockedOthersFg = false;
            let safetyPercentage = Number(fg.forecast_param?.safety_percentage ?? 0);
            if (fg.is_others) {
                const [lockedFg] = await tx.$queryRaw<Array<{ id: string; is_others: boolean; status: string }>>`
                    SELECT id, is_others, status FROM "finish_goods" WHERE id = ${fg_id} FOR UPDATE
                `;
                if (
                    !lockedFg ||
                    !lockedFg.is_others ||
                    !isEligibleForecastFgStatus(lockedFg.status)
                ) {
                    throw new NotFoundError("FG tidak ditemukan / sudah dihapus");
                }
                lockedOthersFg = true;
                if (lockedOthersFg) {
                    const param = await tx.finishGoodForecastParam.findUnique({
                        where: { fg_id },
                        select: { safety_percentage: true },
                    });
                    safetyPercentage = Number(param?.safety_percentage ?? 0);
                }
            }
            const existing = await lockForecast(tx, fg_id, month, year);
            if (!existing && !lockedOthersFg)
                throw new NotFoundError(
                    "Forecast untuk periode ini belum di-run",
                );
            if (existing?.status === "FINALIZED") {
                throw new ConflictError(
                    `Periode ${month}/${year} sudah di-finalize, reopen dulu`,
                );
            }
            if (existing?.model_used === "PERCENTAGE") {
                throw new ConflictError(PERCENTAGE_MANUAL_EDIT_MESSAGE);
            }

            if (lockedOthersFg && final_forecast !== undefined) {
                const base = final_forecast;
                const safetyReserve = await getOthersSafetyReserve(
                    tx,
                    fg_id,
                    year,
                    month,
                    safetyPercentage,
                );
                const stockAgg = await tx.fGStock.aggregate({
                    where: { fg_id, period_month: monthDate(year, month) },
                    _sum: { qty: true },
                });
                const currentStock = Number(stockAgg._sum.qty ?? 0);
                const needProduce = calculateNeedProduce(
                    true,
                    base + safetyReserve,
                    currentStock,
                );
                const written = await upsertOthersForecastRow(tx, {
                    fg_id,
                    month,
                    year,
                    base_forecast: base,
                    final_forecast: base,
                    is_actionable: true,
                    need_produce: needProduce,
                    status: "ADJUSTED",
                    actorEmail,
                });
                if (!written) {
                    throw new ConflictError(
                        `Periode ${month}/${year} sudah di-finalize, reopen dulu`,
                    );
                }
                await tx.fGSafetyStock.upsert({
                    where: { fg_id_month_year: { fg_id, month, year } },
                    create: {
                        fg_id,
                        month,
                        year,
                        mean_absolute_error: 0,
                        safety_stock_quantity: safetyReserve,
                        safety_stock_ratio: 0,
                        z_value_used: 1.65,
                        additional_ratio: 0,
                        need_produce: needProduce,
                    },
                    update: {
                        safety_stock_quantity: safetyReserve,
                        safety_stock_ratio: 0,
                        additional_ratio: 0,
                        need_produce: needProduce,
                    },
                });
                await propagateOthersBaseForward(
                    tx,
                    fg_id,
                    month,
                    year,
                    base,
                    actorEmail,
                );
                return;
            }

            if (!existing)
                throw new NotFoundError("Forecast untuk periode ini belum di-run");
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

export const updateOthersSafetyPercentage = async (
    db: ForecastMutationDb,
    body: OthersSafetyPercentageRequest,
    actorEmail: string,
): Promise<ResponseForecastMutationDTO> => {
    const fg = await db.finishGood.findFirst({
        where: {
            slug: body.fg_slug,
            deleted_at: null,
            status: { in: [...FORECAST_ELIGIBLE_FG_STATUSES] },
        },
        select: { id: true, is_others: true, status: true },
    });
    if (!fg) throw new NotFoundError("FG tidak ditemukan / sudah dihapus");
    if (!fg.is_others) {
        throw new BadRequestError("% Safety Others hanya berlaku untuk FG Others");
    }

    const safetyPercentage = Number(body.safety_percentage);
    try {
        await db.$transaction(async (tx) => {
            const [lockedFg] = await tx.$queryRaw<Array<{ id: string; is_others: boolean; status: string }>>`
                SELECT id, is_others, status FROM "finish_goods" WHERE id = ${fg.id} FOR UPDATE
            `;
            if (
                !lockedFg ||
                !lockedFg.is_others ||
                !isEligibleForecastFgStatus(lockedFg.status)
            ) {
                throw new NotFoundError("FG tidak ditemukan / sudah dihapus");
            }
            await tx.finishGoodForecastParam.upsert({
                where: { fg_id: fg.id },
                create: { fg_id: fg.id, safety_percentage: safetyPercentage },
                update: { safety_percentage: safetyPercentage },
            });

            const forecasts = await tx.forecast.findMany({
                where: { fg_id: fg.id, status: { not: "FINALIZED" } },
                orderBy: [{ year: "asc" }, { month: "asc" }],
                select: {
                    month: true,
                    year: true,
                    final_forecast: true,
                    is_actionable: true,
                },
            });
            for (const forecast of forecasts) {
                const locked = await lockForecast(
                    tx,
                    fg.id,
                    forecast.month,
                    forecast.year,
                );
                if (!locked || locked.status === "FINALIZED") continue;

                const safetyReserve = await getOthersSafetyReserve(
                    tx,
                    fg.id,
                    forecast.year,
                    forecast.month,
                    safetyPercentage,
                );
                const stockAgg = await tx.fGStock.aggregate({
                    where: {
                        fg_id: fg.id,
                        period_month: monthDate(forecast.year, forecast.month),
                    },
                    _sum: { qty: true },
                });
                const needProduce = calculateNeedProduce(
                    locked.is_actionable,
                    Number(forecast.final_forecast) + safetyReserve,
                    Number(stockAgg._sum.qty ?? 0),
                );
                const updated = await tx.forecast.updateMany({
                    where: {
                        fg_id: fg.id,
                        month: forecast.month,
                        year: forecast.year,
                        status: { not: "FINALIZED" },
                    },
                    data: { need_produce: needProduce, updated_by: actorEmail },
                });
                if (updated.count === 0) continue;

                await tx.fGSafetyStock.upsert({
                    where: {
                        fg_id_month_year: {
                            fg_id: fg.id,
                            month: forecast.month,
                            year: forecast.year,
                        },
                    },
                    create: {
                        fg_id: fg.id,
                        month: forecast.month,
                        year: forecast.year,
                        mean_absolute_error: 0,
                        safety_stock_quantity: safetyReserve,
                        safety_stock_ratio: 0,
                        z_value_used: 1.65,
                        additional_ratio: 0,
                        need_produce: needProduce,
                    },
                    update: {
                        safety_stock_quantity: safetyReserve,
                        safety_stock_ratio: 0,
                        additional_ratio: 0,
                        need_produce: needProduce,
                    },
                });
            }
        });
    } catch (err) {
        if (err instanceof BadRequestError || err instanceof NotFoundError) throw err;
        if (isPrismaUniqueError(err)) {
            throw new ConflictError("Forecast FG Others sedang diperbarui, coba lagi");
        }
        throw err;
    }

    return { message: "% Safety FG Others berhasil diperbarui." };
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
            if (existing.model_used === "PERCENTAGE") {
                throw new ConflictError(PERCENTAGE_MANUAL_EDIT_MESSAGE);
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

export const finalizeOthersForecastPeriod = async (
    db: ForecastMutationDb,
    data: Required<Pick<RequestForecastDTO, "month" | "year">>,
    actorEmail: string,
): Promise<ResponseForecastCountDTO> => {
    const month = Number(data.month);
    const year = Number(data.year);
    const result = await db.$transaction(async (tx) => {
        await tx.$queryRaw<Array<{ id: number }>>`
            SELECT f.id
            FROM "forecasts" AS f
            INNER JOIN "finish_goods" AS fg ON fg.id = f.fg_id
            WHERE f.month = ${month} AND f.year = ${year}
              AND f.status IN ('DRAFT', 'ADJUSTED')
              AND fg.is_others = TRUE
              AND fg.deleted_at IS NULL
              AND fg.status IN ('ACTIVE', 'FAVOURITE')
            ORDER BY f.fg_id ASC
            FOR UPDATE OF f
        `;
        return tx.forecast.updateMany({
            where: {
                month,
                year,
                status: { in: ["DRAFT", "ADJUSTED"] },
                fg: {
                    is_others: true,
                    deleted_at: null,
                    status: { in: ["ACTIVE", "FAVOURITE"] },
                },
            },
            data: { status: "FINALIZED", updated_by: actorEmail },
        });
    });
    return { count: result.count };
};
