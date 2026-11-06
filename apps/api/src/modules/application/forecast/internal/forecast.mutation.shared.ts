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
} from "../../../../lib/planning/forecast.formula.utils.js";
import { assertForecastPeriodRange, monthDate, shiftMonth } from "./forecast.period.utils.js";
import {
    findFrozenMonths,
    lockForecastMonthsExclusive,
    lockForecastMonthsShared,
} from "./forecast.period-lock.shared.js";
import { loadOpeningFgStock } from "./forecast.stock.shared.js";
import { FORECAST_ELIGIBLE_FG_STATUSES } from "./forecast.types.shared.js";

const isEligibleForecastFgStatus = (status: string): boolean =>
    FORECAST_ELIGIBLE_FG_STATUSES.some((eligibleStatus) => eligibleStatus === status);

const openingStockFor = async (
    tx: Prisma.TransactionClient,
    fg_id: string,
    month: number,
    year: number,
): Promise<number> =>
    (await loadOpeningFgStock(tx, [fg_id], month, year)).get(fg_id) ?? 0;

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
    const frozen = await findFrozenMonths(tx, periods, true);
    const existingPeriods = new Set(existing.map((row) => `${row.year}|${row.month}`));
    for (const period of periods) {
        if (blocked.has(`${period.year}|${period.month}`)) continue;
        if (frozen.has(`${period.year}|${period.month}`) && !existingPeriods.has(`${period.year}|${period.month}`)) continue;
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
    assertForecastPeriodRange(year, month, fg.is_others && body.final_forecast !== undefined ? 12 : 1);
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
            // Others base edits also seed the next 11 months; lock every touched
            // month before the finish_goods row lock (lock order: advisory →
            // finish_goods → forecasts).
            await lockForecastMonthsShared(
                tx,
                fg.is_others && final_forecast !== undefined
                    ? Array.from({ length: 12 }, (_, index) => shiftMonth(year, month, index))
                    : [{ month, year }],
            );
            let lockedOthersFg = false;
            let safetyPercentage = Number(fg.forecast_param?.safety_percentage ?? 0);
            if (fg.is_others) {
                const [lockedFg] = await tx.$queryRaw<Array<{ id: string; is_others: boolean; status: string; deleted_at: Date | null }>>`
                    SELECT id, is_others, status, deleted_at FROM "finish_goods" WHERE id = ${fg_id} FOR UPDATE
                `;
                if (
                    !lockedFg ||
                    lockedFg.deleted_at !== null ||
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
            if (!existing && lockedOthersFg) {
                const frozen = await findFrozenMonths(tx, [{ month, year }], true);
                if (frozen.size > 0) {
                    throw new ConflictError(
                        `Periode ${month}/${year} sudah di-finalize, reopen dulu`,
                    );
                }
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
                const currentStock = await openingStockFor(tx, fg_id, month, year);
                // Others safety reserve is excluded from Need Produce (general
                // legacy formula); it stays on FGSafetyStock for display.
                const needProduce = calculateNeedProduce(
                    true,
                    base,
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
            const currentStock = await openingStockFor(tx, fg_id, month, year);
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
            const [lockedFg] = await tx.$queryRaw<Array<{ id: string; is_others: boolean; status: string; deleted_at: Date | null }>>`
                SELECT id, is_others, status, deleted_at FROM "finish_goods" WHERE id = ${fg.id} FOR UPDATE
            `;
            if (
                !lockedFg ||
                lockedFg.deleted_at !== null ||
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

            // Lock the complete candidate set in period order. Values returned
            // after waiting are the authoritative final quantities, never a
            // pre-lock findMany snapshot that a concurrent editor can replace.
            const forecasts = await tx.$queryRaw<Array<{
                month: number; year: number; final_forecast: Prisma.Decimal; is_actionable: boolean;
            }>>`
                SELECT month, year, final_forecast, is_actionable
                FROM "forecasts"
                WHERE fg_id = ${fg.id} AND status <> 'FINALIZED'
                ORDER BY year ASC, month ASC
                FOR UPDATE
            `;
            if (forecasts.length === 0) return;
            const setting = await tx.forecastSetting.findUnique({
                where: { id: 1 }, select: { safety_window_months: true },
            });
            const safetyWindow = setting?.safety_window_months ?? 4;
            const historyPeriods = new Map<string, { year: number; month: number }>();
            for (const forecast of forecasts) {
                for (let offset = 1; offset <= safetyWindow; offset += 1) {
                    const period = shiftMonth(forecast.year, forecast.month, -offset);
                    historyPeriods.set(`${period.year}|${period.month}`, period);
                }
            }
            const issuance = safetyPercentage > 0 ? await tx.fGIssuance.groupBy({
                by: ["year", "month"],
                where: { fg_id: fg.id, OR: [...historyPeriods.values()] },
                _sum: { qty: true },
            }) : [];
            const issuanceByPeriod = new Map(issuance.map((row) => [`${row.year}|${row.month}`, Number(row._sum.qty ?? 0)]));
            // One selected-period GOOD snapshot per location, preserving the existing
            // latest <= period semantics even when a later snapshot exists. REJECT is not operational stock.
            const stocks = await tx.$queryRaw<Array<{ year: number; month: number; qty: number }>>`
                SELECT p.year, p.month, COALESCE(SUM(latest.qty), 0)::float8 AS qty
                FROM (VALUES ${Prisma.join(forecasts.map((row) => Prisma.sql`(${row.year}::int, ${row.month}::int, ${monthDate(row.year, row.month)}::date)`))}) AS p(year, month, period_month)
                LEFT JOIN LATERAL (
                    SELECT DISTINCT ON (s.location_id) s.qty
                    FROM "fg_stocks" AS s
                    WHERE s.fg_id = ${fg.id} AND s.stock_condition = 'GOOD' AND s.period_month <= p.period_month
                    ORDER BY s.location_id, s.period_month DESC
                ) AS latest ON TRUE
                GROUP BY p.year, p.month
            `;
            const stockByPeriod = new Map(stocks.map((row) => [`${row.year}|${row.month}`, Math.max(0, Number(row.qty))]));
            const quantities = forecasts.map((forecast) => {
                let historyTotal = 0;
                for (let offset = 1; offset <= safetyWindow; offset += 1) {
                    const period = shiftMonth(forecast.year, forecast.month, -offset);
                    historyTotal += issuanceByPeriod.get(`${period.year}|${period.month}`) ?? 0;
                }
                return {
                    year: forecast.year, month: forecast.month,
                    safetyReserve: historyTotal / safetyWindow * safetyPercentage / 100,
                    needProduce: calculateNeedProduce(forecast.is_actionable, Number(forecast.final_forecast), stockByPeriod.get(`${forecast.year}|${forecast.month}`) ?? 0),
                };
            });
            // Bounded chunks remain within this single atomic transaction.
            for (let offset = 0; offset < quantities.length; offset += 500) {
                const chunk = quantities.slice(offset, offset + 500);
                const written = await tx.$queryRaw<Array<{ year: number; month: number }>>`
                    UPDATE "forecasts" AS f
                    SET need_produce = v.need_produce, updated_by = ${actorEmail}, updated_at = NOW() AT TIME ZONE 'UTC'
                    FROM (VALUES ${Prisma.join(chunk.map((row) => Prisma.sql`(${row.year}::int, ${row.month}::int, ${row.needProduce}::numeric)`))}) AS v(year, month, need_produce)
                    WHERE f.fg_id = ${fg.id} AND f.year = v.year AND f.month = v.month AND f.status <> 'FINALIZED'
                    RETURNING f.year, f.month
                `;
                const writtenPeriods = new Set(written.map((row) => `${row.year}|${row.month}`));
                const safetyRows = chunk.filter((row) => writtenPeriods.has(`${row.year}|${row.month}`));
                if (safetyRows.length === 0) continue;
                await tx.$executeRaw`
                    INSERT INTO "fg_safety_stocks" (fg_id, year, month, mean_absolute_error, safety_stock_quantity, safety_stock_ratio, z_value_used, additional_ratio, need_produce, created_at, updated_at)
                    VALUES ${Prisma.join(safetyRows.map((row) => Prisma.sql`(${fg.id}, ${row.year}, ${row.month}, 0, ${row.safetyReserve}, 0, 1.65, 0, ${row.needProduce}, NOW() AT TIME ZONE 'UTC', NOW() AT TIME ZONE 'UTC')`))}
                    ON CONFLICT (fg_id, month, year) DO UPDATE SET
                        safety_stock_quantity = EXCLUDED.safety_stock_quantity,
                        safety_stock_ratio = 0, additional_ratio = 0,
                        need_produce = EXCLUDED.need_produce, updated_at = NOW() AT TIME ZONE 'UTC'
                `;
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
        where: { slug: body.fg_slug, deleted_at: null, status: { in: [...FORECAST_ELIGIBLE_FG_STATUSES] } },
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
            const currentStock = await openingStockFor(tx, fg_id, month, year);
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

type FinalizedRow = {
    fg_id: string;
    model_used: string;
    base_forecast: Prisma.Decimal;
    final_forecast: Prisma.Decimal;
};

/**
 * Freeze Need Produce to the value the read projection returns right after a
 * finalize (max(0, gross M1 − opening stock)). Mirrors the same value into the
 * FGSafetyStock copy so sort order and the mirror never drift from the display.
 */
const syncFinalizedNeedProduce = async (
    tx: Prisma.TransactionClient,
    rows: FinalizedRow[],
    month: number,
    year: number,
): Promise<void> => {
    if (rows.length === 0) return;
    const stock = await loadOpeningFgStock(tx, rows.map((row) => row.fg_id), month, year);
    const values = rows.map((row) => {
        const gross = Number(row.model_used === "PERCENTAGE" ? row.base_forecast : row.final_forecast);
        return Prisma.sql`(${row.fg_id}::text, ${Math.max(0, gross - (stock.get(row.fg_id) ?? 0))}::numeric)`;
    });
    await tx.$executeRaw`
        UPDATE "forecasts" AS f
        SET need_produce = v.need_produce
        FROM (VALUES ${Prisma.join(values)}) AS v(fg_id, need_produce)
        WHERE f.fg_id = v.fg_id AND f.month = ${month} AND f.year = ${year}
    `;
    await tx.$executeRaw`
        UPDATE "fg_safety_stocks" AS s
        SET need_produce = v.need_produce, updated_at = NOW() AT TIME ZONE 'UTC'
        FROM (VALUES ${Prisma.join(values)}) AS v(fg_id, need_produce)
        WHERE s.fg_id = v.fg_id AND s.month = ${month} AND s.year = ${year}
    `;
};

const FINALIZED_ROW_RETURNING = Prisma.sql`
    RETURNING f.fg_id, f.model_used::text AS model_used, f.base_forecast, f.final_forecast
`;

export const finalizeForecastPeriod = async (
    db: ForecastMutationDb,
    data: Required<Pick<RequestForecastDTO, "month" | "year">>,
    actorEmail: string,
): Promise<ResponseForecastCountDTO> => {
    const month = Number(data.month);
    const year = Number(data.year);
    const count = await db.$transaction(async (tx) => {
        await lockForecastMonthsExclusive(tx, { month, year });
        await tx.$queryRaw<Array<{ id: number }>>`
            SELECT id FROM "forecasts"
            WHERE month = ${month} AND year = ${year}
              AND status IN ('DRAFT', 'ADJUSTED')
            ORDER BY fg_id ASC
            FOR UPDATE
        `;
        const rows = await tx.$queryRaw<FinalizedRow[]>`
            UPDATE "forecasts" AS f
            SET status = 'FINALIZED', updated_by = ${actorEmail}, updated_at = NOW() AT TIME ZONE 'UTC',
                is_others_snapshot = fg.is_others,
                safety_percentage_snapshot = COALESCE(p.safety_percentage, 0),
                distribution_percentage_snapshot = CASE WHEN f.model_used = 'PERCENTAGE' THEN COALESCE(p.distribution_percentage, 0) ELSE f.distribution_percentage_snapshot END,
                reference_distribution_percentage_snapshot = CASE WHEN f.model_used = 'PERCENTAGE' THEN p.reference_distribution_percentage ELSE f.reference_distribution_percentage_snapshot END
            FROM "finish_goods" AS fg
            LEFT JOIN "finish_good_forecast_params" AS p ON p.fg_id = fg.id
            WHERE fg.id = f.fg_id AND f.month = ${month} AND f.year = ${year}
              AND f.status IN ('DRAFT', 'ADJUSTED')
            ${FINALIZED_ROW_RETURNING}
        `;
        await syncFinalizedNeedProduce(tx, rows, month, year);
        return rows.length;
    });
    return { count };
};

export const finalizeOthersForecastPeriod = async (
    db: ForecastMutationDb,
    data: Required<Pick<RequestForecastDTO, "month" | "year">>,
    actorEmail: string,
): Promise<ResponseForecastCountDTO> => {
    const month = Number(data.month);
    const year = Number(data.year);
    const count = await db.$transaction(async (tx) => {
        await lockForecastMonthsExclusive(tx, { month, year });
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
        const rows = await tx.$queryRaw<FinalizedRow[]>`
            UPDATE "forecasts" AS f
            SET status = 'FINALIZED', updated_by = ${actorEmail}, updated_at = NOW() AT TIME ZONE 'UTC',
                is_others_snapshot = TRUE,
                safety_percentage_snapshot = COALESCE(p.safety_percentage, 0)
            FROM "finish_goods" AS fg
            LEFT JOIN "finish_good_forecast_params" AS p ON p.fg_id = fg.id
            WHERE fg.id = f.fg_id AND f.month = ${month} AND f.year = ${year}
              AND f.status IN ('DRAFT', 'ADJUSTED')
              AND fg.is_others = TRUE
              AND fg.deleted_at IS NULL
              AND fg.status IN ('ACTIVE', 'FAVOURITE')
            ${FINALIZED_ROW_RETURNING}
        `;
        await syncFinalizedNeedProduce(tx, rows, month, year);
        return rows.length;
    });
    return { count };
};

// Unfinalize mirrors finalize scope: General covers every FINALIZED row of the
// period, Others only rows captured as Others. Rows return to ADJUSTED when a
// manual adjustment was recorded (adjusted_at), otherwise DRAFT. The freeze
// snapshot is cleared so the period reads live again; Percentage snapshots are
// left in place (only read while FINALIZED, overwritten by the next run).
export const unfinalizeForecastPeriod = async (
    db: ForecastMutationDb,
    data: Required<Pick<RequestForecastDTO, "month" | "year">>,
    actorEmail: string,
): Promise<ResponseForecastCountDTO> => {
    const month = Number(data.month);
    const year = Number(data.year);
    const count = await db.$transaction(async (tx) => {
        await lockForecastMonthsExclusive(tx, { month, year });
        await tx.$queryRaw<Array<{ id: number }>>`
            SELECT id FROM "forecasts"
            WHERE month = ${month} AND year = ${year}
              AND status = 'FINALIZED'
            ORDER BY fg_id ASC
            FOR UPDATE
        `;
        return tx.$executeRaw`
            UPDATE "forecasts"
            SET status = CASE WHEN adjusted_at IS NULL THEN 'DRAFT'::"ForecastStatus" ELSE 'ADJUSTED'::"ForecastStatus" END,
                is_others_snapshot = NULL, updated_by = ${actorEmail}, updated_at = NOW() AT TIME ZONE 'UTC'
            WHERE month = ${month} AND year = ${year}
              AND status = 'FINALIZED'
        `;
    });
    return { count };
};

export const unfinalizeOthersForecastPeriod = async (
    db: ForecastMutationDb,
    data: Required<Pick<RequestForecastDTO, "month" | "year">>,
    actorEmail: string,
): Promise<ResponseForecastCountDTO> => {
    const month = Number(data.month);
    const year = Number(data.year);
    const count = await db.$transaction(async (tx) => {
        await lockForecastMonthsExclusive(tx, { month, year });
        await tx.$queryRaw<Array<{ id: number }>>`
            SELECT f.id
            FROM "forecasts" AS f
            INNER JOIN "finish_goods" AS fg ON fg.id = f.fg_id
            WHERE f.month = ${month} AND f.year = ${year}
              AND f.status = 'FINALIZED'
              AND COALESCE(f.is_others_snapshot, fg.is_others) = TRUE
            ORDER BY f.fg_id ASC
            FOR UPDATE OF f
        `;
        return tx.$executeRaw`
            UPDATE "forecasts" AS f
            SET status = CASE WHEN f.adjusted_at IS NULL THEN 'DRAFT'::"ForecastStatus" ELSE 'ADJUSTED'::"ForecastStatus" END,
                is_others_snapshot = NULL, updated_by = ${actorEmail}, updated_at = NOW() AT TIME ZONE 'UTC'
            FROM "finish_goods" AS fg
            WHERE fg.id = f.fg_id
              AND f.month = ${month} AND f.year = ${year}
              AND f.status = 'FINALIZED'
              AND COALESCE(f.is_others_snapshot, fg.is_others) = TRUE
        `;
    });
    return { count };
};
