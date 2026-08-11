import { Prisma } from "@prisma/client";
import { BadRequestError, NotFoundError } from "../../../../lib/errors.js";
import type {
    RequestForecastDTO,
    ResponseForecastRunDTO,
} from "../forecast.schema.js";
import {
    runForecastEngine,
    type ForecastAccuracyMetric,
    type ForecastModelKey,
} from "../forecast.engine.js";
import {
    SYSTEM_RATIO_MAX,
    SYSTEM_RATIO_MIN,
    calculateNeedProduce,
    getTrend,
    isSystemRatioOutOfRange,
    leadTimeFactor,
    resolveFinalForecast,
    resolveMae,
    safetyStockQty,
    safetyStockRatio,
    systemRatio,
    type ForecastTrend,
} from "./forecast.formula.utils.js";
import { monthDate, shiftMonth } from "./forecast.period.utils.js";
import {
    FG_SELECT,
    FORECAST_ELIGIBLE_FG_STATUSES,
    type ForecastPeriod,
    type SelectedFG,
} from "./forecast.types.shared.js";
import type { ForecastRunDb } from "./forecast.db.shared.js";

export type RunForecastRequest = Pick<
    RequestForecastDTO,
    "fg_slug" | "horizon" | "model_used"
> & Required<
    Pick<RequestForecastDTO, "start_month" | "start_year">
>;

const DEFAULT_FORECAST_HORIZON = 4;
const FORECAST_RUN_CHUNK_SIZE = 500;
const FORECAST_RUN_TRANSACTION_TIMEOUT_MS = 120_000;
const FORECAST_HISTORY_MONTHS = 14;

export type ForecastSkipReason =
    | "NO_ANCHOR_ISSUANCE"
    | "SYSTEM_RATIO_OUT_OF_RANGE";

export type BatchRow = {
    fg_id: string;
    month: number;
    year: number;
    base_forecast: number;
    trend: ForecastTrend;
    model_used: ForecastModelKey;
    system_ratio: number;
    is_actionable: boolean;
    absolute_error: number;
    mape: number | null;
    current_stock: number;
};

export type SafetyStockSeed = {
    fg_id: string;
    mae: number;
    ss_qty: number;
    ss_ratio: number;
    z_value: number;
    lead_time_used: number;
    total_forecast: number;
    avg_forecast: number;
};

export type PreparedRun = {
    batch: BatchRow[];
    ssSeed: Map<string, SafetyStockSeed>;
    skippedFgIds: string[];
    skippedReasons: Map<string, ForecastSkipReason>;
};

export type PrepareRunCandidatesArgs = {
    fgs: SelectedFG[];
    isTargetedRun: boolean;
    anchor: ForecastPeriod;
    histPeriods: ForecastPeriod[];
    monthsRange: ForecastPeriod[];
    horizon: number;
    modelUsed: ForecastModelKey;
    useLeadTime: boolean;
    selectionMetric: ForecastAccuracyMetric;
    mapeThreshold: number | null;
    issuanceMap: Map<string, number>;
    stockMap: Map<string, number>;
};

export const prepareRunCandidates = ({
    fgs,
    isTargetedRun,
    anchor,
    histPeriods,
    monthsRange,
    horizon,
    modelUsed,
    useLeadTime,
    selectionMetric,
    mapeThreshold,
    issuanceMap,
    stockMap,
}: PrepareRunCandidatesArgs): PreparedRun => {
    const batch: BatchRow[] = [];
    const ssSeed = new Map<string, SafetyStockSeed>();
    const skippedFgIds: string[] = [];
    const skippedReasons = new Map<string, ForecastSkipReason>();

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
            mape,
        } = runForecastEngine(
            modelUsed,
            engineHistory.length >= 2 ? engineHistory : [0, 0],
            horizon,
            { selectionMetric, mapeThreshold, metricMode: "ROLLING" },
        );

        const firstForecastVal = forecasted[0] ?? 0;
        const mae = resolveMae(engineMae, firstForecastVal, lastActual);

        const zValue = Number(fg.forecast_param?.z_value ?? 1.65);
        const leadTimeDays = fg.forecast_param?.lead_time ?? 30;
        const ltFactor = leadTimeFactor(useLeadTime, leadTimeDays);
        const ssQty = safetyStockQty(zValue, mae, ltFactor);
        const totalFc = forecasted.reduce((a, b) => a + b, 0);
        const ssRatio = safetyStockRatio(ssQty, firstForecastVal);
        const sysRatio = systemRatio(firstForecastVal, lastActual);
        const currentStockVal = stockMap.get(fg.id) ?? 0;

        if (isSystemRatioOutOfRange(sysRatio)) {
            const message = `System ratio FG ${fg.code ?? fg.id} di luar batas ${SYSTEM_RATIO_MIN} sampai ${SYSTEM_RATIO_MAX}`;
            if (isTargetedRun) throw new BadRequestError(message);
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
                trend: getTrend(projected, lastActual),
                model_used: modelActuallyUsed,
                system_ratio: sysRatio,
                is_actionable: isActionable,
                absolute_error: Number.isFinite(mae) ? mae : 0,
                mape: selectionMetric === "MAPE" ? mape : null,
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

    return { batch, ssSeed, skippedFgIds, skippedReasons };
};

export type ResolveEmptyBatchOutcomeArgs = {
    isTargetedRun: boolean;
    skippedFgIds: string[];
    skippedReasons: Map<string, ForecastSkipReason>;
    anchor: ForecastPeriod;
};

// When every FG candidate got skipped, a targeted run (single fg_slug) has
// nowhere else to report the failure but an error — the user asked for one
// specific FG and it can't be forecasted. A bulk run has no single target to
// blame: skipping everyone is a valid outcome (e.g. a fresh anchor month with
// no issuance yet), not a system failure, so it must complete successfully
// with a full skip report instead of failing the whole background job.
export const resolveEmptyBatchOutcome = ({
    isTargetedRun,
    skippedFgIds,
    skippedReasons,
    anchor,
}: ResolveEmptyBatchOutcomeArgs): ResponseForecastRunDTO => {
    const allRatioOverflow = skippedFgIds.every(
        (code) => skippedReasons.get(code) === "SYSTEM_RATIO_OUT_OF_RANGE",
    );
    const message = allRatioOverflow
        ? `Semua FG dilewati karena system ratio di luar batas ${SYSTEM_RATIO_MIN} sampai ${SYSTEM_RATIO_MAX} (${skippedFgIds.length} FG)`
        : `Tidak ada data issuance pada bulan anchor ${anchor.month}/${anchor.year}`;

    if (isTargetedRun) throw new BadRequestError(message);

    return {
        message: `${message} — ${skippedFgIds.length} FG dilewati, tidak ada yang diproses.`,
        processed_fg_count: 0,
        processed_record_count: 0,
        skipped_fg_count: skippedFgIds.length,
        skipped_fgs: skippedFgIds,
    };
};

export const groupRowsByFg = (batch: BatchRow[]): Map<string, BatchRow[]> => {
    const rowsByFg = new Map<string, BatchRow[]>();
    for (const row of batch) {
        const rows = rowsByFg.get(row.fg_id) ?? [];
        rows.push(row);
        rowsByFg.set(row.fg_id, rows);
    }
    return rowsByFg;
};

export type ProcessRunChunkArgs = {
    tx: Prisma.TransactionClient;
    chunkFgIds: string[];
    isTargetedRun: boolean;
    rowsByFg: Map<string, BatchRow[]>;
    safetyStockSeeds: Map<string, SafetyStockSeed>;
    existingAdditionalRatios: Map<string, number>;
    monthsRange: ForecastPeriod[];
    startMonth: number;
    startYear: number;
    generatedIn: string;
    actorEmail: string;
};

export type ProcessRunChunkResult = {
    recordCount: number;
    fgCount: number;
    skippedFgIds: string[];
};

export const processRunChunk = async ({
    tx,
    chunkFgIds,
    isTargetedRun,
    rowsByFg,
    safetyStockSeeds,
    existingAdditionalRatios,
    monthsRange,
    startMonth,
    startYear,
    generatedIn,
    actorEmail,
}: ProcessRunChunkArgs): Promise<ProcessRunChunkResult> => {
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
    if (isTargetedRun && concurrentlySkippedFgIds.length > 0) {
        throw new NotFoundError("FG tidak ditemukan / tidak aktif");
    }

    const eligibleChunkFgIds = chunkFgIds.filter((id) => eligibleFgIds.has(id));
    const chunkRows = eligibleChunkFgIds.flatMap(
        (id) => rowsByFg.get(id) ?? [],
    );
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
              AND month = ${startMonth}
              AND year = ${startYear}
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
        const addRatio =
            lockedRatio !== undefined
                ? lockedRatio
                : (existingAdditionalRatios.get(
                      `${r.fg_id}|${r.month}|${r.year}`,
                  ) ?? 0);
        const seed = safetyStockSeeds.get(r.fg_id)!;
        const baseSsRatio = Math.round(seed.ss_ratio * 100) / 100;
        const addSsRatio = addSsRatioByFg.get(r.fg_id) ?? 0;
        const finalForecast = resolveFinalForecast(
            r.is_actionable,
            base,
            baseSsRatio,
            addSsRatio,
            addRatio,
        );
        const needProduce = calculateNeedProduce(
            r.is_actionable,
            finalForecast,
            r.current_stock,
        );
        // Single source of truth for need_produce — FGSafetyStock's copy
        // (below) reuses this instead of recomputing from a different
        // ratio subset, so the two tables can never drift apart.
        needProduceByPeriod.set(`${r.fg_id}|${r.year}|${r.month}`, needProduce);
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
            generated_in: generatedIn,
            is_actionable: r.is_actionable,
            absolute_error: r.absolute_error,
            mape: r.mape,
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
                    absolute_error numeric, mape numeric, need_produce numeric
                )
            )
            INSERT INTO "forecasts" (
                fg_id, month, year, trend, status,
                base_forecast, final_forecast,
                model_used, system_ratio, additional_ratio,
                forecast_for, generated_in,
                is_actionable, absolute_error, mape, need_produce, updated_by, created_at, updated_at
            )
            SELECT fg_id, month, year, trend, 'DRAFT'::"ForecastStatus",
                   base_forecast, final_forecast, model_used, system_ratio, additional_ratio,
                   forecast_for, generated_in, is_actionable, absolute_error, mape, need_produce,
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
                mape             = EXCLUDED.mape,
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
            const seed = safetyStockSeeds.get(r.fg_id)!;
            const needProduce =
                needProduceByPeriod.get(`${r.fg_id}|${r.year}|${r.month}`) ?? 0;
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

const getRunSetting = async (
    db: ForecastRunDb,
): Promise<{ use_lead_time: boolean; fg_forecast_active: boolean; auto_mape_threshold: number | null }> => {
    const setting = await db.forecastSetting.findUnique({ where: { id: 1 } });
    return setting
        ? {
              use_lead_time: setting.use_lead_time,
              fg_forecast_active: setting.fg_forecast_active,
              auto_mape_threshold: setting.auto_mape_threshold === null
                  ? null
                  : Number(setting.auto_mape_threshold),
          }
        : { use_lead_time: false, fg_forecast_active: true, auto_mape_threshold: null };
};

export const runForecast = async (
    db: ForecastRunDb,
    body: RunForecastRequest,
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
        ? await db.finishGood.findMany({
              where: {
                  slug: fg_slug,
                  deleted_at: null,
                  is_others: false,
                  status: { in: [...FORECAST_ELIGIBLE_FG_STATUSES] },
              },
              select: FG_SELECT,
          })
        : await db.finishGood.findMany({
              where: {
                  deleted_at: null,
                  is_others: false,
                  status: { in: [...FORECAST_ELIGIBLE_FG_STATUSES] },
              },
              select: FG_SELECT,
          });

    if (fgs.length === 0)
        throw new NotFoundError("FG tidak ditemukan / tidak aktif");
    const fgIds = fgs.map((f) => f.id);

    const histPeriods = Array.from({ length: FORECAST_HISTORY_MONTHS }, (_, i) =>
        shiftMonth(anchor.year, anchor.month, -(FORECAST_HISTORY_MONTHS - 1) + i),
    );

    const [issuanceRows, currentStockRows, existingForecasts, setting] =
        await Promise.all([
            db.fGIssuance.groupBy({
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
            db.fGStock.groupBy({
                by: ["fg_id"] as ["fg_id"],
                _sum: { qty: true },
                where: {
                    fg_id: { in: fgIds },
                    period_month: monthDate(start_year, start_month),
                },
            }),
            db.forecast.findMany({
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
            getRunSetting(db),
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
    const selectionMetric: ForecastAccuracyMetric = setting.fg_forecast_active ? "MAE" : "MAPE";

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
            selectionMetric,
            mapeThreshold: setting.auto_mape_threshold,
            issuanceMap,
            stockMap,
        });

    if (batch.length === 0) {
        return resolveEmptyBatchOutcome({
            isTargetedRun: Boolean(fg_slug),
            skippedFgIds,
            skippedReasons,
            anchor,
        });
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
            const chunkResult = await db.$transaction(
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
