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
} from "../../../../lib/planning/forecast.engine.js";
import {
    runPercentageEngine,
    type PercentageGroup,
    type PercentageMember,
} from "../forecast.percentage.engine.js";
import {
    SYSTEM_RATIO_MAX,
    SYSTEM_RATIO_MIN,
    getTrend,
    normalizeEngineForecast,
    resolveFinalForecast,
    resolveModelSafetyStock,
    roundSafetyStockRatio,
    type ForecastTrend,
} from "../../../../lib/planning/forecast.formula.utils.js";
import { assertForecastPeriodRange, monthDate, shiftMonth } from "./forecast.period.utils.js";
import { findFrozenItemMonths, lockForecastMonthsShared } from "./forecast.period-lock.shared.js";
import { allocateStock } from "../../../../lib/planning/forecast.stock-allocation.utils.js";
import { loadLiveItemStock } from "./forecast.stock.shared.js";
import {
    ITEM_SELECT,
    toSelectedItem,
    type ForecastPeriod,
    type SelectedItem,
} from "./forecast.types.shared.js";
import type { ForecastRunDb } from "./forecast.db.shared.js";

export type RunForecastRequest = Pick<
    RequestForecastDTO,
    "item_id" | "horizon" | "model_used"
> & Required<
    Pick<RequestForecastDTO, "start_month" | "start_year">
>;

const DEFAULT_FORECAST_HORIZON = 4;
const FORECAST_RUN_CHUNK_SIZE = 500;
const FORECAST_RUN_TRANSACTION_TIMEOUT_MS = 120_000;
const FORECAST_HISTORY_MONTHS = 14;
const DEFAULT_SALES_HISTORY_MONTHS = 3;
const DEFAULT_SAFETY_WINDOW_MONTHS = 4;

export type ForecastSkipReason =
    | "NO_ANCHOR_ISSUANCE"
    | "SYSTEM_RATIO_OUT_OF_RANGE"
    | "FG_NOT_ELIGIBLE";

export type BatchRow = {
    item_id: string;
    month: number;
    year: number;
    base_forecast: number;
    trend: ForecastTrend;
    model_used: ForecastModelKey | "PERCENTAGE";
    system_ratio: number;
    is_actionable: boolean;
    absolute_error: number | null;
    mape: number | null;
    current_stock: number;
    /**
     * Percentage runs precompute gross demand per period (stock allocation is
     * projected at read time); when present, `processRunChunk` stores it
     * directly instead of applying the MODEL safety-ratio uplift.
     */
    percentage_final_forecast?: number;
    /** Percentage runs supply the legacy M1 Need Produce for the anchor row. */
    percentage_need_produce?: number;
    percentage_parameters?: {
        reference_distribution_percentage: number | null;
        distribution_percentage: number;
        safety_percentage: number;
    };
};

export type PercentageSafetySeed = {
    avg_forecast: number;
    total_forecast: number;
    safety_stock_quantity: number;
    z_value: number;
    lead_time: number | null;
};

export type SafetyStockSeed = {
    item_id: string;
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
    skippedItemIds: string[];
    skippedReasons: Map<string, ForecastSkipReason>;
};

export type PrepareRunCandidatesArgs = {
    items: SelectedItem[];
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
    items,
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
    const skippedItemIds: string[] = [];
    const skippedReasons = new Map<string, ForecastSkipReason>();

    for (const item of items) {
        const rawHistory = histPeriods.map(
            (p) => issuanceMap.get(`${item.id}|${p.year}|${p.month}`) ?? 0,
        );
        const anchorIssuance =
            issuanceMap.get(`${item.id}|${anchor.year}|${anchor.month}`) ?? 0;
        if (anchorIssuance <= 0) {
            skippedItemIds.push(item.sku);
            skippedReasons.set(item.sku, "NO_ANCHOR_ISSUANCE");
            continue;
        }

        const firstNonZero = rawHistory.findIndex((v) => v > 0);
        const engineHistory =
            firstNonZero >= 0 ? rawHistory.slice(firstNonZero) : [];
        const lastActual = rawHistory[rawHistory.length - 1] ?? 0;

        const {
            forecasted: engineForecasted,
            modelActuallyUsed,
            mae: engineMae,
            mape,
        } = runForecastEngine(
            modelUsed,
            engineHistory.length >= 2 ? engineHistory : [0, 0],
            horizon,
            { selectionMetric, mapeThreshold, metricMode: "ROLLING" },
        );

        const forecasted = engineForecasted.map(normalizeEngineForecast);
        const firstForecastVal = forecasted[0] ?? 0;
        const zParam = item.forecast_param?.z_value;
        const {
            mae,
            zValue,
            leadTimeDays,
            safetyStockQuantity: ssQty,
            safetyStockRatio: ssRatio,
            systemRatio: sysRatio,
            systemRatioOutOfRange,
        } = resolveModelSafetyStock({
            engineMae,
            firstForecast: firstForecastVal,
            lastActual,
            zValue: zParam == null ? null : Number(zParam),
            leadTimeDays: item.forecast_param?.lead_time ?? null,
            useLeadTime,
        });
        const totalFc = forecasted.reduce((a, b) => a + b, 0);
        const currentStockVal = stockMap.get(item.id) ?? 0;

        if (systemRatioOutOfRange) {
            const message = `System ratio item ${item.sku} di luar batas ${SYSTEM_RATIO_MIN} sampai ${SYSTEM_RATIO_MAX}`;
            if (isTargetedRun) throw new BadRequestError(message);
            skippedItemIds.push(item.sku);
            skippedReasons.set(item.sku, "SYSTEM_RATIO_OUT_OF_RANGE");
            continue;
        }

        for (let i = 0; i < monthsRange.length; i++) {
            const m = monthsRange[i]!;
            const projected = Number.isFinite(forecasted[i])
                ? forecasted[i]!
                : 0;
            const isActionable = i === 0;
            batch.push({
                item_id: item.id,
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

        ssSeed.set(item.id, {
            item_id: item.id,
            mae: Number.isFinite(mae) ? mae : 0,
            ss_qty: Number.isFinite(ssQty) ? ssQty : 0,
            ss_ratio: Number.isFinite(ssRatio) ? ssRatio : 0,
            z_value: zValue,
            lead_time_used: leadTimeDays,
            total_forecast: totalFc,
            avg_forecast: firstForecastVal,
        });
    }

    return { batch, ssSeed, skippedItemIds, skippedReasons };
};

export type ResolveEmptyBatchOutcomeArgs = {
    isTargetedRun: boolean;
    skippedItemIds: string[];
    skippedReasons: Map<string, ForecastSkipReason>;
    anchor: ForecastPeriod;
};

// When every FG candidate got skipped, a targeted run (single item_id) has
// nowhere else to report the failure but an error — the user asked for one
// specific FG and it can't be forecasted. A bulk run has no single target to
// blame: skipping everyone is a valid outcome (e.g. a fresh anchor month with
// no issuance yet), not a system failure, so it must complete successfully
// with a full skip report instead of failing the whole background job.
export const resolveEmptyBatchOutcome = ({
    isTargetedRun,
    skippedItemIds,
    skippedReasons,
    anchor,
}: ResolveEmptyBatchOutcomeArgs): ResponseForecastRunDTO => {
    const allRatioOverflow = skippedItemIds.every(
        (code) => skippedReasons.get(code) === "SYSTEM_RATIO_OUT_OF_RANGE",
    );
    const message = allRatioOverflow
        ? `Semua item dilewati karena system ratio di luar batas ${SYSTEM_RATIO_MIN} sampai ${SYSTEM_RATIO_MAX} (${skippedItemIds.length} item)`
        : `Tidak ada data issuance pada bulan anchor ${anchor.month}/${anchor.year}`;

    if (isTargetedRun) throw new BadRequestError(message);

    return {
        message: `${message} — ${skippedItemIds.length} item dilewati, tidak ada yang diproses.`,
        processed_fg_count: 0,
        processed_record_count: 0,
        skipped_fg_count: skippedItemIds.length,
        skipped_items: skippedItemIds,
        skipped_details: skippedItemIds.map((sku) => ({ sku, reason: skippedReasons.get(sku) ?? "FG_NOT_ELIGIBLE" })),
    };
};

export const groupRowsByItem = (batch: BatchRow[]): Map<string, BatchRow[]> => {
    const rowsByItem = new Map<string, BatchRow[]>();
    for (const row of batch) {
        const rows = rowsByItem.get(row.item_id) ?? [];
        rows.push(row);
        rowsByItem.set(row.item_id, rows);
    }
    return rowsByItem;
};

export type ProcessRunChunkArgs = {
    tx: Prisma.TransactionClient;
    chunkItemIds: string[];
    isTargetedRun: boolean;
    rowsByItem: Map<string, BatchRow[]>;
    safetyStockSeeds: Map<string, SafetyStockSeed>;
    existingAdditionalRatios: Map<string, number>;
    monthsRange: ForecastPeriod[];
    startMonth: number;
    startYear: number;
    generatedIn: string;
    actorEmail: string;
    /** PERCENTAGE runs supply per-month safety instead of the MODEL per-FG seed. */
    percentageSafety?: Map<string, PercentageSafetySeed>;
};

export type ProcessRunChunkResult = {
    recordCount: number;
    fgCount: number;
    skippedItemIds: string[];
};

export const processRunChunk = async ({
    tx,
    chunkItemIds,
    isTargetedRun,
    rowsByItem,
    safetyStockSeeds,
    existingAdditionalRatios,
    monthsRange,
    startMonth,
    startYear,
    generatedIn,
    actorEmail,
    percentageSafety,
}: ProcessRunChunkArgs): Promise<ProcessRunChunkResult> => {
    // Writers take the shared per-month lock first (lock order: advisory →
    // finish_goods → forecasts) so a concurrent finalize cannot commit between
    // the frozen check and the insert.
    await lockForecastMonthsShared(tx, monthsRange);
    const frozenMonths = await findFrozenItemMonths(tx, monthsRange, false);

    const lockedItems = await tx.$queryRaw<
        Array<{
            id: string;
            type: "FG" | "RM";
            status: "ACTIVE" | "NEW_LAUNCHING" | "DISCONTINUE";
            deleted_at: Date | null;
        }>
    >`
            SELECT id, type, status, deleted_at
            FROM "items"
            WHERE id IN (${Prisma.join(chunkItemIds)})
            ORDER BY id ASC
            FOR UPDATE
        `;
    const eligibleItemIds = new Set(
        lockedItems
            .filter(
                (item) =>
                    item.deleted_at === null &&
                    item.type === "FG" &&
                    item.status === "ACTIVE",
            )
            .map((item) => item.id),
    );
    const concurrentlySkippedItemIds = chunkItemIds.filter(
        (id) => !eligibleItemIds.has(id),
    );
    if (isTargetedRun && concurrentlySkippedItemIds.length > 0) {
        throw new NotFoundError("Item FG tidak ditemukan / tidak aktif");
    }

    const eligibleChunkItemIds = chunkItemIds.filter((id) => eligibleItemIds.has(id));
    const chunkRows = eligibleChunkItemIds.flatMap(
        (id) => rowsByItem.get(id) ?? [],
    );
    if (chunkRows.length === 0) {
        return {
            recordCount: 0,
            fgCount: 0,
            skippedItemIds: concurrentlySkippedItemIds,
        };
    }

    const locked = await tx.$queryRaw<
        Array<{
            item_id: string;
            month: number;
            year: number;
            additional_ratio: Prisma.Decimal | null;
        }>
    >`
            SELECT item_id, month, year, additional_ratio
            FROM "forecasts"
            WHERE item_id IN (${Prisma.join(eligibleChunkItemIds)})
              AND (${Prisma.join(
                  monthsRange.map(
                      (period) =>
                          Prisma.sql`(month = ${period.month} AND year = ${period.year})`,
                  ),
                  " OR ",
              )})
            ORDER BY item_id ASC, year ASC, month ASC
            FOR UPDATE
        `;
    const lockedByPeriod = new Map<string, number>();
    for (const l of locked) {
        lockedByPeriod.set(
            `${l.item_id}|${l.year}|${l.month}`,
            Number(l.additional_ratio ?? 0),
        );
    }

    // A frozen month accepts updates to existing rows (already guarded by the
    // FINALIZED status filter) but never a new insert: a brand-new FG, or one
    // skipped at first run, cannot enter a finalized period.
    const insertableRows = chunkRows.filter(
        (row) =>
            !frozenMonths.has(`${row.year}|${row.month}`) ||
            lockedByPeriod.has(`${row.item_id}|${row.year}|${row.month}`),
    );
    if (insertableRows.length === 0) {
        return { recordCount: 0, fgCount: 0, skippedItemIds: concurrentlySkippedItemIds };
    }

    const lockedSafetyStocks = await tx.$queryRaw<
        Array<{
            item_id: string;
            additional_ratio: Prisma.Decimal | null;
        }>
    >`
            SELECT item_id, additional_ratio
            FROM "fg_safety_stocks"
            WHERE item_id IN (${Prisma.join(eligibleChunkItemIds)})
              AND month = ${startMonth}
              AND year = ${startYear}
            ORDER BY item_id ASC
            FOR UPDATE
        `;
    const addSsRatioByItem = new Map(
        lockedSafetyStocks.map((row) => [
            row.item_id,
            Number(row.additional_ratio ?? 0),
        ]),
    );

    const needProduceByPeriod = new Map<string, number>();

    // Resolve gross (pre-stock) demand per row first, then allocate the opening
    // stock per FG so the MODEL M1 Need Produce follows the general formula.
    const resolved = insertableRows.map((r) => {
        if (r.percentage_final_forecast !== undefined) {
            return { r, addRatio: 0, gross: r.percentage_final_forecast };
        }
        const lockedRatio = lockedByPeriod.get(
            `${r.item_id}|${r.year}|${r.month}`,
        );
        const addRatio =
            lockedRatio !== undefined
                ? lockedRatio
                : (existingAdditionalRatios.get(
                      `${r.item_id}|${r.month}|${r.year}`,
                  ) ?? 0);
        const seed = safetyStockSeeds.get(r.item_id)!;
        const baseSsRatio = roundSafetyStockRatio(seed.ss_ratio);
        const addSsRatio = addSsRatioByItem.get(r.item_id) ?? 0;
        const gross = resolveFinalForecast(
            r.is_actionable,
            r.base_forecast,
            baseSsRatio,
            addSsRatio,
            addRatio,
        );
        return { r, addRatio, gross };
    });

    const byItem = new Map<string, typeof resolved>();
    for (const entry of resolved) {
        const list = byItem.get(entry.r.item_id) ?? [];
        list.push(entry);
        byItem.set(entry.r.item_id, list);
    }
    const needByItem = new Map<string, number>();
    for (const [itemId, entries] of byItem) {
        const ordered = [...entries].sort(
            (a, b) => a.r.year - b.r.year || a.r.month - b.r.month,
        );
        const allocation = allocateStock(
            ordered.map((entry) => entry.gross),
            ordered[0]?.r.current_stock ?? 0,
            ordered.map((entry) => ({ month: entry.r.month, year: entry.r.year })),
        );
        needByItem.set(itemId, allocation.needProduce);
    }

    const forecastValues = resolved.map(({ r, addRatio, gross }) => {
        const isPercentage = r.percentage_final_forecast !== undefined;
        const needProduce = isPercentage
            ? r.is_actionable
                ? (r.percentage_need_produce ?? 0)
                : 0
            : r.is_actionable
              ? (needByItem.get(r.item_id) ?? 0)
              : 0;
        // Single source of truth for need_produce — FGSafetyStock's copy
        // (below) reuses this instead of recomputing from a different
        // ratio subset, so the two tables can never drift apart.
        needProduceByPeriod.set(`${r.item_id}|${r.year}|${r.month}`, needProduce);
        return {
            item_id: r.item_id,
            month: r.month,
            year: r.year,
            trend: r.trend,
            base_forecast: r.base_forecast,
            final_forecast: gross,
            model_used: r.model_used,
            reference_distribution_percentage_snapshot: r.percentage_parameters?.reference_distribution_percentage ?? null,
            distribution_percentage_snapshot: r.percentage_parameters?.distribution_percentage ?? null,
            safety_percentage_snapshot: r.percentage_parameters?.safety_percentage ?? null,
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
        Array<{ item_id: string; month: number; year: number }>
    >`
            WITH input AS (
                SELECT * FROM jsonb_to_recordset(${JSON.stringify(forecastValues)}::jsonb) AS x(
                    item_id text, month integer, year integer, trend "ForecastTrend",
                    base_forecast numeric, final_forecast numeric,
                    model_used "ForecastModel", system_ratio numeric, additional_ratio numeric,
                    reference_distribution_percentage_snapshot numeric,
                    distribution_percentage_snapshot numeric, safety_percentage_snapshot numeric,
                    forecast_for date, generated_in date, is_actionable boolean,
                    absolute_error numeric, mape numeric, need_produce numeric
                )
            )
            INSERT INTO "forecasts" (
                item_id, item_type, month, year, trend, status,
                base_forecast, final_forecast,
                model_used, system_ratio, additional_ratio,
                reference_distribution_percentage_snapshot, distribution_percentage_snapshot, safety_percentage_snapshot,
                forecast_for, generated_in,
                is_actionable, absolute_error, mape, need_produce, updated_by, created_at, updated_at
            )
            SELECT item_id, 'FG'::"ItemType", month, year, trend, 'DRAFT'::"ForecastStatus",
                   base_forecast, final_forecast, model_used, system_ratio, additional_ratio,
                   reference_distribution_percentage_snapshot, distribution_percentage_snapshot, safety_percentage_snapshot,
                   forecast_for, generated_in, is_actionable, absolute_error, mape, need_produce,
                   ${actorEmail}, NOW() AT TIME ZONE 'UTC', NOW() AT TIME ZONE 'UTC'
            FROM input
            ON CONFLICT (item_id, month, year) DO UPDATE SET
                trend            = EXCLUDED.trend,
                base_forecast    = EXCLUDED.base_forecast,
                final_forecast   = EXCLUDED.final_forecast,
                model_used       = EXCLUDED.model_used,
                reference_distribution_percentage_snapshot = EXCLUDED.reference_distribution_percentage_snapshot,
                distribution_percentage_snapshot = EXCLUDED.distribution_percentage_snapshot,
                safety_percentage_snapshot = EXCLUDED.safety_percentage_snapshot,
                system_ratio     = EXCLUDED.system_ratio,
                additional_ratio = EXCLUDED.additional_ratio,
                forecast_for     = EXCLUDED.forecast_for,
                generated_in     = EXCLUDED.generated_in,
                is_actionable    = EXCLUDED.is_actionable,
                absolute_error   = EXCLUDED.absolute_error,
                mape             = EXCLUDED.mape,
                need_produce     = EXCLUDED.need_produce,
                updated_by       = EXCLUDED.updated_by,
                updated_at       = NOW() AT TIME ZONE 'UTC'
            WHERE "forecasts".status <> 'FINALIZED'
            RETURNING item_id, month, year
        `;

    const affected = new Set(
        result.map((r) => `${r.item_id}|${r.month}|${r.year}`),
    );
    const ssValues = insertableRows
        .filter((r) => affected.has(`${r.item_id}|${r.month}|${r.year}`))
        .map((r) => {
            const needProduce =
                needProduceByPeriod.get(`${r.item_id}|${r.year}|${r.month}`) ?? 0;
            const percentage = percentageSafety?.get(
                `${r.item_id}|${r.year}|${r.month}`,
            );
            if (percentage) {
                return {
                    item_id: r.item_id,
                    month: r.month,
                    year: r.year,
                    mean_absolute_error: 0,
                    safety_stock_quantity: percentage.safety_stock_quantity,
                    safety_stock_ratio: 0,
                    z_value_used: percentage.z_value,
                    lead_time_used: percentage.lead_time,
                    avg_forecast: percentage.avg_forecast,
                    total_forecast: percentage.total_forecast,
                    need_produce: needProduce,
                    additional_ratio: 0,
                };
            }
            const seed = safetyStockSeeds.get(r.item_id);
            if (!seed) return null;
            return {
                item_id: r.item_id,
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
                    ? (addSsRatioByItem.get(r.item_id) ?? 0)
                    : 0,
            };
        })
        .filter((row): row is NonNullable<typeof row> => row !== null);
    if (ssValues.length > 0) {
        await tx.$executeRaw`
                WITH input AS (
                    SELECT * FROM jsonb_to_recordset(${JSON.stringify(ssValues)}::jsonb) AS x(
                        item_id text, month integer, year integer,
                        mean_absolute_error numeric, safety_stock_quantity numeric,
                        safety_stock_ratio numeric, z_value_used numeric, lead_time_used integer,
                        avg_forecast numeric, total_forecast numeric, need_produce numeric,
                        additional_ratio numeric
                    )
                )
                INSERT INTO "fg_safety_stocks" (
                    item_id, item_type, month, year, mean_absolute_error, safety_stock_quantity,
                    safety_stock_ratio, z_value_used, lead_time_used, avg_forecast,
                    total_forecast, need_produce, additional_ratio, created_at, updated_at
                )
                SELECT item_id, 'FG'::"ItemType", month, year, mean_absolute_error, safety_stock_quantity,
                       safety_stock_ratio, z_value_used, lead_time_used, avg_forecast,
                       total_forecast, need_produce, additional_ratio, NOW() AT TIME ZONE 'UTC', NOW() AT TIME ZONE 'UTC'
                FROM input
                ON CONFLICT (item_id, month, year) DO UPDATE SET
                    mean_absolute_error   = EXCLUDED.mean_absolute_error,
                    safety_stock_quantity = EXCLUDED.safety_stock_quantity,
                    safety_stock_ratio    = EXCLUDED.safety_stock_ratio,
                    z_value_used          = EXCLUDED.z_value_used,
                    lead_time_used        = EXCLUDED.lead_time_used,
                    avg_forecast          = EXCLUDED.avg_forecast,
                    total_forecast        = EXCLUDED.total_forecast,
                    need_produce          = EXCLUDED.need_produce,
                    additional_ratio      = EXCLUDED.additional_ratio,
                    updated_at            = NOW() AT TIME ZONE 'UTC'
            `;
    }

    return {
        recordCount: result.length,
        fgCount: new Set(result.map((row) => row.item_id)).size,
        skippedItemIds: concurrentlySkippedItemIds,
    };
};

type RunSetting = {
    use_lead_time: boolean;
    fg_forecast_active: boolean;
    auto_mape_threshold: number | null;
    forecast_method: "MODEL" | "PERCENTAGE";
    sales_history_months: number;
    safety_window_months: number;
};

type SalesPeriod = { year: number; month: number };

/**
 * Monthly sales per FG item over the history window, keyed `item_id|year|month` (BR2). The quantity is the item issuance
 * of the month summed over every channel, also 0. A month without a row takes the copied sales of a FINISHED Prodev
 * Projection (S9a BR16), so real sales replace the copy month by month. Only copy rows with `item_id` count (BR1).
 * Two statements for any number of items.
 */
export const loadItemSalesHistory = async (
    db: Pick<ForecastRunDb, "itemIssuance" | "$queryRaw">,
    itemIds: string[],
    periods: SalesPeriod[],
): Promise<Map<string, number>> => {
    if (itemIds.length === 0 || periods.length === 0) return new Map();
    const [issuanceRows, copies] = await Promise.all([
        db.itemIssuance.groupBy({
            by: ["item_id", "year", "month"] as ["item_id", "year", "month"],
            _sum: { qty: true },
            where: {
                item_type: "FG",
                item_id: { in: itemIds },
                OR: periods.map((p) => ({ year: p.year, month: p.month })),
            },
        }),
        db.$queryRaw<Array<{ item_id: string; year: number; month: number; qty: number }>>`
            SELECT c.item_id, c.year::int AS year, c.month::int AS month, c.qty::int AS qty
            FROM prodev_sales_copies c
            JOIN prodev_projections p ON p.id = c.projection_id AND p.status = 'FINISHED'
            WHERE c.item_id = ANY(${itemIds}::text[])
              AND (c.year * 12 + c.month) = ANY(${periods.map((p) => p.year * 12 + p.month)}::int[])
        `,
    ]);
    const sales = new Map<string, number>();
    for (const copy of copies) sales.set(`${copy.item_id}|${copy.year}|${copy.month}`, copy.qty);
    for (const row of issuanceRows) sales.set(`${row.item_id}|${row.year}|${row.month}`, Number(row._sum.qty ?? 0));
    return sales;
};

/** Eligible FG items (BR1): type FG, status ACTIVE, not in Trash, not Others. `itemId` narrows to one item. */
const findEligibleItems = async (db: Pick<ForecastRunDb, "item">, itemId?: string): Promise<SelectedItem[]> => {
    const rows = await db.item.findMany({
        where: { type: "FG", status: "ACTIVE", deleted_at: null, is_others: false, ...(itemId ? { id: itemId } : {}) },
        select: ITEM_SELECT,
        orderBy: { id: "asc" },
    });
    return rows.map(toSelectedItem);
};

const getRunSetting = async (db: ForecastRunDb): Promise<RunSetting> => {
    const setting = await db.forecastSetting.findUnique({ where: { id: 1 } });
    return setting
        ? {
              use_lead_time: setting.use_lead_time,
              fg_forecast_active: setting.fg_forecast_active,
              auto_mape_threshold: setting.auto_mape_threshold === null
                  ? null
                  : Number(setting.auto_mape_threshold),
              forecast_method: setting.forecast_method,
              sales_history_months: setting.sales_history_months,
              safety_window_months: setting.safety_window_months,
          }
        : {
              use_lead_time: false,
              fg_forecast_active: true,
              auto_mape_threshold: null,
              forecast_method: "MODEL",
              sales_history_months: DEFAULT_SALES_HISTORY_MONTHS,
              safety_window_months: DEFAULT_SAFETY_WINDOW_MONTHS,
          };
};

const runPercentageForecastSnapshot = async (
    db: Prisma.TransactionClient,
    body: RunForecastRequest,
    actorEmail: string,
    setting: RunSetting,
): Promise<ResponseForecastRunDTO> => {
    const item_id = body.item_id;
    const start_year = Number(body.start_year);
    const start_month = Number(body.start_month);
    const horizon = Number(body.horizon ?? DEFAULT_FORECAST_HORIZON);
    const monthsRange = Array.from({ length: horizon }, (_, i: number) =>
        shiftMonth(start_year, start_month, i),
    );
    await lockForecastMonthsShared(db, monthsRange);
    const anchor = shiftMonth(start_year, start_month, -1);
    const historyMonths = Math.max(1, setting.sales_history_months);
    const historyPeriods = Array.from({ length: historyMonths }, (_, i) =>
        shiftMonth(anchor.year, anchor.month, -(historyMonths - 1) + i),
    );

    const eligibleWhere: Prisma.ItemWhereInput = {
        type: "FG",
        status: "ACTIVE",
        deleted_at: null,
        is_others: false,
    };

    const seedItems = await findEligibleItems(db, item_id);
    if (seedItems.length === 0)
        throw new NotFoundError("Item FG tidak ditemukan / tidak aktif");

    const groupIds = new Set<string>();
    const ungroupedIds = new Set<string>();
    for (const seed of seedItems) {
        const gid = seed.forecast_param?.forecast_group?.id ?? null;
        if (gid) groupIds.add(gid);
        else ungroupedIds.add(seed.id);
    }

    // Lock order (flow.md → Run): forecast_groups, then items by id, then parameter rows by item_id.
    // Lock the complete pool, including ineligible members, before computing.
    // Keep all SQL chunks in one serializable transaction: a concurrent edit
    // while locks are acquired rejects the stale snapshot without partial rows.
    if (groupIds.size > 0) {
        await db.$queryRaw`
            SELECT id FROM "forecast_groups"
            WHERE id IN (${Prisma.join([...groupIds])}) ORDER BY id FOR UPDATE
        `;
    }
    const membershipScope = groupIds.size > 0
        ? Prisma.sql`p.forecast_group_id IN (${Prisma.join([...groupIds])}) OR`
        : Prisma.empty;
    await db.$queryRaw`
        SELECT i.id FROM "items" i
        LEFT JOIN "finish_good_forecast_params" p ON p.item_id = i.id
        WHERE ${membershipScope} i.id IN (${Prisma.join(seedItems.map((seed) => seed.id))})
        ORDER BY i.id FOR UPDATE OF i
    `;
    await db.$queryRaw`
        SELECT p.item_id FROM "finish_good_forecast_params" p
        WHERE p.item_id IS NOT NULL
          AND (${membershipScope} p.item_id IN (${Prisma.join(seedItems.map((seed) => seed.id))}))
        ORDER BY p.item_id FOR UPDATE
    `;

    // A targeted run recalculates the whole group so members stay consistent.
    const members: SelectedItem[] = (await db.item.findMany({
        where: {
            ...eligibleWhere,
            OR: [
                ...(groupIds.size
                    ? [{ forecast_params: { some: { forecast_group_id: { in: [...groupIds] } } } }]
                    : []),
                ...(ungroupedIds.size ? [{ id: { in: [...ungroupedIds] } }] : []),
            ],
        },
        select: ITEM_SELECT,
        orderBy: { id: "asc" },
    })).map(toSelectedItem);
    if (members.length === 0)
        throw new NotFoundError("Item FG tidak ditemukan / tidak aktif");
    const memberIds = members.map((m) => m.id);

    const [issuanceMap, stockMap, growthRows] = await Promise.all([
        loadItemSalesHistory(db, memberIds, historyPeriods),
        loadLiveItemStock(db, memberIds),
        db.forecastPercentage.findMany({
            where: { OR: monthsRange.map((m) => ({ year: m.year, month: m.month })) },
            select: { year: true, month: true, value: true },
        }),
    ]);

    const growthMap = new Map<string, number>(
        growthRows.map((g) => [`${g.year}-${g.month}`, Number(g.value)]),
    );
    const growth = monthsRange.map((m) => {
        const key = `${m.year}-${m.month}`;
        return growthMap.has(key) ? growthMap.get(key)! : null;
    });

    const avgById = new Map<string, number>();
    for (const member of members) {
        let sum = 0;
        for (const p of historyPeriods) {
            sum += issuanceMap.get(`${member.id}|${p.year}|${p.month}`) ?? 0;
        }
        avgById.set(member.id, sum / historyMonths);
    }

    const byGroup = new Map<string | null, PercentageMember[]>();
    const codeById = new Map<string, string>();
    const memberById = new Map(members.map((m) => [m.id, m]));
    for (const member of members) {
        codeById.set(member.id, member.sku);
        const gid = member.forecast_param?.forecast_group?.id ?? null;
        const list = byGroup.get(gid) ?? [];
        list.push({
            item_id: member.id,
            role: member.forecast_param?.forecast_role ?? null,
            edar: Number(member.forecast_param?.distribution_percentage ?? 0),
            avg: avgById.get(member.id) ?? 0,
            opening_stock: stockMap.get(member.id) ?? 0,
            safety_percentage: Number(member.forecast_param?.safety_percentage ?? 0),
            z_value: Number(member.forecast_param?.z_value ?? 1.65),
            lead_time: member.forecast_param?.lead_time ?? 30,
        });
        byGroup.set(gid, list);
    }
    const groups: PercentageGroup[] = [...byGroup.entries()].map(
        ([group_id, list]) => ({ group_id, members: list }),
    );

    const result = runPercentageEngine({
        groups,
        periods: monthsRange,
        growth,
        safety_window_months: setting.safety_window_months,
    });

        const skippedSkus = result.skipped.map((s) => codeById.get(s.item_id) ?? s.item_id);
    const skippedDetails = result.skipped.map((s) => ({
        sku: codeById.get(s.item_id) ?? s.item_id,
        reason: s.reason,
    }));

    if (result.rows.length === 0) {
        const growthMissing = skippedDetails.some(
            (d) => d.reason === "GROWTH_NOT_CONFIGURED",
        );
        return {
            message: growthMissing
                ? `Data persentase forecast untuk periode ${start_month}/${start_year} belum diatur — mode Percentage tidak dijalankan.`
                : `Tidak ada item yang dihitung pada mode Percentage — ${skippedSkus.length} item dilewati.`,
            processed_fg_count: 0,
            processed_record_count: 0,
            skipped_fg_count: skippedSkus.length,
            skipped_items: skippedSkus,
            skipped_details: skippedDetails,
        };
    }

    const batch: BatchRow[] = result.rows.map((row) => ({
        item_id: row.item_id,
        month: row.month,
        year: row.year,
        base_forecast: row.base_forecast,
        trend: row.trend,
        model_used: "PERCENTAGE",
        system_ratio: 0,
        is_actionable: row.is_actionable,
        absolute_error: null,
        mape: null,
        current_stock: stockMap.get(row.item_id) ?? 0,
        percentage_final_forecast: row.final_forecast,
        percentage_need_produce: row.need_produce,
        percentage_parameters: {
            reference_distribution_percentage: memberById.get(row.item_id)?.forecast_param?.reference_distribution_percentage == null
                ? null : Number(memberById.get(row.item_id)?.forecast_param?.reference_distribution_percentage),
            distribution_percentage: Number(memberById.get(row.item_id)?.forecast_param?.distribution_percentage ?? 0),
            safety_percentage: Number(memberById.get(row.item_id)?.forecast_param?.safety_percentage ?? 0),
        },
    }));

    const percentageSafety = new Map<string, PercentageSafetySeed>();
    for (const s of result.safety) {
        const member = memberById.get(s.item_id);
        percentageSafety.set(`${s.item_id}|${s.year}|${s.month}`, {
            avg_forecast: s.avg_forecast,
            total_forecast: s.total_forecast,
            safety_stock_quantity: s.safety_stock_quantity,
            z_value: Number(member?.forecast_param?.z_value ?? 1.65),
            lead_time: member?.forecast_param?.lead_time ?? 30,
        });
    }

    const generatedIn = new Date();
    generatedIn.setUTCHours(0, 0, 0, 0);
    const generatedInStr = generatedIn.toISOString().slice(0, 10);
    const itemIdsForRun = [...new Set(batch.map((r) => r.item_id))].sort();
    const rowsByItem = groupRowsByItem(batch);

    let processedRecordCount = 0;
    let processedFgCount = 0;
    for (let i = 0; i < itemIdsForRun.length; i += FORECAST_RUN_CHUNK_SIZE) {
        const chunkResult = await processRunChunk({
            tx: db,
            chunkItemIds: itemIdsForRun.slice(i, i + FORECAST_RUN_CHUNK_SIZE),
            isTargetedRun: Boolean(item_id),
            rowsByItem,
            safetyStockSeeds: new Map(),
            existingAdditionalRatios: new Map(),
            monthsRange,
            startMonth: start_month,
            startYear: start_year,
            generatedIn: generatedInStr,
            actorEmail,
            percentageSafety,
        });
        processedRecordCount += chunkResult.recordCount;
        processedFgCount += chunkResult.fgCount;
    }

    return {
        message: `Forecast Percentage berhasil disimpan: ${processedRecordCount} record.`,
        processed_fg_count: processedFgCount,
        processed_record_count: processedRecordCount,
        skipped_fg_count: skippedSkus.length,
        skipped_items: skippedSkus,
        skipped_details: skippedDetails,
    };
};

const runPercentageForecast = async (
    db: ForecastRunDb,
    body: RunForecastRequest,
    actorEmail: string,
    setting: RunSetting,
): Promise<ResponseForecastRunDTO> => {
    try {
        return await db.$transaction(
            (tx) => runPercentageForecastSnapshot(tx, body, actorEmail, setting),
            {
                timeout: FORECAST_RUN_TRANSACTION_TIMEOUT_MS,
                isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
            },
        );
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError) {
            // Adapter-pg wraps raw SQL conflicts as P2010, retaining PostgreSQL
            // SQLSTATE in driverAdapterError.cause instead of Prisma P2034.
            const adapterError = error.meta?.driverAdapterError;
            const cause = typeof adapterError === "object" && adapterError !== null && "cause" in adapterError
                ? adapterError.cause
                : null;
            const sqlState = error.meta?.code ?? (
                typeof cause === "object" && cause !== null && "originalCode" in cause
                    ? cause.originalCode
                    : null
            );
            const retryableConflict = error.code === "P2034" || (
                error.code === "P2010" && (sqlState === "40001" || sqlState === "40P01")
            );
            if (retryableConflict) {
                throw new BadRequestError("Data grup forecast berubah selama proses. Jalankan ulang forecast Percentage; tidak ada hasil parsial yang disimpan.");
            }
        }
        throw error;
    }
};

export const runForecast = async (
    db: ForecastRunDb,
    body: RunForecastRequest,
    actorEmail: string,
): Promise<ResponseForecastRunDTO> => {
    const item_id = body.item_id;
    const start_year = Number(body.start_year);
    const start_month = Number(body.start_month);
    const horizon = Number(body.horizon ?? DEFAULT_FORECAST_HORIZON);
    assertForecastPeriodRange(start_year, start_month, horizon);
    const model_used = body.model_used ?? "AUTO";

    const anchor = shiftMonth(start_year, start_month, -1);
    const monthsRange = Array.from({ length: horizon }, (_, i: number) =>
        shiftMonth(start_year, start_month, i),
    );

    const setting = await getRunSetting(db);
    // PERCENTAGE only runs while the FG forecast is active. An inactive stored
    // combination falls back to MODEL rather than silently using percentages.
    if (setting.forecast_method === "PERCENTAGE" && setting.fg_forecast_active) {
        return runPercentageForecast(db, body, actorEmail, setting);
    }

    const withFallbackMessage = (result: ResponseForecastRunDTO): ResponseForecastRunDTO =>
        setting.forecast_method === "PERCENTAGE" && !setting.fg_forecast_active
            ? { ...result, message: `FG forecast tidak aktif; forecast menggunakan MODEL. ${result.message}` }
            : result;

    const items = await findEligibleItems(db, item_id);
    if (items.length === 0)
        throw new NotFoundError("Item FG tidak ditemukan / tidak aktif");
    const itemIds = items.map((item) => item.id);

    const histPeriods = Array.from({ length: FORECAST_HISTORY_MONTHS }, (_, i) =>
        shiftMonth(anchor.year, anchor.month, -(FORECAST_HISTORY_MONTHS - 1) + i),
    );

    const [issuanceMap, stockMap, existingForecasts] =
        await Promise.all([
            loadItemSalesHistory(db, itemIds, histPeriods),
            loadLiveItemStock(db, itemIds),
            db.forecast.findMany({
                where: {
                    item_id: { in: itemIds },
                    OR: monthsRange.map((m) => ({
                        year: m.year,
                        month: m.month,
                    })),
                },
                select: {
                    item_id: true,
                    month: true,
                    year: true,
                    additional_ratio: true,
                },
            }),
        ]);

    const addRatioMap = new Map<string, number>();
    for (const f of existingForecasts) {
        addRatioMap.set(
            `${f.item_id}|${f.month}|${f.year}`,
            Number(f.additional_ratio ?? 0),
        );
    }
    const selectionMetric: ForecastAccuracyMetric = setting.fg_forecast_active ? "MAE" : "MAPE";

    const { batch, ssSeed, skippedItemIds, skippedReasons } =
        prepareRunCandidates({
            items,
            isTargetedRun: Boolean(item_id),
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
        return withFallbackMessage(resolveEmptyBatchOutcome({
            isTargetedRun: Boolean(item_id),
            skippedItemIds,
            skippedReasons,
            anchor,
        }));
    }

    const generatedIn = new Date();
    generatedIn.setUTCHours(0, 0, 0, 0);
    const generatedInStr = generatedIn.toISOString().slice(0, 10);

    const itemIdsForRun = [...new Set(batch.map((r) => r.item_id))].sort();
    const rowsByItem = groupRowsByItem(batch);

    let processedRecordCount = 0;
    let processedFgCount = 0;

    let firstChunkError: unknown = null;
    for (let i = 0; i < itemIdsForRun.length; i += FORECAST_RUN_CHUNK_SIZE) {
        const chunk = itemIdsForRun.slice(i, i + FORECAST_RUN_CHUNK_SIZE);
        try {
            const chunkResult = await db.$transaction(
                (tx) =>
                    processRunChunk({
                        tx,
                        chunkItemIds: chunk,
                        isTargetedRun: Boolean(item_id),
                        rowsByItem,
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
            for (const skippedId of chunkResult.skippedItemIds) {
                const skippedItem = items.find((item) => item.id === skippedId);
                skippedItemIds.push(skippedItem?.sku ?? skippedId);
                skippedReasons.set(skippedItem?.sku ?? skippedId, "FG_NOT_ELIGIBLE");
            }
        } catch (err) {
            if (item_id && err instanceof NotFoundError) throw err;
            // Prior chunks already committed and persist. Fail-fast: stop and
            // surface a clear, explainable error with counts committed so far.
            firstChunkError = err;
            break;
        }
    }

    if (firstChunkError) {
        throw new Error(
            `Forecast global run gagal pada sebagian item (sudah tersimpan ${processedRecordCount} record / ${processedFgCount} item): ${
                firstChunkError instanceof Error
                    ? firstChunkError.message
                    : String(firstChunkError)
            }`,
        );
    }

    // L2: a skipped FG keeps the rows of its earlier run; say so, so the planner does not read them as new.
    const skippedNote = skippedItemIds.length > 0
        ? ` ${skippedItemIds.length} item dilewati; forecast sebelumnya tetap dipakai untuk item tersebut.`
        : "";
    return withFallbackMessage({
        message: `Forecast berhasil disimpan: ${processedRecordCount} record.${skippedNote}`,
        processed_fg_count: processedFgCount,
        processed_record_count: processedRecordCount,
        skipped_fg_count: skippedItemIds.length,
        skipped_items: skippedItemIds,
        skipped_details: skippedItemIds.map((sku) => ({ sku, reason: skippedReasons.get(sku) ?? "FG_NOT_ELIGIBLE" })),
    });
};
