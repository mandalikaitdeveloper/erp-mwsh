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
import { runForecastEngine, type ForecastModelKey } from "./forecast.engine.js";

const FG_SELECT = {
    id: true,
    slug: true,
    code: true,
    name: true,
    forecast_param: { select: { z_value: true, lead_time: true } },
} as const;

type SelectedFG = Prisma.FinishGoodGetPayload<{ select: typeof FG_SELECT }>;

const monthDate = (year: number, month: number) =>
    new Date(Date.UTC(year, month - 1, 1));

const SYSTEM_RATIO_MIN = -99_999.99;
const SYSTEM_RATIO_MAX = 99_999.99;

const DEFAULT_FORECAST_HORIZON = 4;
const FORECAST_ELIGIBLE_FG_STATUSES = ["ACTIVE", "FAVOURITE"] as const;
const FORECAST_RUN_CHUNK_SIZE = 500;
const FORECAST_RUN_TRANSACTION_TIMEOUT_MS = 120_000;

const shiftMonth = (year: number, month: number, delta: number) => {
    const d = new Date(Date.UTC(year, month - 1 + delta, 1));
    return { month: d.getUTCMonth() + 1, year: d.getUTCFullYear() };
};

const trend = (forecast: number, input: number): "UP" | "DOWN" | "STABLE" => {
    if (forecast > input) return "UP";
    if (forecast < input) return "DOWN";
    return "STABLE";
};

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

type SalesHistoryEntry = { month: number; year: number; actual_sales: number };
type SalesHistoryTuple = [SalesHistoryEntry, SalesHistoryEntry, SalesHistoryEntry];
type ForecastPeriod = { month: number; year: number };

const ZERO_SALES_HISTORY: SalesHistoryTuple = [
    { month: 0, year: 0, actual_sales: 0 },
    { month: 0, year: 0, actual_sales: 0 },
    { month: 0, year: 0, actual_sales: 0 },
];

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
    const byFg = new Map<string, Map<string, number>>();
    for (const r of rows) {
        const inner = byFg.get(r.fg_id) ?? new Map<string, number>();
        inner.set(`${r.year}|${r.month}`, Number(r._sum.qty ?? 0));
        byFg.set(r.fg_id, inner);
    }
    for (const fgId of fgIds) {
        const inner = byFg.get(fgId) ?? new Map<string, number>();
        const [p0, p1, p2] = periods;
        result.set(fgId, [
            { month: p0.month, year: p0.year, actual_sales: inner.get(`${p0.year}|${p0.month}`) ?? 0 },
            { month: p1.month, year: p1.year, actual_sales: inner.get(`${p1.year}|${p1.month}`) ?? 0 },
            { month: p2.month, year: p2.year, actual_sales: inner.get(`${p2.year}|${p2.month}`) ?? 0 },
        ]);
    }
    return result;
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

    type BatchRow = {
        fg_id: string;
        month: number;
        year: number;
        base_forecast: number;
        trend: "UP" | "DOWN" | "STABLE";
        model_used: ForecastModelKey;
        system_ratio: number;
        is_actionable: boolean;
        absolute_error: number;
        current_stock: number;
    };
    type SafetyStockSeed = {
        fg_id: string;
        mae: number;
        ss_qty: number;
        ss_ratio: number;
        z_value: number;
        lead_time_used: number;
        total_forecast: number;
        avg_forecast: number;
    };

    const batch: BatchRow[] = [];
    const ssSeed = new Map<string, SafetyStockSeed>();
    const skippedFgIds: string[] = [];
    const skippedReasons = new Map<string, "NO_ANCHOR_ISSUANCE" | "SYSTEM_RATIO_OUT_OF_RANGE">();

    for (const fg of fgs) {
        const rawHistory = histPeriods.map(
            (p) => issuanceMap.get(`${fg.id}|${p.year}|${p.month}`) ?? 0,
        );
        const anchorIssuance =
            issuanceMap.get(`${fg.id}|${anchor.year}|${anchor.month}`) ?? 0;
        if (anchorIssuance <= 0) {
            skippedFgIds.push(fg.code ?? fg.id);
            skippedReasons.set(fg.code ?? fg.id, "NO_ANCHOR_ISSUANCE");
            continue;
        }

        const firstNonZero = rawHistory.findIndex((v) => v > 0);
        const engineHistory =
            firstNonZero >= 0 ? rawHistory.slice(firstNonZero) : [];
        const lastActual = rawHistory[rawHistory.length - 1] ?? 0;

        const {
            forecasted,
            modelActuallyUsed,
            mae: engineMae,
        } = runForecastEngine(
            model_used,
            engineHistory.length >= 2 ? engineHistory : [0, 0],
            horizon,
        );

        const firstForecastVal = forecasted[0] ?? 0;
        const deviation = Math.abs(firstForecastVal - lastActual);
        const mae = engineMae > 0 ? engineMae : deviation;

        const zValue = Number(fg.forecast_param?.z_value ?? 1.65);
        const leadTimeDays = fg.forecast_param?.lead_time ?? 30;
        const leadTimeFactor = setting.use_lead_time
            ? Math.sqrt(leadTimeDays / 30)
            : 1;
        const ssQty = zValue * mae * leadTimeFactor;
        const totalFc = forecasted.reduce((a, b) => a + b, 0);
        const ssRatio =
            firstForecastVal > 0 ? (ssQty / firstForecastVal) * 100 : 0;
        const systemRatio =
            lastActual > 0
                ? ((firstForecastVal - lastActual) / lastActual) * 100
                : 0;
        const currentStockVal = stockMap.get(fg.id) ?? 0;

        if (
            !Number.isFinite(systemRatio) ||
            systemRatio < SYSTEM_RATIO_MIN ||
            systemRatio > SYSTEM_RATIO_MAX
        ) {
            const message = `System ratio FG ${fg.code ?? fg.id} di luar batas ${SYSTEM_RATIO_MIN} sampai ${SYSTEM_RATIO_MAX}`;
            if (fg_slug) throw new BadRequestError(message);
            skippedFgIds.push(fg.code ?? fg.id);
            skippedReasons.set(fg.code ?? fg.id, "SYSTEM_RATIO_OUT_OF_RANGE");
            continue;
        }

        for (let i = 0; i < monthsRange.length; i++) {
            const m = monthsRange[i]!;
            const projected = Number.isFinite(forecasted[i])
                ? forecasted[i]!
                : 0;
            const isActionable = i === 0;
            batch.push({
                fg_id: fg.id,
                month: m.month,
                year: m.year,
                base_forecast: projected,
                trend: trend(projected, lastActual),
                model_used: modelActuallyUsed,
                system_ratio: systemRatio,
                is_actionable: isActionable,
                absolute_error: Number.isFinite(mae) ? mae : 0,
                current_stock: currentStockVal,
            });
        }

        ssSeed.set(fg.id, {
            fg_id: fg.id,
            mae: Number.isFinite(mae) ? mae : 0,
            ss_qty: Number.isFinite(ssQty) ? ssQty : 0,
            ss_ratio: Number.isFinite(ssRatio) ? ssRatio : 0,
            z_value: zValue,
            lead_time_used: leadTimeDays,
            total_forecast: totalFc,
            avg_forecast: firstForecastVal,
        });
    }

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
    const rowsByFg = new Map<string, BatchRow[]>();
    for (const row of batch) {
        const rows = rowsByFg.get(row.fg_id) ?? [];
        rows.push(row);
        rowsByFg.set(row.fg_id, rows);
    }

    let processedRecordCount = 0;
    let processedFgCount = 0;

    const processRunChunk = async (
        tx: Prisma.TransactionClient,
        chunkFgIds: string[],
    ): Promise<{ recordCount: number; fgCount: number; skippedFgIds: string[] }> => {
        const lockedFgs = await tx.$queryRaw<
            Array<{
                id: string;
                status: "PENDING" | "ACTIVE" | "FAVOURITE";
                deleted_at: Date | null;
            }>
        >`
            SELECT id, status, deleted_at
            FROM "finish_goods"
            WHERE id IN (${Prisma.join(chunkFgIds)})
            ORDER BY id ASC
            FOR UPDATE
        `;
        const eligibleFgIds = new Set(
            lockedFgs
                .filter(
                    (fg) =>
                        fg.deleted_at === null &&
                        FORECAST_ELIGIBLE_FG_STATUSES.some(
                            (status) => status === fg.status,
                        ),
                )
                .map((fg) => fg.id),
        );
        const concurrentlySkippedFgIds = chunkFgIds.filter(
            (id) => !eligibleFgIds.has(id),
        );
        if (fg_slug && concurrentlySkippedFgIds.length > 0) {
            throw new NotFoundError("FG tidak ditemukan / tidak aktif");
        }

        const eligibleChunkFgIds = chunkFgIds.filter((id) => eligibleFgIds.has(id));
        const chunkRows = eligibleChunkFgIds.flatMap((id) => rowsByFg.get(id) ?? []);
        if (chunkRows.length === 0) {
            return {
                recordCount: 0,
                fgCount: 0,
                skippedFgIds: concurrentlySkippedFgIds,
            };
        }

        const locked = await tx.$queryRaw<
            Array<{
                fg_id: string;
                month: number;
                year: number;
                additional_ratio: Prisma.Decimal | null;
            }>
        >`
            SELECT fg_id, month, year, additional_ratio
            FROM "forecasts"
            WHERE fg_id IN (${Prisma.join(eligibleChunkFgIds)})
              AND (${Prisma.join(
                  monthsRange.map(
                      (period) =>
                          Prisma.sql`(month = ${period.month} AND year = ${period.year})`,
                  ),
                  " OR ",
              )})
            ORDER BY fg_id ASC, year ASC, month ASC
            FOR UPDATE
        `;
        const lockedByPeriod = new Map<string, number>();
        for (const l of locked) {
            lockedByPeriod.set(
                `${l.fg_id}|${l.year}|${l.month}`,
                Number(l.additional_ratio ?? 0),
            );
        }

        const lockedSafetyStocks = await tx.$queryRaw<
            Array<{
                fg_id: string;
                additional_ratio: Prisma.Decimal | null;
            }>
        >`
            SELECT fg_id, additional_ratio
            FROM "fg_safety_stocks"
            WHERE fg_id IN (${Prisma.join(eligibleChunkFgIds)})
              AND month = ${start_month}
              AND year = ${start_year}
            ORDER BY fg_id ASC
            FOR UPDATE
        `;
        const addSsRatioByFg = new Map(
            lockedSafetyStocks.map((row) => [
                row.fg_id,
                Number(row.additional_ratio ?? 0),
            ]),
        );

        const needProduceByPeriod = new Map<string, number>();
        const forecastValues = chunkRows.map((r) => {
            const lockedRatio = lockedByPeriod.get(
                `${r.fg_id}|${r.year}|${r.month}`,
            );
            const base = r.base_forecast;
            const addRatio = lockedRatio !== undefined
                ? lockedRatio
                : (addRatioMap.get(`${r.fg_id}|${r.month}|${r.year}`) ?? 0);
            const seed = ssSeed.get(r.fg_id)!;
            const baseSsRatio = Math.round(seed.ss_ratio * 100) / 100;
            const addSsRatio = addSsRatioByFg.get(r.fg_id) ?? 0;
            const effectiveRatio = r.is_actionable
                ? baseSsRatio + addSsRatio + addRatio
                : addRatio;
            const finalForecast = base * (1 + effectiveRatio / 100);
            const needProduce = r.is_actionable
                ? Math.max(0, finalForecast - r.current_stock)
                : 0;
            // Single source of truth for need_produce — FGSafetyStock's copy
            // (below) reuses this instead of recomputing from a different
            // ratio subset, so the two tables can never drift apart.
            needProduceByPeriod.set(
                `${r.fg_id}|${r.year}|${r.month}`,
                needProduce,
            );
            return {
                fg_id: r.fg_id,
                month: r.month,
                year: r.year,
                trend: r.trend,
                base_forecast: base,
                final_forecast: finalForecast,
                model_used: r.model_used,
                system_ratio: r.system_ratio,
                additional_ratio: addRatio,
                forecast_for: monthDate(r.year, r.month).toISOString(),
                generated_in: generatedInStr,
                is_actionable: r.is_actionable,
                absolute_error: r.absolute_error,
                need_produce: needProduce,
            };
        });

        const result = await tx.$queryRaw<
            Array<{ fg_id: string; month: number; year: number }>
        >`
            WITH input AS (
                SELECT * FROM jsonb_to_recordset(${JSON.stringify(forecastValues)}::jsonb) AS x(
                    fg_id uuid, month integer, year integer, trend "ForecastTrend",
                    base_forecast numeric, final_forecast numeric,
                    model_used "ForecastModel", system_ratio numeric, additional_ratio numeric,
                    forecast_for date, generated_in date, is_actionable boolean,
                    absolute_error numeric, need_produce numeric
                )
            )
            INSERT INTO "forecasts" (
                fg_id, month, year, trend, status,
                base_forecast, final_forecast,
                model_used, system_ratio, additional_ratio,
                forecast_for, generated_in,
                is_actionable, absolute_error, need_produce, updated_by, created_at, updated_at
            )
            SELECT fg_id, month, year, trend, 'DRAFT'::"ForecastStatus",
                   base_forecast, final_forecast, model_used, system_ratio, additional_ratio,
                   forecast_for, generated_in, is_actionable, absolute_error, need_produce,
                   ${actorEmail}, now(), now()
            FROM input
            ON CONFLICT (fg_id, month, year) DO UPDATE SET
                trend            = EXCLUDED.trend,
                base_forecast    = EXCLUDED.base_forecast,
                final_forecast   = EXCLUDED.final_forecast,
                model_used       = EXCLUDED.model_used,
                system_ratio     = EXCLUDED.system_ratio,
                additional_ratio = EXCLUDED.additional_ratio,
                forecast_for     = EXCLUDED.forecast_for,
                generated_in     = EXCLUDED.generated_in,
                is_actionable    = EXCLUDED.is_actionable,
                absolute_error   = EXCLUDED.absolute_error,
                need_produce     = EXCLUDED.need_produce,
                updated_by       = EXCLUDED.updated_by,
                updated_at       = now()
            WHERE "forecasts".status <> 'FINALIZED'
            RETURNING fg_id, month, year
        `;

        const affected = new Set(
            result.map((r) => `${r.fg_id}|${r.month}|${r.year}`),
        );
        const ssValues = chunkRows
            .filter((r) => affected.has(`${r.fg_id}|${r.month}|${r.year}`))
            .map((r) => {
                const seed = ssSeed.get(r.fg_id)!;
                const needProduce =
                    needProduceByPeriod.get(
                        `${r.fg_id}|${r.year}|${r.month}`,
                    ) ?? 0;
                return {
                    fg_id: r.fg_id,
                    month: r.month,
                    year: r.year,
                    mean_absolute_error: seed.mae,
                    safety_stock_quantity: seed.ss_qty,
                    safety_stock_ratio: seed.ss_ratio,
                    z_value_used: seed.z_value,
                    lead_time_used: seed.lead_time_used,
                    avg_forecast: seed.avg_forecast,
                    total_forecast: seed.total_forecast,
                    need_produce: needProduce,
                    additional_ratio: r.is_actionable
                        ? (addSsRatioByFg.get(r.fg_id) ?? 0)
                        : 0,
                };
            });
        if (ssValues.length > 0) {
            await tx.$executeRaw`
                WITH input AS (
                    SELECT * FROM jsonb_to_recordset(${JSON.stringify(ssValues)}::jsonb) AS x(
                        fg_id uuid, month integer, year integer,
                        mean_absolute_error numeric, safety_stock_quantity numeric,
                        safety_stock_ratio numeric, z_value_used numeric, lead_time_used integer,
                        avg_forecast numeric, total_forecast numeric, need_produce numeric,
                        additional_ratio numeric
                    )
                )
                INSERT INTO "fg_safety_stocks" (
                    fg_id, month, year, mean_absolute_error, safety_stock_quantity,
                    safety_stock_ratio, z_value_used, lead_time_used, avg_forecast,
                    total_forecast, need_produce, additional_ratio, created_at, updated_at
                )
                SELECT fg_id, month, year, mean_absolute_error, safety_stock_quantity,
                       safety_stock_ratio, z_value_used, lead_time_used, avg_forecast,
                       total_forecast, need_produce, additional_ratio, now(), now()
                FROM input
                ON CONFLICT (fg_id, month, year) DO UPDATE SET
                    mean_absolute_error   = EXCLUDED.mean_absolute_error,
                    safety_stock_quantity = EXCLUDED.safety_stock_quantity,
                    safety_stock_ratio    = EXCLUDED.safety_stock_ratio,
                    z_value_used          = EXCLUDED.z_value_used,
                    lead_time_used        = EXCLUDED.lead_time_used,
                    avg_forecast          = EXCLUDED.avg_forecast,
                    total_forecast        = EXCLUDED.total_forecast,
                    need_produce          = EXCLUDED.need_produce,
                    updated_at            = now()
            `;
        }

        return {
            recordCount: result.length,
            fgCount: new Set(result.map((row) => row.fg_id)).size,
            skippedFgIds: concurrentlySkippedFgIds,
        };
    };

    let firstChunkError: unknown = null;
    for (let i = 0; i < fgIdsForRun.length; i += FORECAST_RUN_CHUNK_SIZE) {
        const chunk = fgIdsForRun.slice(i, i + FORECAST_RUN_CHUNK_SIZE);
        try {
            const chunkResult = await prisma.$transaction(
                (tx) => processRunChunk(tx, chunk),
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

type ForecastRow = Awaited<ReturnType<typeof prisma.forecast.findMany>>[number];
type SafetyStockRow = Awaited<
    ReturnType<typeof prisma.fGSafetyStock.findFirst>
>;

function buildForecastResponse(
    fg: SelectedFG,
    monthsWindow: { month: number; year: number }[],
    fgForecasts: ForecastRow[],
    ssByPeriod: Map<string, SafetyStockRow>,
    salesHistory: SalesHistoryTuple,
    currentStock: number,
): ResponseForecastDTO {
    const monthly_data: ResponseForecastDTO["monthly_data"] = monthsWindow.map((m) => {
        const f = fgForecasts.find(
            (x) => x.month === m.month && x.year === m.year,
        );
        const ss = ssByPeriod.get(`${m.month}|${m.year}`);
        const baseFc = Number(f?.base_forecast ?? 0);
        const perMonthAddRatio = Number(f?.additional_ratio ?? 0);
        const ssRatio = ss ? Number(ss.safety_stock_ratio) : 0;
        const addSsRatio = ss ? Number(ss.additional_ratio) : 0;
        const isActionable =
            f?.is_actionable ??
            (m.month === monthsWindow[0]!.month &&
                m.year === monthsWindow[0]!.year);
        const finalFc: number | null = f
            ? Number(f.final_forecast)
            : (() => {
                  const previewRatio =
                      (isActionable ? ssRatio + addSsRatio : 0) +
                      perMonthAddRatio;
                  return baseFc * (1 + previewRatio / 100);
              })();
        return {
            month: m.month,
            year: m.year,
            base_forecast: baseFc,
            final_forecast: finalFc,
            trend: f?.trend ?? "STABLE",
            status: f?.status ?? null,
            is_actionable: isActionable,
            additional_ratio: perMonthAddRatio,
            safety_stock_ratio: ssRatio,
            add_ss_ratio: addSsRatio,
            system_ratio: Number(f?.system_ratio ?? 0),
            model_used: f?.model_used ?? null,
            actual_sales: null,
        };
    });

    const totalForecast = monthly_data.reduce(
        (sum, m) => sum + (m.final_forecast ?? 0),
        0,
    );
    const anchorSs = ssByPeriod.get(
        `${monthsWindow[0]!.month}|${monthsWindow[0]!.year}`,
    );
    const anchorForecast = fgForecasts.find(
        (x) =>
            x.month === monthsWindow[0]!.month &&
            x.year === monthsWindow[0]!.year,
    );
    const safetyStockQty = anchorSs
        ? Number(anchorSs.safety_stock_quantity)
        : 0;
    const addSsRatioTop = anchorSs ? Number(anchorSs.additional_ratio) : 0;

    return {
        fg_slug: fg.slug,
        fg_code: fg.code,
        fg_name: fg.name,
        z_value: Number(fg.forecast_param?.z_value ?? 1.65),
        lead_time: fg.forecast_param?.lead_time ?? 30,
        current_stock: currentStock,
        // Forecast.need_produce is the source of truth (full Mother Formula,
        // manual ratio included); FGSafetyStock's copy is a mirror kept for
        // safety-stock-summary queries, fall back to it only if the anchor's
        // Forecast row doesn't exist yet.
        need_produce: anchorForecast
            ? Number(anchorForecast.need_produce)
            : anchorSs
              ? Number(anchorSs.need_produce)
              : 0,
        total_forecast: totalForecast,
        safety_stock: safetyStockQty,
        total_demand: totalForecast + safetyStockQty,
        add_ss_ratio: addSsRatioTop,
        sales_history: salesHistory,
        monthly_data,
        safety_stock_summary: anchorSs
            ? {
                  safety_stock_quantity: Number(anchorSs.safety_stock_quantity),
                  safety_stock_ratio: Number(anchorSs.safety_stock_ratio),
                  mean_absolute_error: Number(anchorSs.mean_absolute_error),
                  last_updated: anchorSs.updated_at,
              }
            : null,
    };
}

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
                    : existing.is_actionable
                      ? resolvedBase *
                        (1 + (ssRatio + addSsRatio + resolvedRatio) / 100)
                      : resolvedBase * (1 + resolvedRatio / 100);
            // need_produce must be recomputed from resolvedFinal on every
            // mutation that changes it — otherwise it goes stale the moment
            // this call diverges from whatever run() last persisted.
            const stockAgg = await tx.fGStock.aggregate({
                where: { fg_id, period_month: monthDate(year, month) },
                _sum: { qty: true },
            });
            const currentStock = Number(stockAgg._sum.qty ?? 0);
            const needProduce = existing.is_actionable
                ? Math.max(0, resolvedFinal - currentStock)
                : 0;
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
                          trend: trend(resolvedFinal, resolvedBase),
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
            const resolvedFinal = existing.is_actionable
                ? resolvedBase *
                  (1 + (ssRatio + add_ss_ratio + manualRatio) / 100)
                : resolvedBase * (1 + manualRatio / 100);
            // need_produce must be recomputed here too — it must match
            // Forecast.need_produce exactly, not the stale value run() left.
            const stockAgg = await tx.fGStock.aggregate({
                where: { fg_id, period_month: monthDate(year, month) },
                _sum: { qty: true },
            });
            const currentStock = Number(stockAgg._sum.qty ?? 0);
            const needProduce = existing.is_actionable
                ? Math.max(0, resolvedFinal - currentStock)
                : 0;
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

const periodForward = (
    month: number,
    year: number,
): Prisma.ForecastWhereInput => ({
    OR: [{ year: { gt: year } }, { year, month: { gte: month } }],
});

const resettablePeriod = (
    month: number,
    year: number,
): Prisma.ForecastWhereInput => ({
    status: { not: "FINALIZED" },
    ...periodForward(month, year),
});

type ForecastPeriodKey = { fg_id: string; month: number; year: number };

export const buildSafetyStockResetWhere = (
    keys: ForecastPeriodKey[],
): Prisma.FGSafetyStockWhereInput => {
    const fgIdsByPeriod = new Map<
        string,
        { month: number; year: number; fg_ids: string[] }
    >();
    for (const key of keys) {
        const periodKey = `${key.year}-${key.month}`;
        const period = fgIdsByPeriod.get(periodKey) ?? {
            month: key.month,
            year: key.year,
            fg_ids: [],
        };
        period.fg_ids.push(key.fg_id);
        fgIdsByPeriod.set(periodKey, period);
    }
    return {
        OR: [...fgIdsByPeriod.values()].map(({ month, year, fg_ids }) => ({
            month,
            year,
            fg_id: { in: fg_ids },
        })),
    };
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

const buildForecastKeyWhere = (
    keys: ForecastPeriodKey[],
): Prisma.ForecastWhereInput => ({
    OR: keys.map(({ fg_id, month, year }) => ({ fg_id, month, year })),
});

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
