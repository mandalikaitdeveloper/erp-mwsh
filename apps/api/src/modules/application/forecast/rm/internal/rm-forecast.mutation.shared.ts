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
import { assertRmWritable, lockWritableItem } from "./rm-write-eligibility.shared.js";
import {
    calculateNeedProduce,
    getTrend,
    resolveFinalForecast,
    roundForecastQuantity,
    type ForecastTrend,
} from "../../../../../lib/planning/forecast.formula.utils.js";
import { monthDate, shiftMonth } from "../../internal/forecast.period.utils.js";
import { loadOperationalRmStock } from "../../internal/forecast.stock.shared.js";

// S3b-2 (BR22): the manual update, the safety ratio, and the safety percentage still write old RM rows by slug.
// They move to `item_id` with the run. Until then the controller passes the id as `rm_slug`, so no item row changes here.
type LegacyRmSlug = { rm_slug: string };

export type ManualForecastRmRequest = LegacyRmSlug & Required<
    Pick<RequestForecastRmDTO, "month" | "year">
> &
    Pick<RequestForecastRmDTO, "final_forecast" | "additional_ratio">;

export type SafetyRatioRmRequest = LegacyRmSlug & Required<
    Pick<RequestForecastRmDTO, "month" | "year" | "add_ss_ratio">
>;

type LockedForecastRmRow = {
    base_forecast: Prisma.Decimal;
    additional_ratio: Prisma.Decimal | null;
    is_actionable: boolean;
    status: "DRAFT" | "ADJUSTED" | "FINALIZED";
};

type OthersForecastRowInput = {
    rm_id: string;
    month: number;
    year: number;
    base: number;
    final: number;
    additionalRatio: number;
    isActionable: boolean;
    needProduce: number;
    status: "DRAFT" | "ADJUSTED";
    trend: ForecastTrend;
    actorEmail: string;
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

const upsertOthersForecastRow = async (
    tx: Prisma.TransactionClient,
    input: OthersForecastRowInput,
): Promise<boolean> => {
    const forecastFor = monthDate(input.year, input.month);
    const updated = await tx.rMForecast.updateMany({
        where: {
            rm_id: input.rm_id,
            month: input.month,
            year: input.year,
            status: { not: "FINALIZED" },
        },
        data: {
            base_forecast: input.base,
            final_forecast: input.final,
            additional_ratio: input.additionalRatio,
            trend: input.trend,
            status: input.status,
            is_actionable: input.isActionable,
            need_produce: input.needProduce,
            adjusted_at: new Date(),
            updated_by: input.actorEmail,
        },
    });
    if (updated.count > 0) return true;

    const existing = await tx.rMForecast.findUnique({
        where: {
            rm_id_month_year: {
                rm_id: input.rm_id,
                month: input.month,
                year: input.year,
            },
        },
        select: { status: true },
    });
    if (existing) return false;

    await tx.rMForecast.create({
        data: {
            rm_id: input.rm_id,
            month: input.month,
            year: input.year,
            base_forecast: input.base,
            final_forecast: input.final,
            additional_ratio: input.additionalRatio,
            trend: input.trend,
            status: input.status,
            system_ratio: 0,
            absolute_error: null,
            mape: null,
            is_actionable: input.isActionable,
            need_produce: input.needProduce,
            forecast_for: forecastFor,
            generated_in: forecastFor,
            updated_by: input.actorEmail,
        },
    });
    return true;
};

const propagateOthersBaseForward = async (
    tx: Prisma.TransactionClient,
    rm_id: string,
    anchorMonth: number,
    anchorYear: number,
    base: number,
    actorEmail: string,
): Promise<void> => {
    const periods = Array.from({ length: 11 }, (_, i) =>
        shiftMonth(anchorYear, anchorMonth, i + 1),
    );
    const existing = await tx.rMForecast.findMany({
        where: {
            rm_id,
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
        await upsertOthersForecastRow(tx, {
            rm_id,
            month: period.month,
            year: period.year,
            base,
            final: base,
            additionalRatio: 0,
            isActionable: false,
            needProduce: 0,
            status: "DRAFT",
            trend: "STABLE",
            actorEmail,
        });
    }
};

export const updateManualRmForecast = async (
    db: ForecastRmMutationDb,
    body: ManualForecastRmRequest,
    actorEmail: string,
): Promise<ResponseForecastRmMutationDTO> => {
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
            const rm = await tx.rawMaterial.findFirst({
                where: { slug: body.rm_slug, deleted_at: null },
                select: { id: true, is_others: true },
            });
            if (!rm) throw new NotFoundError("RM tidak ditemukan / sudah dihapus");
            // D14: the mode check runs in this transaction, before the first lock or write.
            await assertRmWritable(tx, [rm]);
            const rm_id = rm.id;
            const isOthers = rm.is_others;
            const existing = await lockRmForecast(tx, rm_id, month, year);
            if (!existing && !isOthers)
                throw new NotFoundError("Forecast RM untuk periode ini belum di-run");
            if (existing?.status === "FINALIZED") {
                throw new ConflictError(
                    `Periode ${month}/${year} sudah di-finalize, reopen dulu`,
                );
            }
            const ss = await tx.rMSafetyStock.findFirst({
                where: { rm_id, month, year },
            });
            const ssRatio = ss ? Number(ss.safety_stock_ratio) : 0;
            const addSsRatio = ss ? Number(ss.additional_ratio) : 0;
            const currentStock = (await loadOperationalRmStock(tx, [rm_id], month, year)).get(rm_id) ?? 0;

            if (isOthers) {
                const resolvedBase = final_forecast ?? Number(existing?.base_forecast ?? 0);
                const resolvedRatio = additional_ratio ?? Number(existing?.additional_ratio ?? 0);
                const resolvedFinal = roundForecastQuantity(resolveFinalForecast(
                    true, resolvedBase, ssRatio, addSsRatio, resolvedRatio,
                ));
                const needProduce = roundForecastQuantity(calculateNeedProduce(true, resolvedFinal, currentStock));
                const written = await upsertOthersForecastRow(tx, {
                    rm_id,
                    month,
                    year,
                    base: resolvedBase,
                    final: resolvedFinal,
                    additionalRatio: resolvedRatio,
                    isActionable: true,
                    needProduce,
                    status: "ADJUSTED",
                    trend: getTrend(resolvedFinal, resolvedBase),
                    actorEmail,
                });
                if (!written) {
                    throw new ConflictError(
                        `Periode ${month}/${year} sudah di-finalize, reopen dulu`,
                    );
                }
                if (final_forecast !== undefined) {
                    await propagateOthersBaseForward(tx, rm_id, month, year, resolvedBase, actorEmail);
                }
                await tx.rMSafetyStock.updateMany({
                    where: { rm_id, month, year },
                    data: { need_produce: needProduce },
                });
                return;
            }

            const resolvedBase = Number(existing!.base_forecast);
            const resolvedRatio =
                additional_ratio ?? Number(existing!.additional_ratio ?? 0);
            const resolvedFinal =
                final_forecast !== undefined
                    ? final_forecast
                    : roundForecastQuantity(resolveFinalForecast(
                          existing!.is_actionable,
                          resolvedBase,
                          ssRatio,
                          addSsRatio,
                          resolvedRatio,
                      ));
            const needProduce = roundForecastQuantity(calculateNeedProduce(
                existing!.is_actionable,
                resolvedFinal,
                currentStock,
            ));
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
                "Forecast periode ini sedang diproses request lain, coba lagi",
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
    const month = Number(body.month);
    const year = Number(body.year);
    const add_ss_ratio = Number(body.add_ss_ratio);

    try {
        await db.$transaction(async (tx) => {
            const rm = await tx.rawMaterial.findFirst({
                where: { slug: body.rm_slug, deleted_at: null },
                select: { id: true, is_others: true },
            });
            if (!rm) throw new NotFoundError("RM tidak ditemukan / sudah dihapus");
            // D14: the mode check runs in this transaction, before the first lock or write.
            await assertRmWritable(tx, [rm]);
            const rm_id = rm.id;
            const isOthers = rm.is_others;
            const existing = await lockRmForecast(tx, rm_id, month, year);
            if (!existing && !isOthers)
                throw new NotFoundError("Forecast RM untuk periode ini belum di-run");
            if (existing?.status === "FINALIZED") {
                throw new ConflictError(
                    `Periode ${month}/${year} sudah di-finalize, reopen dulu`,
                );
            }
            const resolvedBase = Number(existing?.base_forecast ?? 0);
            const existingSs = await tx.rMSafetyStock.findUnique({
                where: { rm_id_month_year: { rm_id, month, year } },
            });
            const ssRatio = existingSs
                ? Number(existingSs.safety_stock_ratio)
                : 0;
            const manualRatio = Number(existing?.additional_ratio ?? 0);
            const resolvedFinal = roundForecastQuantity(resolveFinalForecast(
                existing?.is_actionable ?? true,
                resolvedBase,
                ssRatio,
                add_ss_ratio,
                manualRatio,
            ));
            const currentStock = (await loadOperationalRmStock(tx, [rm_id], month, year)).get(rm_id) ?? 0;
            const needProduce = roundForecastQuantity(calculateNeedProduce(
                existing?.is_actionable ?? true,
                resolvedFinal,
                currentStock,
            ));
            let written: boolean;
            if (isOthers && !existing) {
                written = await upsertOthersForecastRow(tx, {
                    rm_id,
                    month,
                    year,
                    base: resolvedBase,
                    final: resolvedFinal,
                    additionalRatio: manualRatio,
                    isActionable: true,
                    needProduce,
                    status: "ADJUSTED",
                    trend: getTrend(resolvedFinal, resolvedBase),
                    actorEmail,
                });
            } else {
                written = (await tx.rMForecast.updateMany({
                    where: { rm_id, month, year, status: { not: "FINALIZED" } },
                    data: {
                        final_forecast: resolvedFinal,
                        need_produce: needProduce,
                        status: "ADJUSTED",
                        adjusted_at: new Date(),
                        updated_by: actorEmail,
                    },
                })).count > 0;
            }
            if (!written)
                throw new ConflictError(
                    `Periode ${month}/${year} sudah di-finalize, reopen dulu`,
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
        });
    } catch (err) {
        if (err instanceof ConflictError) throw err;
        if (isPrismaUniqueError(err))
            throw new ConflictError(
                "Forecast periode ini sedang diproses request lain, coba lagi",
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
              AND item_id IS NOT NULL
            ORDER BY item_id ASC
            FOR UPDATE
        `;
        // N3, D14: lock order is rm_forecasts first, then the active buffer. FOR SHARE makes a concurrent
        // activation wait for this transaction, so the snapshot is the buffer that was active here.
        const buffers = await tx.$queryRaw<Array<{ percentage: Prisma.Decimal }>>`
            SELECT percentage FROM "rm_forecast_buffers"
            WHERE is_active = true
            FOR SHARE
        `;
        const snapshot = buffers[0]?.percentage ?? null;
        return tx.$executeRaw`
            UPDATE "rm_forecasts"
            SET status = 'FINALIZED'::"ForecastStatus",
                buffer_percentage_snapshot = ${snapshot}::numeric,
                updated_by = ${actorEmail}, updated_at = NOW() AT TIME ZONE 'UTC'
            WHERE month = ${month} AND year = ${year}
              AND status IN ('DRAFT', 'ADJUSTED')
              AND item_id IS NOT NULL
        `;
    });
    return { count: result };
};

// Reverses finalize for an RM period: rows return to ADJUSTED when a manual
// adjustment was recorded (adjusted_at), otherwise DRAFT, so manual edits,
// planning overrides and re-runs are accepted again.
export const unfinalizeForecastRmPeriod = async (
    db: ForecastRmMutationDb,
    data: Required<Pick<RequestForecastRmDTO, "month" | "year">>,
    actorEmail: string,
): Promise<ResponseForecastRmCountDTO> => {
    const month = Number(data.month);
    const year = Number(data.year);
    const count = await db.$transaction(async (tx) => {
        await tx.$queryRaw<Array<{ id: number }>>`
            SELECT id FROM "rm_forecasts"
            WHERE month = ${month} AND year = ${year}
              AND status = 'FINALIZED'
              AND item_id IS NOT NULL
            ORDER BY item_id ASC
            FOR UPDATE
        `;
        return tx.$executeRaw`
            UPDATE "rm_forecasts"
            SET status = CASE WHEN adjusted_at IS NULL THEN 'DRAFT'::"ForecastStatus" ELSE 'ADJUSTED'::"ForecastStatus" END,
                buffer_percentage_snapshot = NULL,
                updated_by = ${actorEmail}, updated_at = NOW() AT TIME ZONE 'UTC'
            WHERE month = ${month} AND year = ${year}
              AND status = 'FINALIZED'
              AND item_id IS NOT NULL
        `;
    });
    return { count };
};

export type TotalNeedHorizonRmRequest = Required<
    Pick<RequestForecastRmDTO, "item_id" | "total_need_horizon">
>;

// Persists the per-item Total Need horizon: upserts the item's forecast_param row so the chosen horizon survives
// reloads (BR25: one row per item). The value is capped 1..12 by the shared schema.
export const upsertTotalNeedHorizonRm = async (
    db: ForecastRmMutationDb,
    body: TotalNeedHorizonRmRequest,
    _actorEmail: string,
): Promise<ResponseForecastRmMutationDTO> => {
    const horizon = Number(body.total_need_horizon);
    await db.$transaction(async (tx) => {
        // D14: the eligibility check runs in this transaction, before the write.
        const item = await lockWritableItem(tx, body.item_id);
        await tx.rawMaterialForecastParam.upsert({
            where: { item_id: item.id },
            create: { item_id: item.id, item_type: item.type, total_need_horizon: horizon },
            update: { total_need_horizon: horizon },
        });
    });
    return { message: "Horizon Total Need berhasil disimpan." };
};

export type SafetyPercentageRmRequest = LegacyRmSlug & Required<
    Pick<RequestForecastRmDTO, "safety_percentage">
>;

export const upsertSafetyPercentageRm = async (
    db: ForecastRmMutationDb,
    body: SafetyPercentageRmRequest,
    _actorEmail: string,
): Promise<ResponseForecastRmMutationDTO> => {
    // raw_material_forecast_params tidak punya updated_by; audit dicatat logActivity di controller.
    const safetyPercentage = Number(body.safety_percentage);
    await db.$transaction(async (tx) => {
        const rm = await tx.rawMaterial.findFirst({
            where: { slug: body.rm_slug, deleted_at: null },
            select: { id: true, is_others: true },
        });
        if (!rm) throw new NotFoundError("RM tidak ditemukan / sudah dihapus");
        // D14: the mode check runs in this transaction, before the write.
        await assertRmWritable(tx, [rm]);
        await tx.rawMaterialForecastParam.upsert({
            where: { rm_id: rm.id },
            create: { rm_id: rm.id, safety_percentage: safetyPercentage },
            update: { safety_percentage: safetyPercentage },
        });
    });
    return { message: "% Safety berhasil disimpan." };
};
