import prisma from "../../../config/prisma.js";
import { logActivityForTransaction } from "../../../lib/activity-logger.js";
import { Prisma } from "@prisma/client";
import {
    BadRequestError,
    NotFoundError,
    ConflictError,
} from "../../../lib/errors.js";
import { isPrismaUniqueError } from "../../../lib/prisma-errors.js";
import type {
    RequestForecastDTO,
    QueryForecastDTO,
    ResponseForecastDTO,
    ResponseForecastRunDTO,
    ResponseForecastResetDTO,
    ResponseForecastCountDTO,
    ResponseForecastMutationDTO,
    RequestForecastSettingDTO,
    ResponseForecastSettingDTO,
} from "./forecast.schema.js";
import type { PaginatedResponse } from "../../../types/index.js";
import { GetPagination } from "../../../lib/utils/pagination.js";
import type {
    ForecastPeriod,
    ForecastPeriodKey,
    SalesHistoryTuple,
    SelectedFG,
} from "./internal/forecast.types.shared.js";
import {
    FG_SELECT,
    FORECAST_ELIGIBLE_FG_STATUSES,
    ZERO_SALES_HISTORY,
} from "./internal/forecast.types.shared.js";
import {
    buildForecastKeyWhere,
    buildSafetyStockResetWhere,
    monthDate,
    periodForward,
    resettablePeriod,
    shiftMonth,
} from "./internal/forecast.period.utils.js";
import {
    SYSTEM_RATIO_MAX,
    SYSTEM_RATIO_MIN,
    calculateNeedProduce,
    getTrend,
    resolveFinalForecast,
} from "./internal/forecast.formula.utils.js";
import {
    groupRowsByFg,
    prepareRunCandidates,
    processRunChunk,
} from "./internal/forecast.run.shared.js";
import {
    buildForecastResponse,
    buildSalesHistoryMap,
    type SafetyStockRow,
} from "./internal/forecast.mapper.utils.js";

export { buildSafetyStockResetWhere } from "./internal/forecast.period.utils.js";

const DEFAULT_FORECAST_HORIZON = 4;
const FORECAST_RUN_CHUNK_SIZE = 500;
const FORECAST_RUN_TRANSACTION_TIMEOUT_MS = 120_000;

const getSetting = async () => {
    const setting = await prisma.forecastSetting.findUnique({
        where: { id: 1 },
    });
    return setting ?? { use_lead_time: false };
};

type LockedForecastRow = {
    base_forecast: Prisma.Decimal;
    additional_ratio: Prisma.Decimal | null;
    is_actionable: boolean;
    status: "DRAFT" | "ADJUSTED" | "FINALIZED";
};

const lockForecast = async (
    tx: Prisma.TransactionClient,
    fg_id: string,
    month: number,
    year: number,
): Promise<LockedForecastRow | null> => {
    const [forecast] = await tx.$queryRaw<LockedForecastRow[]>`
        SELECT base_forecast, additional_ratio, is_actionable, status
        FROM "forecasts"
        WHERE fg_id = ${fg_id}
          AND month = ${month}
          AND year = ${year}
        FOR UPDATE
    `;
    return forecast ?? null;
};

const fetchSalesHistory = async (
    fgIds: string[],
    startYear: number,
    startMonth: number,
): Promise<Map<string, SalesHistoryTuple>> => {
    const periods: [ForecastPeriod, ForecastPeriod, ForecastPeriod] = [
        shiftMonth(startYear, startMonth, -3),
        shiftMonth(startYear, startMonth, -2),
        shiftMonth(startYear, startMonth, -1),
    ];
    const result = new Map<string, SalesHistoryTuple>();
    if (fgIds.length === 0) return result;
    const rows = await prisma.fGIssuance.groupBy({
        by: ["fg_id", "year", "month"] as ["fg_id", "year", "month"],
        _sum: { qty: true },
        where: {
            fg_id: { in: fgIds },
            OR: periods.map((p) => ({ year: p.year, month: p.month })),
        },
    });
    return buildSalesHistoryMap(fgIds, periods, rows);
};

export const run = async (
    body: Pick<RequestForecastDTO, "fg_slug" | "horizon" | "model_used"> &
        Required<Pick<RequestForecastDTO, "start_month" | "start_year">>,
    actorEmail: string,
): Promise<ResponseForecastRunDTO> => {
    const fg_slug = body.fg_slug;
    const start_year = Number(body.start_year);
    const start_month = Number(body.start_month);
    const horizon = Number(body.horizon ?? DEFAULT_FORECAST_HORIZON);
    const model_used = body.model_used ?? "AUTO";

    const anchor = shiftMonth(start_year, start_month, -1);
    const monthsRange = Array.from({ length: horizon }, (_, i: number) =>
        shiftMonth(start_year, start_month, i),
    );

    const fgs: SelectedFG[] = fg_slug
        ? await prisma.finishGood.findMany({
              where: {
                  slug: fg_slug,
                  deleted_at: null,
                  status: { in: [...FORECAST_ELIGIBLE_FG_STATUSES] },
              },
              select: FG_SELECT,
          })
        : await prisma.finishGood.findMany({
              where: {
                  deleted_at: null,
                  status: { in: [...FORECAST_ELIGIBLE_FG_STATUSES] },
              },
              select: FG_SELECT,
          });

    if (fgs.length === 0)
        throw new NotFoundError("FG tidak ditemukan / tidak aktif");
    const fgIds = fgs.map((f) => f.id);

    const histMonths = 14;
    const histPeriods = Array.from({ length: histMonths }, (_, i) =>
        shiftMonth(anchor.year, anchor.month, -(histMonths - 1) + i),
    );

    const [issuanceRows, currentStockRows, existingForecasts, setting] =
        await Promise.all([
            prisma.fGIssuance.groupBy({
                by: ["fg_id", "year", "month"] as ["fg_id", "year", "month"],
                _sum: { qty: true },
                where: {
                    fg_id: { in: fgIds },
                    OR: histPeriods.map((p) => ({
                        year: p.year,
                        month: p.month,
                    })),
                },
            }),
            prisma.fGStock.groupBy({
                by: ["fg_id"] as ["fg_id"],
                _sum: { qty: true },
                where: {
                    fg_id: { in: fgIds },
                    period_month: monthDate(start_year, start_month),
                },
            }),
            prisma.forecast.findMany({
                where: {
                    fg_id: { in: fgIds },
                    OR: monthsRange.map((m) => ({
                        year: m.year,
                        month: m.month,
                    })),
                },
                select: {
                    fg_id: true,
                    month: true,
                    year: true,
                    additional_ratio: true,
                },
            }),
            getSetting(),
        ]);

    const issuanceMap = new Map<string, number>();
    for (const row of issuanceRows) {
        issuanceMap.set(
            `${row.fg_id}|${row.year}|${row.month}`,
            Number(row._sum.qty ?? 0),
        );
    }
    const stockMap = new Map<string, number>(
        currentStockRows.map(
            (r) => [r.fg_id, Number(r._sum.qty ?? 0)] as [string, number],
        ),
    );
    const addRatioMap = new Map<string, number>();
    for (const f of existingForecasts) {
        addRatioMap.set(
            `${f.fg_id}|${f.month}|${f.year}`,
            Number(f.additional_ratio ?? 0),
        );
    }

    const { batch, ssSeed, skippedFgIds, skippedReasons } =
        prepareRunCandidates({
            fgs,
            isTargetedRun: Boolean(fg_slug),
            anchor,
            histPeriods,
            monthsRange,
            horizon,
            modelUsed: model_used,
            useLeadTime: setting.use_lead_time,
            issuanceMap,
            stockMap,
        });

    if (batch.length === 0) {
        const allRatioOverflow = skippedFgIds.every(
            (code) => skippedReasons.get(code) === "SYSTEM_RATIO_OUT_OF_RANGE",
        );
        if (allRatioOverflow) {
            throw new BadRequestError(
                `Semua FG dilewati karena system ratio di luar batas ${SYSTEM_RATIO_MIN} sampai ${SYSTEM_RATIO_MAX} (${skippedFgIds.length} FG)`,
            );
        }
        throw new BadRequestError(
            `Tidak ada data issuance pada bulan anchor ${anchor.month}/${anchor.year}`,
        );
    }

    const generatedIn = new Date();
    generatedIn.setUTCHours(0, 0, 0, 0);
    const generatedInStr = generatedIn.toISOString().slice(0, 10);

    const fgIdsForRun = [...new Set(batch.map((r) => r.fg_id))].sort();
    const rowsByFg = groupRowsByFg(batch);

    let processedRecordCount = 0;
    let processedFgCount = 0;

    let firstChunkError: unknown = null;
    for (let i = 0; i < fgIdsForRun.length; i += FORECAST_RUN_CHUNK_SIZE) {
        const chunk = fgIdsForRun.slice(i, i + FORECAST_RUN_CHUNK_SIZE);
        try {
            const chunkResult = await prisma.$transaction(
                (tx) =>
                    processRunChunk({
                        tx,
                        chunkFgIds: chunk,
                        isTargetedRun: Boolean(fg_slug),
                        rowsByFg,
                        safetyStockSeeds: ssSeed,
                        existingAdditionalRatios: addRatioMap,
                        monthsRange,
                        startMonth: start_month,
                        startYear: start_year,
                        generatedIn: generatedInStr,
                        actorEmail,
                    }),
                { timeout: FORECAST_RUN_TRANSACTION_TIMEOUT_MS },
            );
            processedRecordCount += chunkResult.recordCount;
            processedFgCount += chunkResult.fgCount;
            for (const skippedId of chunkResult.skippedFgIds) {
                const skippedFg = fgs.find((fg) => fg.id === skippedId);
                skippedFgIds.push(skippedFg?.code ?? skippedId);
            }
        } catch (err) {
            if (fg_slug && err instanceof NotFoundError) throw err;
            // Prior chunks already committed and persist. Fail-fast: stop and
            // surface a clear, explainable error with counts committed so far.
            firstChunkError = err;
            break;
        }
    }

    if (firstChunkError) {
        throw new Error(
            `Forecast global run gagal pada sebagian FG (sudah tersimpan ${processedRecordCount} record / ${processedFgCount} FG): ${
                firstChunkError instanceof Error
                    ? firstChunkError.message
                    : String(firstChunkError)
            }`,
        );
    }

    return {
        message: `Forecast berhasil disimpan: ${processedRecordCount} record.`,
        processed_fg_count: processedFgCount,
        processed_record_count: processedRecordCount,
        skipped_fg_count: skippedFgIds.length,
        skipped_fgs: skippedFgIds,
    };
};

const buildFGSearchWhere = (
    query: QueryForecastDTO,
): Prisma.FinishGoodWhereInput => ({
    deleted_at: null,
    status: { in: [...FORECAST_ELIGIBLE_FG_STATUSES] },
    ...(query.search && {
        OR: [
            { name: { contains: query.search, mode: "insensitive" as const } },
            {
                code: {
                    startsWith: query.search,
                    mode: "insensitive" as const,
                },
            },
        ],
    }),
});

export const get = async (
    query: QueryForecastDTO,
): Promise<PaginatedResponse<ResponseForecastDTO, QueryForecastDTO>> => {
    const now = new Date();
    const anchorMonth =
        query.start_month !== undefined
            ? Number(query.start_month)
            : now.getUTCMonth() + 1;
    const anchorYear =
        query.start_year !== undefined
            ? Number(query.start_year)
            : now.getUTCFullYear();
    const horizon = Number(query.horizon ?? DEFAULT_FORECAST_HORIZON);
    const monthsWindow = Array.from({ length: horizon }, (_, i) =>
        shiftMonth(anchorYear, anchorMonth, i),
    );
    const { skip, take } = GetPagination(
        Number(query.page ?? 1),
        Number(query.take ?? 25),
    );
    const page = Number(query.page ?? 1);
    const fgWhere = buildFGSearchWhere(query);

    let fgIds: string[];
    let total: number;

    if (query.sortBy === "need_produce") {
        const forecastWhere: Prisma.ForecastWhereInput = {
            year: anchorYear,
            month: anchorMonth,
            ...(query.status && { status: query.status }),
            fg: fgWhere,
        };
        total = await prisma.forecast.count({ where: forecastWhere });
        if (total === 0) return { items: [], total: 0, page, take, query };
        const forecastPage = await prisma.forecast.findMany({
            where: forecastWhere,
            skip,
            take,
            orderBy: [
                { need_produce: query.sortOrder ?? "asc" },
                { fg_id: "asc" },
            ],
            select: { fg_id: true },
        });
        fgIds = forecastPage.map((p) => p.fg_id);
    } else if (query.status) {
        const forecastWhere: Prisma.ForecastWhereInput = {
            year: anchorYear,
            month: anchorMonth,
            status: query.status,
            fg: fgWhere,
        };
        total = await prisma.forecast.count({ where: forecastWhere });
        if (total === 0) return { items: [], total: 0, page, take, query };
        // sortBy === "need_produce" is fully handled by the branch above, so
        // this can only ever be "code" — ordering directly on it (no fallback)
        // makes that reachability explicit instead of implying otherwise.
        const forecastPage = await prisma.forecast.findMany({
            where: forecastWhere,
            skip,
            take,
            orderBy: { fg: { code: query.sortOrder ?? "asc" } },
            select: { fg_id: true },
        });
        fgIds = forecastPage.map((p) => p.fg_id);
    } else {
        total = await prisma.finishGood.count({ where: fgWhere });
        if (total === 0) return { items: [], total: 0, page, take, query };
        const fgPage = await prisma.finishGood.findMany({
            where: fgWhere,
            skip,
            take,
            orderBy: { [query.sortBy ?? "code"]: query.sortOrder ?? "asc" },
            select: { id: true },
        });
        fgIds = fgPage.map((p) => p.id);
    }

    const fgs = await prisma.finishGood.findMany({
        where: { id: { in: fgIds } },
        select: { ...FG_SELECT },
    });
    const fgById = new Map(fgs.map((f) => [f.id, f]));
    const orderedFgs = fgIds
        .map((id) => fgById.get(id))
        .filter((f): f is SelectedFG => f !== undefined);

    const windowPeriods = monthsWindow.map((m) => ({
        year: m.year,
        month: m.month,
    }));

    const [forecasts, safetyStocks, currentStockRows, salesHistoryMap] =
        await Promise.all([
            prisma.forecast.findMany({
                where: {
                    fg_id: { in: fgIds },
                    OR: windowPeriods.map((m) => ({
                        year: m.year,
                        month: m.month,
                    })),
                },
            }),
            prisma.fGSafetyStock.findMany({
                where: {
                    fg_id: { in: fgIds },
                    OR: windowPeriods.map((m) => ({
                        year: m.year,
                        month: m.month,
                    })),
                },
            }),
            prisma.fGStock.groupBy({
                by: ["fg_id"] as ["fg_id"],
                _sum: { qty: true },
                where: {
                    fg_id: { in: fgIds },
                    period_month: monthDate(anchorYear, anchorMonth),
                },
            }),
            fetchSalesHistory(fgIds, anchorYear, anchorMonth),
        ]);

    const forecastsByFg = new Map<string, typeof forecasts>();
    for (const f of forecasts) {
        const arr = forecastsByFg.get(f.fg_id) ?? [];
        arr.push(f);
        forecastsByFg.set(f.fg_id, arr);
    }
    const ssByFgPeriod = new Map<string, Map<string, SafetyStockRow>>();
    for (const s of safetyStocks) {
        const inner =
            ssByFgPeriod.get(s.fg_id) ?? new Map<string, SafetyStockRow>();
        inner.set(`${s.month}|${s.year}`, s);
        ssByFgPeriod.set(s.fg_id, inner);
    }
    const stockByFg = new Map<string, number>(
        currentStockRows.map(
            (r) => [r.fg_id, Number(r._sum.qty ?? 0)] as [string, number],
        ),
    );

    const items: ResponseForecastDTO[] = orderedFgs.map((fg) =>
        buildForecastResponse(
            fg,
            monthsWindow,
            forecastsByFg.get(fg.id) ?? [],
            ssByFgPeriod.get(fg.id) ?? new Map(),
            salesHistoryMap.get(fg.id) ?? ZERO_SALES_HISTORY,
            stockByFg.get(fg.id) ?? 0,
        ),
    );

    return { items, total, page, take, query };
};

export const detail = async (
    fg_slug: string,
    month: number,
    year: number,
    horizon = DEFAULT_FORECAST_HORIZON,
): Promise<ResponseForecastDTO> => {
    const fg = await prisma.finishGood.findFirst({
        where: {
            slug: fg_slug,
            deleted_at: null,
            status: { in: [...FORECAST_ELIGIBLE_FG_STATUSES] },
        },
        select: { ...FG_SELECT },
    });
    if (!fg) throw new NotFoundError("FG tidak ditemukan / tidak aktif");

    const fg_id = fg.id;
    const anchorForecast = await prisma.forecast.findFirst({
        where: { fg_id, month, year },
    });
    if (!anchorForecast)
        throw new NotFoundError("Forecast untuk periode ini belum di-run");

    const monthsWindow = Array.from({ length: horizon }, (_, i) =>
        shiftMonth(year, month, i),
    );
    const windowPeriods = monthsWindow.map((m) => ({
        year: m.year,
        month: m.month,
    }));

    const [forecasts, safetyStocks, currentStockRows, salesHistoryMap] =
        await Promise.all([
            prisma.forecast.findMany({
                where: {
                    fg_id,
                    OR: windowPeriods.map((m) => ({
                        year: m.year,
                        month: m.month,
                    })),
                },
            }),
            prisma.fGSafetyStock.findMany({
                where: {
                    fg_id,
                    OR: windowPeriods.map((m) => ({
                        year: m.year,
                        month: m.month,
                    })),
                },
            }),
            prisma.fGStock.groupBy({
                by: ["fg_id"] as ["fg_id"],
                _sum: { qty: true },
                where: { fg_id, period_month: monthDate(year, month) },
            }),
            fetchSalesHistory([fg_id], year, month),
        ]);

    const ssByPeriod = new Map<string, SafetyStockRow>();
    for (const s of safetyStocks) {
        ssByPeriod.set(`${s.month}|${s.year}`, s);
    }

    return buildForecastResponse(
        fg,
        monthsWindow,
        forecasts,
        ssByPeriod,
        salesHistoryMap.get(fg_id) ?? ZERO_SALES_HISTORY,
        Number(currentStockRows[0]?._sum.qty ?? 0),
    );
};

export const updateManual = async (
    body: Required<Pick<RequestForecastDTO, "fg_slug" | "month" | "year">> &
        Pick<RequestForecastDTO, "final_forecast" | "additional_ratio">,
    actorEmail: string,
): Promise<ResponseForecastMutationDTO> => {
    const fg = await prisma.finishGood.findFirst({ where: { slug: body.fg_slug, deleted_at: null }, select: { id: true } });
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
        await prisma.$transaction(async (tx) => {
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

export const upsertSafetyRatio = async (
    body: Required<
        Pick<RequestForecastDTO, "fg_slug" | "month" | "year" | "add_ss_ratio">
    >,
    actorEmail: string,
): Promise<ResponseForecastMutationDTO> => {
    const fg = await prisma.finishGood.findFirst({ where: { slug: body.fg_slug, deleted_at: null }, select: { id: true } });
    if (!fg) throw new NotFoundError("FG tidak ditemukan / sudah dihapus");
    const fg_id = fg.id;
    const month = Number(body.month);
    const year = Number(body.year);
    const add_ss_ratio = Number(body.add_ss_ratio);

    try {
        await prisma.$transaction(async (tx) => {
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

export const finalize = async (
    data: Required<Pick<RequestForecastDTO, "month" | "year">>,
    actorEmail: string,
): Promise<ResponseForecastCountDTO> => {
    const month = Number(data.month);
    const year = Number(data.year);
    const result = await prisma.$transaction(async (tx) => {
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

export const deleteByPeriod = async (
    data: Required<Pick<QueryForecastDTO, "month" | "year">>,
    actorEmail: string,
): Promise<ResponseForecastResetDTO> => {
    const month = Number(data.month);
    const year = Number(data.year);
    return prisma.$transaction(async (tx) => {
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

export const resetByFg = async (
    fg_slug: string,
    month: number,
    year: number,
    actorEmail: string,
): Promise<ResponseForecastResetDTO> => {
    const fg = await prisma.finishGood.findFirst({ where: { slug: fg_slug, deleted_at: null }, select: { id: true } });
    if (!fg) throw new NotFoundError("FG tidak ditemukan / sudah dihapus");
    const fg_id = fg.id;
    return prisma.$transaction(async (tx) => {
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
            `Forecast Reset FG: ${fg_slug} - ${result.forecast} forecast, ${result.safety_stock} safety stock removed, ${result.skipped_count} dilewati`,
        );
        return result;
    });
};

export const bulkReset = async (
    fg_slugs: string[],
    month: number,
    year: number,
    actorEmail: string,
): Promise<ResponseForecastResetDTO> => {
    const requestedFgSlugs = [...new Set(fg_slugs)];
    const fgs = await prisma.finishGood.findMany({
        where: { slug: { in: requestedFgSlugs }, deleted_at: null },
        select: { id: true },
    });
    const requestedFgIds = fgs.map((fg) => fg.id);
    return prisma.$transaction(async (tx) => {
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

export const getSettingResponse =
    async (): Promise<ResponseForecastSettingDTO> => {
        let setting: {
            use_lead_time: boolean;
            updated_by: string | null;
            updated_at: Date;
        };
        try {
            setting = await prisma.forecastSetting.upsert({
                where: { id: 1 },
                create: { id: 1, use_lead_time: false },
                update: {},
            });
        } catch (err) {
            if (isPrismaUniqueError(err)) {
                setting = await prisma.forecastSetting.findUniqueOrThrow({
                    where: { id: 1 },
                });
            } else {
                throw err;
            }
        }
        return {
            use_lead_time: setting.use_lead_time,
            updated_by: setting.updated_by,
            updated_at: setting.updated_at,
        };
    };

export const updateSetting = async (
    body: RequestForecastSettingDTO,
    actorEmail: string,
): Promise<ResponseForecastSettingDTO> => {
    let setting: {
        use_lead_time: boolean;
        updated_by: string | null;
        updated_at: Date;
    };
    try {
        setting = await prisma.$transaction(async (tx) =>
            tx.forecastSetting.upsert({
                where: { id: 1 },
                create: {
                    id: 1,
                    use_lead_time: body.use_lead_time,
                    updated_by: actorEmail,
                },
                update: {
                    use_lead_time: body.use_lead_time,
                    updated_by: actorEmail,
                },
            }),
        );
    } catch (err) {
        if (isPrismaUniqueError(err)) {
            // The loser of a concurrent first-create race still owns a write —
            // `update` here (not findUniqueOrThrow) so this caller's
            // use_lead_time/actorEmail actually lands instead of silently
            // reading back whatever the winner wrote.
            setting = await prisma.$transaction(async (tx) =>
                tx.forecastSetting.update({
                    where: { id: 1 },
                    data: {
                        use_lead_time: body.use_lead_time,
                        updated_by: actorEmail,
                    },
                }),
            );
        } else {
            throw err;
        }
    }
    return {
        use_lead_time: setting.use_lead_time,
        updated_by: setting.updated_by,
        updated_at: setting.updated_at,
    };
};
