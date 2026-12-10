import { Prisma, type PrismaClient } from "@prisma/client";
import { BadRequestError, NotFoundError } from "../../../../../lib/errors.js";
import type {
    RequestForecastRmDTO,
    ResponseForecastRmRunDTO,
} from "@erp/shared/forecast/rm/rm-forecast.schema";
import { DEFAULT_RM_Z_VALUE } from "@erp/shared/inventory/rm/rm.schema";
import type { ForecastModelDecisionReasonDTO } from "@erp/shared/enums";
import { FORECAST_AUTO_SWITCH_MARGIN_DEFAULT } from "@erp/shared/forecast/settings/settings.schema";
import {
    CONCRETE_MODELS,
    runForecastEngine,
    type ConcreteForecastModel,
    type ForecastAccuracyMetric,
    type ForecastEngineOptions,
    type ForecastModelDecision,
    type ForecastModelKey,
} from "../../../../../lib/planning/forecast.engine.js";
import {
    SYSTEM_RATIO_MAX,
    SYSTEM_RATIO_MIN,
    calculateNeedProduce,
    getTrend,
    isSystemRatioOutOfRange,
    leadTimeFactor,
    resolveFinalForecast,
    resolveMae,
    roundForecastQuantity,
    safetyStockQty,
    safetyStockRatio,
    systemRatio,
    type ForecastTrend,
} from "../../../../../lib/planning/forecast.formula.utils.js";
import { assertForecastPeriodRange, monthDate, shiftMonth } from "../../internal/forecast.period.utils.js";
import { loadOperationalRmStock } from "../../internal/forecast.stock.shared.js";
import {
    RM_SELECT,
    type ForecastRmPeriod,
    type SelectedRM,
} from "./rm-forecast.types.shared.js";
import type { ForecastRmRunDb } from "./rm-forecast.db.shared.js";
import { resolveRmUsageMap, rmUsageSourceOf, rmUsageTotal } from "./rm-usage.shared.js";

// The old RM engine still plans RM rows by slug (S3b-2 moves it to items, BR22). The contract request no longer has `rm_slug`.
export type RunForecastRmRequest = Pick<RequestForecastRmDTO, "horizon" | "model_used"> & {
    rm_slug?: string;
} & Required<Pick<RequestForecastRmDTO, "start_month" | "start_year">>;

const DEFAULT_FORECAST_HORIZON = 4;
const FORECAST_RUN_CHUNK_SIZE = 500;
const FORECAST_RUN_TRANSACTION_TIMEOUT_MS = 120_000;
const FORECAST_HISTORY_MONTHS = 14;
/** One-step points that score a model in the RM mode (BR2). */
const RM_MODE_SCORING_WINDOW = 6;

export type ForecastRmSkipReason =
    | "NO_ANCHOR_ISSUANCE"
    | "SYSTEM_RATIO_OUT_OF_RANGE";

export type BatchRmRow = {
    rm_id: string;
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

export type SafetyStockRmSeed = {
    rm_id: string;
    mae: number;
    ss_qty: number;
    ss_ratio: number;
    z_value: number;
    lead_time_used: number | null;
    total_forecast: number;
    avg_forecast: number;
};

/** The model decision of one RM for its run period (BR9): the Auto pick, or `MANUAL` for a chosen model. */
export type RmModelDecision = Omit<ForecastModelDecision, "reason"> & {
    reason: ForecastModelDecisionReasonDTO;
};

/** The previous model per RM id (BR3); null when the RM has none. */
export type RmPreviousModels = ReadonlyMap<string, ConcreteForecastModel | null>;

export type PreparedRmRun = {
    batch: BatchRmRow[];
    ssSeed: Map<string, SafetyStockRmSeed>;
    skippedRmIds: string[];
    skippedReasons: Map<string, ForecastRmSkipReason>;
    /** RM mode only (BR1): one decision per RM in the batch. */
    decisions: Map<string, RmModelDecision>;
};

export type PrepareRmRunCandidatesArgs = {
    rms: SelectedRM[];
    isTargetedRun: boolean;
    anchor: ForecastRmPeriod;
    histPeriods: ForecastRmPeriod[];
    monthsRange: ForecastRmPeriod[];
    horizon: number;
    modelUsed: ForecastModelKey;
    selectionMetric: ForecastAccuracyMetric;
    mapeThreshold: number | null;
    /** Auto switch margin of the RM mode (BR6, BR8). */
    switchMargin: number;
    /** Read before scoring (BR3); the RM mode only. */
    previousModels: RmPreviousModels;
    useLeadTime: boolean;
    fgForecastActive: boolean;
    issuanceMap: Map<string, number>;
    stockMap: Map<string, number>;
    leadTimeMap: Map<string, number>;
    zValueMap: Map<string, number>;
};

export const prepareRmRunCandidates = ({
    rms,
    isTargetedRun,
    anchor,
    histPeriods,
    monthsRange,
    horizon,
    modelUsed,
    selectionMetric,
    mapeThreshold,
    switchMargin,
    previousModels,
    useLeadTime,
    fgForecastActive,
    issuanceMap,
    stockMap,
    leadTimeMap,
    zValueMap,
}: PrepareRmRunCandidatesArgs): PreparedRmRun => {
    const batch: BatchRmRow[] = [];
    const ssSeed = new Map<string, SafetyStockRmSeed>();
    const skippedRmIds: string[] = [];
    const skippedReasons = new Map<string, ForecastRmSkipReason>();
    const decisions = new Map<string, RmModelDecision>();
    // BR1: the RM mode is the RM run while FG Forecast is inactive; every other run keeps its pick (BR11).
    const rmMode = !fgForecastActive;

    for (const rm of rms) {
        const rawHistory = histPeriods.map(
            (p) => issuanceMap.get(`${rm.id}|${p.year}|${p.month}`) ?? 0,
        );
        const anchorIssuance =
            issuanceMap.get(`${rm.id}|${anchor.year}|${anchor.month}`) ?? 0;
        if (anchorIssuance <= 0) {
            skippedRmIds.push(rm.barcode ?? rm.id);
            skippedReasons.set(rm.barcode ?? rm.id, "NO_ANCHOR_ISSUANCE");
            continue;
        }

        // An RM without a preferred supplier lead time still runs; it gets no lead-time adjustment.
        const leadTimeDays = leadTimeMap.get(rm.id);

        const firstNonZero = rawHistory.findIndex((v) => v > 0);
        const engineHistory = firstNonZero >= 0 ? rawHistory.slice(firstNonZero) : [];
        const lastActual = rawHistory[rawHistory.length - 1] ?? 0;

        const previousModel = previousModels.get(rm.id) ?? null;
        const engineOptions: ForecastEngineOptions = rmMode
            ? {
                  selectionMetric,
                  mapeThreshold,
                  metricMode: "ROLLING",
                  scoringWindow: RM_MODE_SCORING_WINDOW,
                  ...(modelUsed === "AUTO"
                      ? { incumbent: { previousModel, margin: switchMargin, threshold: mapeThreshold } }
                      : {}),
              }
            : { selectionMetric, mapeThreshold, metricMode: "ROLLING" };
        const {
            forecasted: rawForecasted,
            modelActuallyUsed,
            mae: engineMae,
            mape: engineMape,
            decision: autoDecision,
        } = runForecastEngine(
            modelUsed,
            engineHistory.length >= 2 ? engineHistory : [0, 0],
            horizon,
            engineOptions,
        );

        const forecasted = rawForecasted.map(roundForecastQuantity);
        const firstForecastVal = forecasted[0] ?? 0;
        const mae = resolveMae(engineMae, firstForecastVal, lastActual);
        const mape = engineMape !== null && Number.isFinite(engineMape) ? engineMape : null;

        const zValue = zValueMap.get(rm.id)
            ?? Number(rm.forecast_param?.z_value ?? DEFAULT_RM_Z_VALUE);
        const ltFactor = leadTimeDays === undefined ? 1 : leadTimeFactor(useLeadTime, leadTimeDays);
        const ssQty = fgForecastActive ? safetyStockQty(zValue, mae, ltFactor) : 0;
        const totalFc = forecasted.reduce((a, b) => a + b, 0);
        const ssRatio = fgForecastActive ? safetyStockRatio(ssQty, firstForecastVal) : 0;
        const sysRatio = systemRatio(firstForecastVal, lastActual);
        const currentStockVal = stockMap.get(rm.id) ?? 0;

        if (isSystemRatioOutOfRange(sysRatio)) {
            const message = `System ratio RM ${rm.barcode ?? rm.id} di luar batas ${SYSTEM_RATIO_MIN} sampai ${SYSTEM_RATIO_MAX}`;
            if (isTargetedRun) throw new BadRequestError(message);
            skippedRmIds.push(rm.barcode ?? rm.id);
            skippedReasons.set(rm.barcode ?? rm.id, "SYSTEM_RATIO_OUT_OF_RANGE");
            continue;
        }

        for (let i = 0; i < monthsRange.length; i++) {
            const m = monthsRange[i]!;
            const projected = Number.isFinite(forecasted[i]) ? forecasted[i]! : 0;
            const isActionable = i === 0;
            batch.push({
                rm_id: rm.id,
                month: m.month,
                year: m.year,
                base_forecast: projected,
                trend: getTrend(projected, lastActual),
                model_used: modelActuallyUsed,
                system_ratio: sysRatio,
                is_actionable: isActionable,
                absolute_error: Number.isFinite(mae) ? mae : 0,
                mape,
                current_stock: currentStockVal,
            });
        }

        ssSeed.set(rm.id, {
            rm_id: rm.id,
            mae: Number.isFinite(mae) ? mae : 0,
            ss_qty: Number.isFinite(ssQty) ? ssQty : 0,
            ss_ratio: Number.isFinite(ssRatio) ? ssRatio : 0,
            z_value: zValue,
            lead_time_used: leadTimeDays ?? null,
            total_forecast: totalFc,
            avg_forecast: firstForecastVal,
        });

        if (rmMode) {
            // The engine returns a decision only for Auto with an incumbent. A chosen model gets
            // MANUAL: the frozen previous model without its MAPE, and no best model (BR9, AC29).
            decisions.set(rm.id, autoDecision ?? {
                previousModel,
                previousMape: null,
                bestModel: null,
                bestMape: null,
                chosenModel: modelActuallyUsed,
                chosenMape: mape,
                reason: "MANUAL",
            });
        }
    }

    return { batch, ssSeed, skippedRmIds, skippedReasons, decisions };
};

type PreviousModelDb = Pick<Prisma.TransactionClient, "$queryRaw">;

const isConcreteModel = (value: string | null): value is ConcreteForecastModel =>
    value !== null && (CONCRETE_MODELS as readonly string[]).includes(value);

/**
 * The previous model of each RM for run period M, in one query (BR3, D09). Order of
 * `flow.md` → Previous model: the frozen `previous_model` of the RM's decision of M; else the
 * `chosen_model` of its latest decision before M; else `rm_forecasts.model_used` of M−1 when
 * that row holds a concrete model and was last written before `model_decisions_since` (D-2).
 */
export const readRmPreviousModels = async (
    db: PreviousModelDb,
    rmIds: string[],
    period: ForecastRmPeriod,
): Promise<Map<string, ConcreteForecastModel | null>> => {
    if (rmIds.length === 0) return new Map();
    const previousPeriod = shiftMonth(period.year, period.month, -1);
    const rows = await db.$queryRaw<Array<{ rm_id: string; previous_model: string | null }>>`
        SELECT "input"."rm_id",
               CASE
                   WHEN "own"."rm_id" IS NOT NULL THEN "own"."previous_model"::text
                   ELSE COALESCE("earlier"."chosen_model", "legacy"."model_used")::text
               END AS "previous_model"
        FROM unnest(${rmIds}::text[]) AS "input"("rm_id")
        LEFT JOIN "rm_forecast_model_decisions" AS "own"
               ON "own"."rm_id" = "input"."rm_id"
              AND "own"."year" = ${period.year}::smallint
              AND "own"."month" = ${period.month}::smallint
        LEFT JOIN LATERAL (
            SELECT "decision"."chosen_model"
            FROM "rm_forecast_model_decisions" AS "decision"
            WHERE "decision"."rm_id" = "input"."rm_id"
              AND ("decision"."year", "decision"."month") < (${period.year}::smallint, ${period.month}::smallint)
            ORDER BY "decision"."year" DESC, "decision"."month" DESC
            LIMIT 1
        ) AS "earlier" ON TRUE
        LEFT JOIN "rm_forecasts" AS "legacy"
               ON "legacy"."rm_id" = "input"."rm_id"
              AND "legacy"."year" = ${previousPeriod.year}::smallint
              AND "legacy"."month" = ${previousPeriod.month}::smallint
              AND "legacy"."model_used" NOT IN ('AUTO', 'PERCENTAGE')
              AND "legacy"."updated_at" < (
                  SELECT "setting"."model_decisions_since" FROM "forecast_settings" AS "setting" WHERE "setting"."id" = 1
              )
    `;
    return new Map(rows.map((row) => [row.rm_id, isConcreteModel(row.previous_model) ? row.previous_model : null]));
};

export type ResolveEmptyBatchOutcomeArgs = {
    isTargetedRun: boolean;
    skippedRmIds: string[];
    skippedReasons: Map<string, ForecastRmSkipReason>;
    anchor: ForecastRmPeriod;
};

type RmFindManyArgs = {
    where: Prisma.RawMaterialWhereInput;
    select: typeof RM_SELECT;
};

export type RmRunLookupDb = {
    rawMaterial: {
        findMany: (args: RmFindManyArgs) => Promise<SelectedRM[]>;
    };
    $queryRaw: PrismaClient["$queryRaw"];
};

const isInvalidByteSequenceError = (err: unknown): boolean =>
    err instanceof Error && /invalid byte sequence/i.test(err.message);

export const findEligibleRmsForRun = async (
    db: RmRunLookupDb,
    rmSlug: string | undefined,
): Promise<{ rms: SelectedRM[]; skippedRmIds: string[] }> => {
    // BR15: an Others RM is forecast by hand only; no run selects it.
    const activeWhere = { deleted_at: null, is_others: false };
    if (rmSlug) {
        return {
            rms: await db.rawMaterial.findMany({
                where: { ...activeWhere, slug: rmSlug },
                select: RM_SELECT,
            }),
            skippedRmIds: [],
        };
    }

    try {
        return {
            rms: await db.rawMaterial.findMany({
                where: activeWhere,
                select: RM_SELECT,
            }),
            skippedRmIds: [],
        };
    } catch (err) {
        if (!isInvalidByteSequenceError(err)) throw err;
    }

    const ids = await db.$queryRaw<Array<{ id: string }>>`
        SELECT id
        FROM "raw_materials"
        WHERE deleted_at IS NULL AND is_others = false
        ORDER BY id ASC
    `;
    // D09: the ids are read in one batch. A batch that fails on a corrupt value is halved until the corrupt RM stands
    // alone, so a clean run costs one read, not one read per RM. The corrupt RM is skipped, as before.
    const rms: SelectedRM[] = [];
    const skippedRmIds: string[] = [];
    const readBatch = async (batch: string[]): Promise<void> => {
        try {
            rms.push(...await db.rawMaterial.findMany({ where: { ...activeWhere, id: { in: batch } }, select: RM_SELECT }));
        } catch (err) {
            if (!isInvalidByteSequenceError(err)) throw err;
            const [only] = batch;
            if (batch.length === 1 && only !== undefined) {
                skippedRmIds.push(only);
                return;
            }
            const middle = Math.ceil(batch.length / 2);
            await readBatch(batch.slice(0, middle));
            await readBatch(batch.slice(middle));
        }
    };
    const orderedIds = ids.map((row) => row.id);
    if (orderedIds.length > 0) await readBatch(orderedIds);
    const position = new Map(orderedIds.map((id, index) => [id, index]));
    rms.sort((left, right) => (position.get(left.id) ?? 0) - (position.get(right.id) ?? 0));
    return { rms, skippedRmIds };
};

// When every RM candidate got skipped, a targeted run (single rm_slug) has
// nowhere else to report the failure but an error — the user asked for one
// specific RM and it can't be forecasted. A bulk run has no single target to
// blame: skipping everyone is a valid outcome (e.g. a fresh anchor month with
// no issuance yet), not a system failure, so it must complete successfully
// with a full skip report instead of failing the whole background job.
export const resolveEmptyBatchOutcome = ({
    isTargetedRun,
    skippedRmIds,
    skippedReasons,
    anchor,
}: ResolveEmptyBatchOutcomeArgs): ResponseForecastRmRunDTO => {
    const ratioOverflowCount = skippedRmIds.filter(
        (code) => skippedReasons.get(code) === "SYSTEM_RATIO_OUT_OF_RANGE",
    ).length;
    const noUsageCount = skippedRmIds.filter(
        (code) => skippedReasons.get(code) === "NO_ANCHOR_ISSUANCE",
    ).length;
    const message = ratioOverflowCount === skippedRmIds.length
        ? `Semua RM dilewati karena system ratio di luar batas ${SYSTEM_RATIO_MIN} sampai ${SYSTEM_RATIO_MAX} (${skippedRmIds.length} RM)`
        : noUsageCount === skippedRmIds.length
          ? `Tidak ada pemakaian RM dari BOM atau RM issuance (anchor ${anchor.month}/${anchor.year})`
          : `Tidak ada RM yang bisa di-run: ${noUsageCount} RM tanpa pemakaian di anchor ${anchor.month}/${anchor.year}, ${ratioOverflowCount} RM dengan system ratio di luar batas`;

    if (isTargetedRun) throw new BadRequestError(message);

    return {
        message: `${message} — ${skippedRmIds.length} RM dilewati, tidak ada yang diproses.`,
        processed_rm_count: 0,
        processed_record_count: 0,
        skipped_rm_count: skippedRmIds.length,
        skipped_items: skippedRmIds,
    };
};

export const groupRmRowsByRm = (batch: BatchRmRow[]): Map<string, BatchRmRow[]> => {
    const rowsByRm = new Map<string, BatchRmRow[]>();
    for (const row of batch) {
        const rows = rowsByRm.get(row.rm_id) ?? [];
        rows.push(row);
        rowsByRm.set(row.rm_id, rows);
    }
    return rowsByRm;
};

export type ProcessRmRunChunkArgs = {
    tx: Prisma.TransactionClient;
    chunkRmIds: string[];
    isTargetedRun: boolean;
    rowsByRm: Map<string, BatchRmRow[]>;
    safetyStockSeeds: Map<string, SafetyStockRmSeed>;
    existingAdditionalRatios: Map<string, number>;
    monthsRange: ForecastRmPeriod[];
    startMonth: number;
    startYear: number;
    generatedIn: string;
    actorEmail: string;
    fgForecastActive: boolean;
    /** RM mode only (BR1, BR9); absent while FG Forecast is active (BR11). */
    modelDecisions?: RmRunModelDecisions;
};

/** The previous models read before scoring, the decisions, and the settings the run used. */
export type RmRunModelDecisions = {
    previousModels: RmPreviousModels;
    decisions: ReadonlyMap<string, RmModelDecision>;
    margin: number;
    threshold: number | null;
};

export type ProcessRmRunChunkResult = {
    recordCount: number;
    rmCount: number;
    skippedRmIds: string[];
};

const findChangedPreviousModels = async (
    tx: Prisma.TransactionClient,
    rmIds: string[],
    preparedPreviousModels: RmPreviousModels,
    period: ForecastRmPeriod,
): Promise<Set<string>> => {
    const current = await readRmPreviousModels(tx, rmIds, period);
    return new Set(
        rmIds.filter((id) => (current.get(id) ?? null) !== (preparedPreviousModels.get(id) ?? null)),
    );
};

type RmModelDecisionWrite = {
    decisions: Array<{ rmId: string; decision: RmModelDecision }>;
    period: ForecastRmPeriod;
    margin: number;
    threshold: number | null;
    actorEmail: string;
};

/**
 * One statement for the chunk (D09). A rerun of period M replaces the values and never
 * changes `previous_model`: the first run of M froze it (BR3, BR9).
 */
const upsertRmModelDecisions = async (
    tx: Prisma.TransactionClient,
    { decisions, period, margin, threshold, actorEmail }: RmModelDecisionWrite,
): Promise<void> => {
    if (decisions.length === 0) return;
    await tx.$executeRaw`
        INSERT INTO "rm_forecast_model_decisions" (
            "rm_id", "year", "month",
            "previous_model", "previous_mape", "best_model", "best_mape",
            "chosen_model", "chosen_mape", "reason",
            "margin_used", "threshold_used", "updated_by", "created_at", "updated_at"
        )
        SELECT "input"."rm_id", ${period.year}::smallint, ${period.month}::smallint,
               "input"."previous_model"::"ForecastModel", "input"."previous_mape",
               "input"."best_model"::"ForecastModel", "input"."best_mape",
               "input"."chosen_model"::"ForecastModel", "input"."chosen_mape",
               "input"."reason"::"ForecastModelDecisionReason",
               ${margin}::numeric, ${threshold}::numeric, ${actorEmail}::text,
               NOW() AT TIME ZONE 'UTC', NOW() AT TIME ZONE 'UTC'
        FROM unnest(
            ${decisions.map((row) => row.rmId)}::text[],
            ${decisions.map((row) => row.decision.previousModel)}::text[],
            ${decisions.map((row) => row.decision.previousMape)}::numeric[],
            ${decisions.map((row) => row.decision.bestModel)}::text[],
            ${decisions.map((row) => row.decision.bestMape)}::numeric[],
            ${decisions.map((row) => row.decision.chosenModel)}::text[],
            ${decisions.map((row) => row.decision.chosenMape)}::numeric[],
            ${decisions.map((row) => row.decision.reason)}::text[]
        ) AS "input"(
            "rm_id", "previous_model", "previous_mape", "best_model", "best_mape",
            "chosen_model", "chosen_mape", "reason"
        )
        ON CONFLICT ("rm_id", "year", "month") DO UPDATE SET
            "previous_mape"  = EXCLUDED."previous_mape",
            "best_model"     = EXCLUDED."best_model",
            "best_mape"      = EXCLUDED."best_mape",
            "chosen_model"   = EXCLUDED."chosen_model",
            "chosen_mape"    = EXCLUDED."chosen_mape",
            "reason"         = EXCLUDED."reason",
            "margin_used"    = EXCLUDED."margin_used",
            "threshold_used" = EXCLUDED."threshold_used",
            "updated_by"     = EXCLUDED."updated_by",
            "updated_at"     = NOW() AT TIME ZONE 'UTC'
    `;
};

export const processRmRunChunk = async ({
    tx,
    chunkRmIds,
    isTargetedRun,
    rowsByRm,
    safetyStockSeeds,
    existingAdditionalRatios,
    monthsRange,
    startMonth,
    startYear,
    generatedIn,
    actorEmail,
    fgForecastActive,
    modelDecisions,
}: ProcessRmRunChunkArgs): Promise<ProcessRmRunChunkResult> => {
    const lockedRms = await tx.$queryRaw<
        Array<{ id: string; deleted_at: Date | null; is_others: boolean }>
    >`
        SELECT id, deleted_at, is_others
        FROM "raw_materials"
        WHERE id IN (${Prisma.join(chunkRmIds)})
        ORDER BY id ASC
        FOR UPDATE
    `;
    // Recheck deletion and Others status under the row lock before reading model history.
    const activeRmIds = lockedRms
        .filter((rm) => rm.deleted_at === null && !rm.is_others)
        .map((rm) => rm.id);
    // D14, AB5: read the previous models again under the RM lock. A run of M−1 or of M that
    // committed after the first read changed the previous model of an RM: skip that RM.
    const changedRmIds = modelDecisions
        ? await findChangedPreviousModels(tx, activeRmIds, modelDecisions.previousModels, {
              year: startYear,
              month: startMonth,
          })
        : new Set<string>();
    const eligibleRmIds = new Set(activeRmIds.filter((id) => !changedRmIds.has(id)));
    const concurrentlySkippedRmIds = chunkRmIds.filter((id) => !eligibleRmIds.has(id));
    if (isTargetedRun && concurrentlySkippedRmIds.length > 0) {
        throw new NotFoundError("RM tidak ditemukan / tidak eligible forecast");
    }

    const eligibleChunkRmIds = chunkRmIds.filter((id) => eligibleRmIds.has(id));
    const chunkRows = eligibleChunkRmIds.flatMap((id) => rowsByRm.get(id) ?? []);
    if (chunkRows.length === 0) {
        return { recordCount: 0, rmCount: 0, skippedRmIds: concurrentlySkippedRmIds };
    }

    const locked = await tx.$queryRaw<
        Array<{ rm_id: string; month: number; year: number; additional_ratio: Prisma.Decimal | null }>
    >`
        SELECT rm_id, month, year, additional_ratio
        FROM "rm_forecasts"
        WHERE rm_id IN (${Prisma.join(eligibleChunkRmIds)})
          AND (${Prisma.join(
              monthsRange.map(
                  (period) => Prisma.sql`(month = ${period.month} AND year = ${period.year})`,
              ),
              " OR ",
          )})
        ORDER BY rm_id ASC, year ASC, month ASC
        FOR UPDATE
    `;
    const lockedByPeriod = new Map<string, number>();
    for (const l of locked) {
        lockedByPeriod.set(`${l.rm_id}|${l.year}|${l.month}`, Number(l.additional_ratio ?? 0));
    }

    const lockedSafetyStocks = await tx.$queryRaw<
        Array<{ rm_id: string; additional_ratio: Prisma.Decimal | null }>
    >`
        SELECT rm_id, additional_ratio
        FROM "rm_safety_stocks"
        WHERE rm_id IN (${Prisma.join(eligibleChunkRmIds)})
          AND month = ${startMonth}
          AND year = ${startYear}
        ORDER BY rm_id ASC
        FOR UPDATE
    `;
    const addSsRatioByRm = new Map(
        lockedSafetyStocks.map((row) => [row.rm_id, Number(row.additional_ratio ?? 0)]),
    );

    const needProduceByPeriod = new Map<string, number>();
    const forecastValues = chunkRows.map((r) => {
        const lockedRatio = lockedByPeriod.get(`${r.rm_id}|${r.year}|${r.month}`);
        const base = r.base_forecast;
        const addRatio =
            lockedRatio !== undefined
                ? lockedRatio
                : (existingAdditionalRatios.get(`${r.rm_id}|${r.month}|${r.year}`) ?? 0);
        const seed = safetyStockSeeds.get(r.rm_id)!;
        const baseSsRatio = fgForecastActive ? Math.round(seed.ss_ratio * 100) / 100 : 0;
        const addSsRatio = fgForecastActive ? (addSsRatioByRm.get(r.rm_id) ?? 0) : 0;
        const finalForecast = roundForecastQuantity(resolveFinalForecast(r.is_actionable, base, baseSsRatio, addSsRatio, addRatio));
        const needProduce = roundForecastQuantity(calculateNeedProduce(r.is_actionable, finalForecast, r.current_stock));
        needProduceByPeriod.set(`${r.rm_id}|${r.year}|${r.month}`, needProduce);
        return {
            rm_id: r.rm_id,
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
        Array<{ rm_id: string; month: number; year: number }>
    >`
        WITH input AS (
            SELECT * FROM jsonb_to_recordset(${JSON.stringify(forecastValues)}::jsonb) AS x(
                rm_id text, month integer, year integer, trend "ForecastTrend",
                base_forecast numeric, final_forecast numeric,
                model_used "ForecastModel", system_ratio numeric, additional_ratio numeric,
                forecast_for date, generated_in date, is_actionable boolean,
                absolute_error numeric, mape numeric, need_produce numeric
            )
        )
        INSERT INTO "rm_forecasts" (
            rm_id, month, year, trend, status,
            base_forecast, final_forecast,
            model_used, system_ratio, additional_ratio,
            forecast_for, generated_in,
            is_actionable, absolute_error, mape, need_produce, updated_by, created_at, updated_at
        )
        SELECT rm_id, month, year, trend, 'DRAFT'::"ForecastStatus",
               base_forecast, final_forecast, model_used, system_ratio, additional_ratio,
               forecast_for, generated_in, is_actionable, absolute_error, mape, need_produce,
               ${actorEmail}, NOW() AT TIME ZONE 'UTC', NOW() AT TIME ZONE 'UTC'
        FROM input
        ON CONFLICT (rm_id, month, year) DO UPDATE SET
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
            updated_at       = NOW() AT TIME ZONE 'UTC'
        WHERE "rm_forecasts".status <> 'FINALIZED'
        RETURNING rm_id, month, year
    `;

    const affected = new Set(result.map((r) => `${r.rm_id}|${r.month}|${r.year}`));
    const ssValues = chunkRows
        .filter((r) => affected.has(`${r.rm_id}|${r.month}|${r.year}`))
        .map((r) => {
            const seed = safetyStockSeeds.get(r.rm_id)!;
            const needProduce = needProduceByPeriod.get(`${r.rm_id}|${r.year}|${r.month}`) ?? 0;
            return {
                rm_id: r.rm_id,
                month: r.month,
                year: r.year,
                mean_absolute_error: seed.mae,
                safety_stock_quantity: fgForecastActive ? seed.ss_qty : 0,
                safety_stock_ratio: fgForecastActive ? seed.ss_ratio : 0,
                z_value_used: seed.z_value,
                lead_time_used: seed.lead_time_used,
                avg_forecast: seed.avg_forecast,
                total_forecast: seed.total_forecast,
                need_produce: needProduce,
                additional_ratio: r.is_actionable ? (addSsRatioByRm.get(r.rm_id) ?? 0) : 0,
            };
        });
    if (ssValues.length > 0) {
        await tx.$executeRaw`
            WITH input AS (
                SELECT * FROM jsonb_to_recordset(${JSON.stringify(ssValues)}::jsonb) AS x(
                    rm_id text, month integer, year integer,
                    mean_absolute_error numeric, safety_stock_quantity numeric,
                    safety_stock_ratio numeric, z_value_used numeric, lead_time_used integer,
                    avg_forecast numeric, total_forecast numeric, need_produce numeric,
                    additional_ratio numeric
                )
            )
            INSERT INTO "rm_safety_stocks" (
                rm_id, month, year, mean_absolute_error, safety_stock_quantity,
                safety_stock_ratio, z_value_used, lead_time_used, avg_forecast,
                total_forecast, need_produce, additional_ratio, created_at, updated_at
            )
            SELECT rm_id, month, year, mean_absolute_error, safety_stock_quantity,
                   safety_stock_ratio, z_value_used, lead_time_used, avg_forecast,
                   total_forecast, need_produce, additional_ratio, NOW() AT TIME ZONE 'UTC', NOW() AT TIME ZONE 'UTC'
            FROM input
            ON CONFLICT (rm_id, month, year) DO UPDATE SET
                mean_absolute_error   = EXCLUDED.mean_absolute_error,
                safety_stock_quantity = EXCLUDED.safety_stock_quantity,
                safety_stock_ratio    = EXCLUDED.safety_stock_ratio,
                z_value_used          = EXCLUDED.z_value_used,
                lead_time_used        = EXCLUDED.lead_time_used,
                avg_forecast          = EXCLUDED.avg_forecast,
                total_forecast        = EXCLUDED.total_forecast,
                need_produce          = EXCLUDED.need_produce,
                updated_at            = NOW() AT TIME ZONE 'UTC'
        `;
    }

    if (modelDecisions) {
        // D-4: a decision only for an RM whose month-M row the upsert returned; a FINALIZED
        // month M keeps its forecast and its decision (BR9, AC22).
        const writtenStartRmIds = new Set(
            result.filter((row) => row.month === startMonth && row.year === startYear).map((row) => row.rm_id),
        );
        await upsertRmModelDecisions(tx, {
            decisions: [...writtenStartRmIds].flatMap((rmId) => {
                const decision = modelDecisions.decisions.get(rmId);
                return decision ? [{ rmId, decision }] : [];
            }),
            period: { year: startYear, month: startMonth },
            margin: modelDecisions.margin,
            threshold: modelDecisions.threshold,
            actorEmail,
        });
    }

    return {
        recordCount: result.length,
        rmCount: new Set(result.map((row) => row.rm_id)).size,
        skippedRmIds: concurrentlySkippedRmIds,
    };
};

const getRunSetting = async (
    db: ForecastRmRunDb,
): Promise<{
    use_lead_time: boolean;
    fg_forecast_active: boolean;
    auto_mape_threshold: number | null;
    auto_switch_margin: number;
}> => {
    const setting = await db.forecastSetting.findUnique({ where: { id: 1 } });
    return setting
        ? {
              use_lead_time: setting.use_lead_time,
              fg_forecast_active: setting.fg_forecast_active,
              auto_mape_threshold: setting.auto_mape_threshold === null
                  ? null
                  : Number(setting.auto_mape_threshold),
              auto_switch_margin: Number(setting.auto_switch_margin),
          }
        : {
              use_lead_time: false,
              fg_forecast_active: true,
              auto_mape_threshold: null,
              auto_switch_margin: FORECAST_AUTO_SWITCH_MARGIN_DEFAULT,
          };
};

export const runRmForecast = async (
    db: ForecastRmRunDb,
    body: RunForecastRmRequest,
    actorEmail: string,
): Promise<ResponseForecastRmRunDTO> => {
    const rm_slug = body.rm_slug;
    const start_year = Number(body.start_year);
    const start_month = Number(body.start_month);
    const horizon = Number(body.horizon ?? DEFAULT_FORECAST_HORIZON);
    assertForecastPeriodRange(start_year, start_month, horizon);
    const model_used = body.model_used ?? "AUTO";

    const anchor = shiftMonth(start_year, start_month, -1);
    const monthsRange = Array.from({ length: horizon }, (_, i: number) =>
        shiftMonth(start_year, start_month, i),
    );

    // BR11: the mode is read once, before the RM selection; this run uses it for every decision.
    const setting = await getRunSetting(db);
    const { rms, skippedRmIds: invalidRmIds } = await findEligibleRmsForRun(db, rm_slug);

    if (rms.length === 0) {
        if (rm_slug || invalidRmIds.length === 0) {
            throw new NotFoundError("RM tidak ditemukan / tidak aktif");
        }
        return resolveEmptyBatchOutcome({
            isTargetedRun: false,
            skippedRmIds: invalidRmIds,
            skippedReasons: new Map(),
            anchor,
        });
    }
    const rmIds = rms.map((r) => r.id);

    const histPeriods = Array.from({ length: FORECAST_HISTORY_MONTHS }, (_, i) =>
        shiftMonth(anchor.year, anchor.month, -(FORECAST_HISTORY_MONTHS - 1) + i),
    );

    const [usageParts, currentStockRows, existingForecasts, preferredSuppliers, forecastParams] =
        await Promise.all([
            resolveRmUsageMap(db, rmIds, histPeriods, rmUsageSourceOf(setting.fg_forecast_active)),
            loadOperationalRmStock(db, rmIds, start_month, start_year),
            db.rMForecast.findMany({
                where: {
                    rm_id: { in: rmIds },
                    OR: monthsRange.map((m) => ({
                        year: m.year,
                        month: m.month,
                    })),
                },
                select: {
                    rm_id: true,
                    month: true,
                    year: true,
                    additional_ratio: true,
                },
            }),
            db.supplierMaterial.findMany({
                where: { raw_material_id: { in: rmIds }, is_preferred: true },
                orderBy: { id: "asc" },
            }),
            db.rawMaterialForecastParam.findMany({
                where: { rm_id: { in: rmIds } },
            }),
        ]);

    const issuanceMap = new Map([...usageParts].map(([key, parts]) => [key, rmUsageTotal(parts)]));
    const stockMap = currentStockRows;
    const addRatioMap = new Map<string, number>();
    for (const f of existingForecasts) {
        addRatioMap.set(`${f.rm_id}|${f.month}|${f.year}`, Number(f.additional_ratio ?? 0));
    }
    const leadTimeMap = new Map<string, number>();
    for (const sm of preferredSuppliers) {
        if (sm.lead_time !== null && !leadTimeMap.has(sm.raw_material_id)) {
            leadTimeMap.set(sm.raw_material_id, sm.lead_time);
        }
    }
    const zValueMap = new Map<string, number>();
    for (const fp of forecastParams) {
        if (fp.rm_id !== null && fp.z_value !== null) zValueMap.set(fp.rm_id, Number(fp.z_value));
    }
    const selectionMetric: ForecastAccuracyMetric = setting.fg_forecast_active ? "MAE" : "MAPE";
    // BR1: only the RM mode reads the previous models (one query before scoring, BR3, D09).
    const rmMode = !setting.fg_forecast_active;
    const previousModels: RmPreviousModels = rmMode
        ? await readRmPreviousModels(db, rmIds, { year: start_year, month: start_month })
        : new Map();

    const { batch, ssSeed, skippedRmIds, skippedReasons, decisions } = prepareRmRunCandidates({
        rms,
        isTargetedRun: Boolean(rm_slug),
        anchor,
        histPeriods,
        monthsRange,
        horizon,
        modelUsed: model_used,
        selectionMetric,
        mapeThreshold: setting.auto_mape_threshold,
        switchMargin: setting.auto_switch_margin,
        previousModels,
        useLeadTime: setting.use_lead_time,
        fgForecastActive: setting.fg_forecast_active,
        issuanceMap,
        stockMap,
        leadTimeMap,
        zValueMap,
    });
    skippedRmIds.push(...invalidRmIds);

    if (batch.length === 0) {
        return resolveEmptyBatchOutcome({
            isTargetedRun: Boolean(rm_slug),
            skippedRmIds,
            skippedReasons,
            anchor,
        });
    }

    const generatedIn = new Date();
    generatedIn.setUTCHours(0, 0, 0, 0);
    const generatedInStr = generatedIn.toISOString().slice(0, 10);

    const rmIdsForRun = [...new Set(batch.map((r) => r.rm_id))].sort();
    const rowsByRm = groupRmRowsByRm(batch);
    const modelDecisions: RmRunModelDecisions | undefined = rmMode
        ? {
              previousModels,
              decisions,
              margin: setting.auto_switch_margin,
              threshold: setting.auto_mape_threshold,
          }
        : undefined;

    let processedRecordCount = 0;
    let processedRmCount = 0;

    let firstChunkError: unknown = null;
    for (let i = 0; i < rmIdsForRun.length; i += FORECAST_RUN_CHUNK_SIZE) {
        const chunk = rmIdsForRun.slice(i, i + FORECAST_RUN_CHUNK_SIZE);
        try {
            const chunkResult = await db.$transaction(
                (tx) =>
                    processRmRunChunk({
                        tx,
                        chunkRmIds: chunk,
                        isTargetedRun: Boolean(rm_slug),
                        rowsByRm,
                        safetyStockSeeds: ssSeed,
                        existingAdditionalRatios: addRatioMap,
                        monthsRange,
                        startMonth: start_month,
                        startYear: start_year,
                        generatedIn: generatedInStr,
                        actorEmail,
                        fgForecastActive: setting.fg_forecast_active,
                        modelDecisions,
                    }),
                { timeout: FORECAST_RUN_TRANSACTION_TIMEOUT_MS },
            );
            processedRecordCount += chunkResult.recordCount;
            processedRmCount += chunkResult.rmCount;
            for (const skippedId of chunkResult.skippedRmIds) {
                const skippedRm = rms.find((r) => r.id === skippedId);
                skippedRmIds.push(skippedRm?.barcode ?? skippedId);
            }
        } catch (err) {
            if (rm_slug && err instanceof NotFoundError) throw err;
            firstChunkError = err;
            break;
        }
    }

    if (firstChunkError) {
        throw new Error(
            `Forecast global run RM gagal pada sebagian RM (sudah tersimpan ${processedRecordCount} record / ${processedRmCount} RM): ${
                firstChunkError instanceof Error ? firstChunkError.message : String(firstChunkError)
            }`,
        );
    }

    return {
        message: `Forecast RM berhasil disimpan: ${processedRecordCount} record.`,
        processed_rm_count: processedRmCount,
        processed_record_count: processedRecordCount,
        skipped_rm_count: skippedRmIds.length,
        skipped_items: skippedRmIds,
    };
};
