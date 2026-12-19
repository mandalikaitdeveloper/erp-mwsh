import { Prisma, type ItemType, type PrismaClient } from "@prisma/client";
import { BadRequestError, ConflictError, NotFoundError } from "../../../../../lib/errors.js";
import type {
    RequestForecastRmDTO,
    ResponseForecastRmRunDTO,
} from "@erp/shared/forecast/rm/rm-forecast.schema";
import { DEFAULT_RM_Z_VALUE } from "@erp/shared/forecast/rm/planning-constants";
import type { ForecastModelDecisionReasonDTO } from "@erp/shared/enums";
import { FORECAST_AUTO_SWITCH_MARGIN_DEFAULT } from "@erp/shared/forecast/settings/settings.schema";
import {
    CONCRETE_MODELS,
    runForecastEngine,
    type ConcreteForecastModel,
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
    resolveFinalForecast,
    resolveMae,
    roundForecastQuantity,
    systemRatio,
    type ForecastTrend,
} from "../../../../../lib/planning/forecast.formula.utils.js";
import { assertForecastPeriodRange, monthDate, shiftMonth } from "../../internal/forecast.period.utils.js";
import { loadLiveStockOfItems } from "../../internal/forecast.stock.shared.js";
import type { ForecastRmPeriod } from "./rm-forecast.types.shared.js";
import type { ForecastRmRunDb } from "./rm-forecast.db.shared.js";
import { itemUsageTotal, loadItemUsageMap } from "./rm-usage.shared.js";
import {
    PLANNED_ITEM_SELECT,
    PLANNED_ITEM_WHERE,
    type PlannedItem,
} from "./rm-planning.item-scope.shared.js";
import { EXCLUDED_FORECAST_SKUS } from "@erp/shared/forecast/rm/planning-constants";

// The RM engine plans items (S3b-2, docs/modules/forecast/rm-items BR22): RM items and FG items with "Rencanakan Pembelian",
// except an Others RM item (BR26, S12c-1 T8c). It runs with FG Forecast inactive only; with FG Forecast active the run is refused (BR22, AC33).
export type RunForecastRmRequest = Pick<RequestForecastRmDTO, "horizon" | "model_used" | "item_id"> &
    Required<Pick<RequestForecastRmDTO, "start_month" | "start_year">>;

/** One code and one message for every refusal of an RM run in FG mode: the route, the worker, and the engine (AC33). */
export const RM_RUN_FG_FORECAST_ACTIVE_CODE = "RM_RUN_FG_FORECAST_ACTIVE";
export const RM_RUN_FG_FORECAST_ACTIVE_MESSAGE = "Run RM hanya untuk mode RM Issuance. Forecast FG sedang aktif.";

/**
 * Refuses the run (409) while FG Forecast is active. A missing settings row counts as active, as in the engine read.
 * The mode is read `FOR SHARE`: a settings save that is still open makes this read wait and then see the saved value.
 * The route calls it before the lock and the enqueue. The worker calls it again before its first write (N4, L142).
 */
export const assertRmRunModeInactive = async (db: Pick<PrismaClient, "$queryRaw">): Promise<void> => {
    const rows = await db.$queryRaw<Array<{ fg_forecast_active: boolean }>>`
        SELECT fg_forecast_active FROM forecast_settings WHERE id = 1 FOR SHARE
    `;
    if (rows[0]?.fg_forecast_active ?? true) {
        throw new ConflictError(RM_RUN_FG_FORECAST_ACTIVE_MESSAGE, RM_RUN_FG_FORECAST_ACTIVE_CODE);
    }
};

const DEFAULT_FORECAST_HORIZON = 4;
const FORECAST_RUN_CHUNK_SIZE = 500;
const FORECAST_RUN_TRANSACTION_TIMEOUT_MS = 120_000;
const FORECAST_HISTORY_MONTHS = 14;
/** One-step points that score a model (BR2). */
const RM_MODE_SCORING_WINDOW = 6;
export const ITEM_NOT_ACTIVE = "Item tidak ditemukan / tidak aktif";
const ITEM_NOT_ELIGIBLE = "Item tidak ditemukan / tidak eligible forecast";

export type ForecastRmSkipReason =
    | "NO_ANCHOR_ISSUANCE"
    | "SYSTEM_RATIO_OUT_OF_RANGE";

export type BatchRmRow = {
    item_id: string;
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
    item_id: string;
    mae: number;
    ss_qty: number;
    ss_ratio: number;
    z_value: number;
    lead_time_used: number | null;
    total_forecast: number;
    avg_forecast: number;
};

/** The model decision of one item for its run period (BR9): the Auto pick, or `MANUAL` for a chosen model. */
export type RmModelDecision = Omit<ForecastModelDecision, "reason"> & {
    reason: ForecastModelDecisionReasonDTO;
};

/** The previous model per item id (BR3); null when the item has none. */
export type RmPreviousModels = ReadonlyMap<string, ConcreteForecastModel | null>;

export type PreparedRmRun = {
    batch: BatchRmRow[];
    ssSeed: Map<string, SafetyStockRmSeed>;
    /** SKUs of the skipped items (the wire `skipped_items`). */
    skippedSkus: string[];
    skippedReasons: Map<string, ForecastRmSkipReason>;
    /** One decision per item in the batch. */
    decisions: Map<string, RmModelDecision>;
};

export type PrepareRmRunCandidatesArgs = {
    items: PlannedItem[];
    isTargetedRun: boolean;
    anchor: ForecastRmPeriod;
    histPeriods: ForecastRmPeriod[];
    monthsRange: ForecastRmPeriod[];
    horizon: number;
    modelUsed: ForecastModelKey;
    mapeThreshold: number | null;
    /** Auto switch margin (BR6, BR8). */
    switchMargin: number;
    /** Read before scoring (BR3). */
    previousModels: RmPreviousModels;
    /** Usage per `item_id|year|month` (BR23, BR24). */
    issuanceMap: Map<string, number>;
    stockMap: Map<string, number>;
    leadTimeMap: Map<string, number>;
    /** The z value of the item parameter row; an item without a row takes the default (BR25). */
    zValueMap: Map<string, number>;
};

export const prepareRmRunCandidates = ({
    items,
    isTargetedRun,
    anchor,
    histPeriods,
    monthsRange,
    horizon,
    modelUsed,
    mapeThreshold,
    switchMargin,
    previousModels,
    issuanceMap,
    stockMap,
    leadTimeMap,
    zValueMap,
}: PrepareRmRunCandidatesArgs): PreparedRmRun => {
    const batch: BatchRmRow[] = [];
    const ssSeed = new Map<string, SafetyStockRmSeed>();
    const skippedSkus: string[] = [];
    const skippedReasons = new Map<string, ForecastRmSkipReason>();
    const decisions = new Map<string, RmModelDecision>();

    for (const item of items) {
        const rawHistory = histPeriods.map(
            (p) => issuanceMap.get(`${item.id}|${p.year}|${p.month}`) ?? 0,
        );
        const anchorUsage = issuanceMap.get(`${item.id}|${anchor.year}|${anchor.month}`) ?? 0;
        if (anchorUsage <= 0) {
            skippedSkus.push(item.sku);
            skippedReasons.set(item.sku, "NO_ANCHOR_ISSUANCE");
            continue;
        }

        // An item without a preferred supplier lead time still runs; it stores no lead time.
        const leadTimeDays = leadTimeMap.get(item.id);

        const firstNonZero = rawHistory.findIndex((v) => v > 0);
        const engineHistory = firstNonZero >= 0 ? rawHistory.slice(firstNonZero) : [];
        const lastActual = rawHistory[rawHistory.length - 1] ?? 0;

        const previousModel = previousModels.get(item.id) ?? null;
        const engineOptions: ForecastEngineOptions = {
            selectionMetric: "MAPE",
            mapeThreshold,
            metricMode: "ROLLING",
            scoringWindow: RM_MODE_SCORING_WINDOW,
            ...(modelUsed === "AUTO"
                ? { incumbent: { previousModel, margin: switchMargin, threshold: mapeThreshold } }
                : {}),
        };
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

        const zValue = zValueMap.get(item.id) ?? DEFAULT_RM_Z_VALUE;
        const totalFc = forecasted.reduce((a, b) => a + b, 0);
        const sysRatio = systemRatio(firstForecastVal, lastActual);
        const currentStockVal = stockMap.get(item.id) ?? 0;

        if (isSystemRatioOutOfRange(sysRatio)) {
            const message = `System ratio ${item.sku} di luar batas ${SYSTEM_RATIO_MIN} sampai ${SYSTEM_RATIO_MAX}`;
            if (isTargetedRun) throw new BadRequestError(message);
            skippedSkus.push(item.sku);
            skippedReasons.set(item.sku, "SYSTEM_RATIO_OUT_OF_RANGE");
            continue;
        }

        for (let i = 0; i < monthsRange.length; i++) {
            const m = monthsRange[i]!;
            const projected = Number.isFinite(forecasted[i]) ? forecasted[i]! : 0;
            batch.push({
                item_id: item.id,
                month: m.month,
                year: m.year,
                base_forecast: projected,
                trend: getTrend(projected, lastActual),
                model_used: modelActuallyUsed,
                system_ratio: sysRatio,
                is_actionable: i === 0,
                absolute_error: Number.isFinite(mae) ? mae : 0,
                mape,
                current_stock: currentStockVal,
            });
        }

        // The RM engine plans no safety stock quantity or ratio (BR9); the row keeps the z value and the lead time.
        ssSeed.set(item.id, {
            item_id: item.id,
            mae: Number.isFinite(mae) ? mae : 0,
            ss_qty: 0,
            ss_ratio: 0,
            z_value: zValue,
            lead_time_used: leadTimeDays ?? null,
            total_forecast: totalFc,
            avg_forecast: firstForecastVal,
        });

        // The engine returns a decision only for Auto with an incumbent. A chosen model gets
        // MANUAL: the frozen previous model without its MAPE, and no best model (BR9, AC29).
        decisions.set(item.id, autoDecision ?? {
            previousModel,
            previousMape: null,
            bestModel: null,
            bestMape: null,
            chosenModel: modelActuallyUsed,
            chosenMape: mape,
            reason: "MANUAL",
        });
    }

    return { batch, ssSeed, skippedSkus, skippedReasons, decisions };
};

type PreviousModelDb = Pick<Prisma.TransactionClient, "$queryRaw">;

const isConcreteModel = (value: string | null): value is ConcreteForecastModel =>
    value !== null && (CONCRETE_MODELS as readonly string[]).includes(value);

/**
 * The previous model of each item for run period M, in one query (BR3, D09). Order of
 * `flow.md` → Previous model: the frozen `previous_model` of the item's decision of M; else the
 * `chosen_model` of its latest decision before M; else `rm_forecasts.model_used` of M−1 when
 * that row holds a concrete model and was last written before `model_decisions_since` (D-2).
 */
export const readRmPreviousModels = async (
    db: PreviousModelDb,
    itemIds: string[],
    period: ForecastRmPeriod,
): Promise<Map<string, ConcreteForecastModel | null>> => {
    if (itemIds.length === 0) return new Map();
    const previousPeriod = shiftMonth(period.year, period.month, -1);
    const rows = await db.$queryRaw<Array<{ item_id: string; previous_model: string | null }>>`
        SELECT "input"."item_id",
               CASE
                   WHEN "own"."item_id" IS NOT NULL THEN "own"."previous_model"::text
                   ELSE COALESCE("earlier"."chosen_model", "legacy"."model_used")::text
               END AS "previous_model"
        FROM unnest(${itemIds}::text[]) AS "input"("item_id")
        LEFT JOIN "rm_forecast_model_decisions" AS "own"
               ON "own"."item_id" = "input"."item_id"
              AND "own"."year" = ${period.year}::smallint
              AND "own"."month" = ${period.month}::smallint
        LEFT JOIN LATERAL (
            SELECT "decision"."chosen_model"
            FROM "rm_forecast_model_decisions" AS "decision"
            WHERE "decision"."item_id" = "input"."item_id"
              AND ("decision"."year", "decision"."month") < (${period.year}::smallint, ${period.month}::smallint)
            ORDER BY "decision"."year" DESC, "decision"."month" DESC
            LIMIT 1
        ) AS "earlier" ON TRUE
        LEFT JOIN "rm_forecasts" AS "legacy"
               ON "legacy"."item_id" = "input"."item_id"
              AND "legacy"."year" = ${previousPeriod.year}::smallint
              AND "legacy"."month" = ${previousPeriod.month}::smallint
              AND "legacy"."model_used" NOT IN ('AUTO', 'PERCENTAGE')
              AND "legacy"."updated_at" < (
                  SELECT "setting"."model_decisions_since" FROM "forecast_settings" AS "setting" WHERE "setting"."id" = 1
              )
    `;
    return new Map(rows.map((row) => [row.item_id, isConcreteModel(row.previous_model) ? row.previous_model : null]));
};

export type ResolveEmptyBatchOutcomeArgs = {
    isTargetedRun: boolean;
    skippedSkus: string[];
    skippedReasons: Map<string, ForecastRmSkipReason>;
    anchor: ForecastRmPeriod;
    // Skipped items whose SKU cannot be read: counted, never listed.
    unreadableSkippedCount?: number;
};

type ItemFindManyArgs = {
    where: Prisma.ItemWhereInput;
    select: typeof PLANNED_ITEM_SELECT;
};

export type RmRunLookupDb = {
    item: {
        findMany: (args: ItemFindManyArgs) => Promise<PlannedItem[]>;
    };
    $queryRaw: PrismaClient["$queryRaw"];
};

const isInvalidByteSequenceError = (err: unknown): boolean =>
    err instanceof Error && /invalid byte sequence/i.test(err.message);

export type EligibleItemsForRun = {
    items: PlannedItem[];
    skippedItemIds: string[];
    // The response lists the SKU of a skipped item (T9), never its id. A SKU that cannot be read is only counted.
    skippedSkus: string[];
    unreadableSkippedCount: number;
};

/**
 * Items the RM engine plans (BR22): the planned-item scope without Others RM items (BR26); an Others FG item with the flag stays. A targeted run reads one item.
 * A corrupt text value fails the global read; then the ids are read in halving batches and the corrupt item is skipped.
 */
export const findEligibleItemsForRun = async (
    db: RmRunLookupDb,
    itemId: string | undefined,
): Promise<EligibleItemsForRun> => {
    // BR26 (S12c-1 T8c): an Others RM item is forecast by hand and skipped; an Others FG item with the flag is planned.
    const activeWhere = {
        ...PLANNED_ITEM_WHERE,
        OR: [{ type: "RM", is_others: false }, { type: "FG", plan_purchase: true }],
    } satisfies Prisma.ItemWhereInput;
    if (itemId) {
        return {
            items: await db.item.findMany({ where: { ...activeWhere, id: itemId }, select: PLANNED_ITEM_SELECT }),
            skippedItemIds: [],
            skippedSkus: [],
            unreadableSkippedCount: 0,
        };
    }

    try {
        return {
            items: await db.item.findMany({ where: activeWhere, select: PLANNED_ITEM_SELECT }),
            skippedItemIds: [],
            skippedSkus: [],
            unreadableSkippedCount: 0,
        };
    } catch (err) {
        if (!isInvalidByteSequenceError(err)) throw err;
    }

    const ids = await db.$queryRaw<Array<{ id: string }>>`
        SELECT id
        FROM "items"
        WHERE deleted_at IS NULL
          AND sku NOT IN (${Prisma.join([...EXCLUDED_FORECAST_SKUS])})
          AND ((type = 'RM' AND is_others = false) OR (type = 'FG' AND plan_purchase = true))
        ORDER BY id ASC
    `;
    // D09: the ids are read in one batch. A batch that fails on a corrupt value is halved until the corrupt item stands
    // alone, so a clean run costs one read, not one read per item. The corrupt item is skipped.
    const items: PlannedItem[] = [];
    const skippedItemIds: string[] = [];
    const readBatch = async (batch: string[]): Promise<void> => {
        try {
            items.push(...await db.item.findMany({ where: { ...activeWhere, id: { in: batch } }, select: PLANNED_ITEM_SELECT }));
        } catch (err) {
            if (!isInvalidByteSequenceError(err)) throw err;
            const [only] = batch;
            if (batch.length === 1 && only !== undefined) {
                skippedItemIds.push(only);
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
    items.sort((left, right) => (position.get(left.id) ?? 0) - (position.get(right.id) ?? 0));

    // One read for the SKU of every skipped item (D09). A SKU that fails to read stays out of the list and is counted.
    const skippedSkus: string[] = [];
    if (skippedItemIds.length > 0) {
        let rows: Array<{ id: string; sku?: string }> = [];
        try {
            rows = await db.$queryRaw<Array<{ id: string; sku?: string }>>`
                SELECT id, sku FROM "items" WHERE id IN (${Prisma.join(skippedItemIds)})
            `;
        } catch (err) {
            if (!isInvalidByteSequenceError(err)) throw err;
        }
        const skuById = new Map(rows.map((row) => [row.id, row.sku]));
        for (const skippedId of skippedItemIds) {
            const sku = skuById.get(skippedId);
            if (sku) skippedSkus.push(sku);
        }
    }
    return { items, skippedItemIds, skippedSkus, unreadableSkippedCount: skippedItemIds.length - skippedSkus.length };
};

/** BR22: the skipped count includes items whose SKU is unreadable; the message names them so the count matches the list. */
export const buildRmRunSuccessMessage = (processedRecordCount: number, unreadableSkippedCount: number): string => {
    const base = `Forecast RM berhasil disimpan: ${processedRecordCount} record.`;
    return unreadableSkippedCount > 0 ? `${base} ${unreadableSkippedCount} item dilewati karena SKU tidak terbaca.` : base;
};

// When every candidate got skipped, a targeted run (single item_id) has nowhere else to report the failure but an
// error — the user asked for one specific item and it can't be forecasted. A bulk run has no single target to
// blame: skipping everyone is a valid outcome (e.g. a fresh anchor month with no issuance yet), not a system
// failure, so it must complete successfully with a full skip report instead of failing the whole background job.
export const resolveEmptyBatchOutcome = ({
    isTargetedRun,
    skippedSkus,
    skippedReasons,
    anchor,
    unreadableSkippedCount = 0,
}: ResolveEmptyBatchOutcomeArgs): ResponseForecastRmRunDTO => {
    const ratioOverflowCount = skippedSkus.filter(
        (sku) => skippedReasons.get(sku) === "SYSTEM_RATIO_OUT_OF_RANGE",
    ).length;
    const noUsageCount = skippedSkus.filter(
        (sku) => skippedReasons.get(sku) === "NO_ANCHOR_ISSUANCE",
    ).length;
    // A readable SKU with no reason in the map is a corrupt item: it has no usage or ratio cause.
    const unreadableDataCount = skippedSkus.length - ratioOverflowCount - noUsageCount;
    const skippedTotal = skippedSkus.length + unreadableSkippedCount;
    // E01 / Q3: claim one cause for all only when every skipped item has it; otherwise list each real cause.
    const message = skippedTotal > 0 && ratioOverflowCount === skippedTotal
        ? `Semua RM dilewati karena system ratio di luar batas ${SYSTEM_RATIO_MIN} sampai ${SYSTEM_RATIO_MAX} (${skippedTotal} RM)`
        : skippedTotal > 0 && noUsageCount === skippedTotal
          ? `Tidak ada pemakaian RM dari BOM atau RM issuance (anchor ${anchor.month}/${anchor.year})`
          : `Tidak ada RM yang bisa di-run: ${[
              noUsageCount > 0 ? `${noUsageCount} RM tanpa pemakaian di anchor ${anchor.month}/${anchor.year}` : null,
              ratioOverflowCount > 0 ? `${ratioOverflowCount} RM dengan system ratio di luar batas` : null,
              unreadableDataCount > 0 ? `${unreadableDataCount} RM dilewati karena data item tidak terbaca` : null,
              unreadableSkippedCount > 0 ? `${unreadableSkippedCount} item dilewati karena SKU tidak terbaca` : null,
          ].filter((part): part is string => part !== null).join(", ")}`;

    if (isTargetedRun) throw new BadRequestError(message);

    // No candidate and nothing skipped: there is no cause to name and no skip count to report.
    if (skippedTotal === 0) {
        return {
            message: "Tidak ada RM yang direncanakan untuk di-run.",
            processed_rm_count: 0,
            processed_record_count: 0,
            skipped_rm_count: 0,
            skipped_items: [],
        };
    }

    return {
        message: `${message} — ${skippedTotal} RM dilewati, tidak ada yang diproses.`,
        processed_rm_count: 0,
        processed_record_count: 0,
        skipped_rm_count: skippedSkus.length + unreadableSkippedCount,
        skipped_items: skippedSkus,
    };
};

export const groupRmRowsByItem = (batch: BatchRmRow[]): Map<string, BatchRmRow[]> => {
    const rowsByItem = new Map<string, BatchRmRow[]>();
    for (const row of batch) {
        const rows = rowsByItem.get(row.item_id) ?? [];
        rows.push(row);
        rowsByItem.set(row.item_id, rows);
    }
    return rowsByItem;
};

export type ProcessRmRunChunkArgs = {
    tx: Prisma.TransactionClient;
    chunkItemIds: string[];
    isTargetedRun: boolean;
    rowsByItem: Map<string, BatchRmRow[]>;
    safetyStockSeeds: Map<string, SafetyStockRmSeed>;
    existingAdditionalRatios: Map<string, number>;
    monthsRange: ForecastRmPeriod[];
    startMonth: number;
    startYear: number;
    generatedIn: string;
    actorEmail: string;
    /** The previous models and decisions of the run (BR1, BR9). Absent: no decision is written. */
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
    itemCount: number;
    skippedItemIds: string[];
};

const findChangedPreviousModels = async (
    tx: Prisma.TransactionClient,
    itemIds: string[],
    preparedPreviousModels: RmPreviousModels,
    period: ForecastRmPeriod,
): Promise<Set<string>> => {
    const current = await readRmPreviousModels(tx, itemIds, period);
    return new Set(
        itemIds.filter((id) => (current.get(id) ?? null) !== (preparedPreviousModels.get(id) ?? null)),
    );
};

type RmModelDecisionWrite = {
    decisions: Array<{ itemId: string; itemType: ItemType; decision: RmModelDecision }>;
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
            "item_id", "item_type", "year", "month",
            "previous_model", "previous_mape", "best_model", "best_mape",
            "chosen_model", "chosen_mape", "reason",
            "margin_used", "threshold_used", "updated_by", "created_at", "updated_at"
        )
        SELECT "input"."item_id", "input"."item_type"::"ItemType", ${period.year}::smallint, ${period.month}::smallint,
               "input"."previous_model"::"ForecastModel", "input"."previous_mape",
               "input"."best_model"::"ForecastModel", "input"."best_mape",
               "input"."chosen_model"::"ForecastModel", "input"."chosen_mape",
               "input"."reason"::"ForecastModelDecisionReason",
               ${margin}::numeric, ${threshold}::numeric, ${actorEmail}::text,
               NOW() AT TIME ZONE 'UTC', NOW() AT TIME ZONE 'UTC'
        FROM unnest(
            ${decisions.map((row) => row.itemId)}::text[],
            ${decisions.map((row) => row.itemType)}::text[],
            ${decisions.map((row) => row.decision.previousModel)}::text[],
            ${decisions.map((row) => row.decision.previousMape)}::numeric[],
            ${decisions.map((row) => row.decision.bestModel)}::text[],
            ${decisions.map((row) => row.decision.bestMape)}::numeric[],
            ${decisions.map((row) => row.decision.chosenModel)}::text[],
            ${decisions.map((row) => row.decision.chosenMape)}::numeric[],
            ${decisions.map((row) => row.decision.reason)}::text[]
        ) AS "input"(
            "item_id", "item_type", "previous_model", "previous_mape", "best_model", "best_mape",
            "chosen_model", "chosen_mape", "reason"
        )
        ON CONFLICT ("item_id", "year", "month") DO UPDATE SET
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
    modelDecisions,
}: ProcessRmRunChunkArgs): Promise<ProcessRmRunChunkResult> => {
    // S22, D14: one `FOR SHARE` read per chunk. A mode save waits for this chunk, and a later chunk refuses (BR22).
    await assertRmRunModeInactive(tx);
    const lockedItems = await tx.$queryRaw<
        Array<{ id: string; type: ItemType; deleted_at: Date | null; is_others: boolean; plan_purchase: boolean }>
    >`
        SELECT id, type, deleted_at, is_others, plan_purchase
        FROM "items"
        WHERE id IN (${Prisma.join(chunkItemIds)})
        ORDER BY id ASC
        FOR UPDATE
    `;
    // Recheck deletion, Others status, and the plan scope under the row lock before reading model history.
    const activeItems = lockedItems.filter(
        (item) => item.deleted_at === null && (item.type === "RM" ? !item.is_others : item.plan_purchase),
    );
    const typeByItem = new Map(activeItems.map((item) => [item.id, item.type]));
    // D14, AB5: read the previous models again under the item lock. A run of M−1 or of M that
    // committed after the first read changed the previous model of an item: skip that item.
    const changedItemIds = modelDecisions
        ? await findChangedPreviousModels(tx, [...typeByItem.keys()], modelDecisions.previousModels, {
              year: startYear,
              month: startMonth,
          })
        : new Set<string>();
    const eligibleItemIds = new Set([...typeByItem.keys()].filter((id) => !changedItemIds.has(id)));
    const concurrentlySkippedItemIds = chunkItemIds.filter((id) => !eligibleItemIds.has(id));
    if (isTargetedRun && concurrentlySkippedItemIds.length > 0) {
        throw new NotFoundError(ITEM_NOT_ELIGIBLE);
    }

    const eligibleChunkItemIds = chunkItemIds.filter((id) => eligibleItemIds.has(id));
    const chunkRows = eligibleChunkItemIds.flatMap((id) => rowsByItem.get(id) ?? []);
    if (chunkRows.length === 0) {
        return { recordCount: 0, itemCount: 0, skippedItemIds: concurrentlySkippedItemIds };
    }

    const locked = await tx.$queryRaw<
        Array<{ item_id: string; month: number; year: number; additional_ratio: Prisma.Decimal | null }>
    >`
        SELECT item_id, month, year, additional_ratio
        FROM "rm_forecasts"
        WHERE item_id IN (${Prisma.join(eligibleChunkItemIds)})
          AND (${Prisma.join(
              monthsRange.map(
                  (period) => Prisma.sql`(month = ${period.month} AND year = ${period.year})`,
              ),
              " OR ",
          )})
        ORDER BY item_id ASC, year ASC, month ASC
        FOR UPDATE
    `;
    const lockedByPeriod = new Map<string, number>();
    for (const l of locked) {
        lockedByPeriod.set(`${l.item_id}|${l.year}|${l.month}`, Number(l.additional_ratio ?? 0));
    }

    const needProduceByPeriod = new Map<string, number>();
    const forecastValues = chunkRows.map((r) => {
        const lockedRatio = lockedByPeriod.get(`${r.item_id}|${r.year}|${r.month}`);
        const base = r.base_forecast;
        const addRatio =
            lockedRatio !== undefined
                ? lockedRatio
                : (existingAdditionalRatios.get(`${r.item_id}|${r.month}|${r.year}`) ?? 0);
        const seed = safetyStockSeeds.get(r.item_id)!;
        const baseSsRatio = Math.round(seed.ss_ratio * 100) / 100;
        const finalForecast = roundForecastQuantity(resolveFinalForecast(r.is_actionable, base, baseSsRatio, 0, addRatio));
        const needProduce = roundForecastQuantity(calculateNeedProduce(r.is_actionable, finalForecast, r.current_stock));
        needProduceByPeriod.set(`${r.item_id}|${r.year}|${r.month}`, needProduce);
        return {
            item_id: r.item_id,
            item_type: typeByItem.get(r.item_id)!,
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
        Array<{ item_id: string; month: number; year: number }>
    >`
        WITH input AS (
            SELECT * FROM jsonb_to_recordset(${JSON.stringify(forecastValues)}::jsonb) AS x(
                item_id text, item_type "ItemType", month integer, year integer, trend "ForecastTrend",
                base_forecast numeric, final_forecast numeric,
                model_used "ForecastModel", system_ratio numeric, additional_ratio numeric,
                forecast_for date, generated_in date, is_actionable boolean,
                absolute_error numeric, mape numeric, need_produce numeric
            )
        )
        INSERT INTO "rm_forecasts" (
            item_id, item_type, month, year, trend, status,
            base_forecast, final_forecast,
            model_used, system_ratio, additional_ratio,
            forecast_for, generated_in,
            is_actionable, absolute_error, mape, need_produce, updated_by, created_at, updated_at
        )
        SELECT item_id, item_type, month, year, trend, 'DRAFT'::"ForecastStatus",
               base_forecast, final_forecast, model_used, system_ratio, additional_ratio,
               forecast_for, generated_in, is_actionable, absolute_error, mape, need_produce,
               ${actorEmail}, NOW() AT TIME ZONE 'UTC', NOW() AT TIME ZONE 'UTC'
        FROM input
        ON CONFLICT (item_id, month, year) DO UPDATE SET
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
        RETURNING item_id, month, year
    `;

    const affected = new Set(result.map((r) => `${r.item_id}|${r.month}|${r.year}`));
    const ssValues = chunkRows
        .filter((r) => affected.has(`${r.item_id}|${r.month}|${r.year}`))
        .map((r) => {
            const seed = safetyStockSeeds.get(r.item_id)!;
            return {
                item_id: r.item_id,
                item_type: typeByItem.get(r.item_id)!,
                month: r.month,
                year: r.year,
                mean_absolute_error: seed.mae,
                safety_stock_quantity: seed.ss_qty,
                safety_stock_ratio: seed.ss_ratio,
                z_value_used: seed.z_value,
                lead_time_used: seed.lead_time_used,
                avg_forecast: seed.avg_forecast,
                total_forecast: seed.total_forecast,
                need_produce: needProduceByPeriod.get(`${r.item_id}|${r.year}|${r.month}`) ?? 0,
            };
        });
    if (ssValues.length > 0) {
        await tx.$executeRaw`
            WITH input AS (
                SELECT * FROM jsonb_to_recordset(${JSON.stringify(ssValues)}::jsonb) AS x(
                    item_id text, item_type "ItemType", month integer, year integer,
                    mean_absolute_error numeric, safety_stock_quantity numeric,
                    safety_stock_ratio numeric, z_value_used numeric, lead_time_used integer,
                    avg_forecast numeric, total_forecast numeric, need_produce numeric
                )
            )
            INSERT INTO "rm_safety_stocks" (
                item_id, item_type, month, year, mean_absolute_error, safety_stock_quantity,
                safety_stock_ratio, z_value_used, lead_time_used, avg_forecast,
                total_forecast, need_produce, created_at, updated_at
            )
            SELECT item_id, item_type, month, year, mean_absolute_error, safety_stock_quantity,
                   safety_stock_ratio, z_value_used, lead_time_used, avg_forecast,
                   total_forecast, need_produce, NOW() AT TIME ZONE 'UTC', NOW() AT TIME ZONE 'UTC'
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
                updated_at            = NOW() AT TIME ZONE 'UTC'
        `;
    }

    if (modelDecisions) {
        // D-4: a decision only for an item whose month-M row the upsert returned; a FINALIZED
        // month M keeps its forecast and its decision (BR9, AC22, BR27).
        const writtenStartItemIds = new Set(
            result.filter((row) => row.month === startMonth && row.year === startYear).map((row) => row.item_id),
        );
        await upsertRmModelDecisions(tx, {
            decisions: [...writtenStartItemIds].flatMap((itemId) => {
                const decision = modelDecisions.decisions.get(itemId);
                const itemType = typeByItem.get(itemId);
                return decision && itemType ? [{ itemId, itemType, decision }] : [];
            }),
            period: { year: startYear, month: startMonth },
            margin: modelDecisions.margin,
            threshold: modelDecisions.threshold,
            actorEmail,
        });
    }

    return {
        recordCount: result.length,
        itemCount: new Set(result.map((row) => row.item_id)).size,
        skippedItemIds: concurrentlySkippedItemIds,
    };
};

const getRunSetting = async (
    db: ForecastRmRunDb,
): Promise<{
    fg_forecast_active: boolean;
    auto_mape_threshold: number | null;
    auto_switch_margin: number;
}> => {
    const setting = await db.forecastSetting.findUnique({ where: { id: 1 } });
    return setting
        ? {
              fg_forecast_active: setting.fg_forecast_active,
              auto_mape_threshold: setting.auto_mape_threshold === null
                  ? null
                  : Number(setting.auto_mape_threshold),
              auto_switch_margin: Number(setting.auto_switch_margin),
          }
        : {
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
    const itemId = body.item_id;
    const start_year = Number(body.start_year);
    const start_month = Number(body.start_month);
    const horizon = Number(body.horizon ?? DEFAULT_FORECAST_HORIZON);
    assertForecastPeriodRange(start_year, start_month, horizon);
    const model_used = body.model_used ?? "AUTO";

    const anchor = shiftMonth(start_year, start_month, -1);
    const monthsRange = Array.from({ length: horizon }, (_, i: number) =>
        shiftMonth(start_year, start_month, i),
    );

    // BR22: the item engine runs with FG Forecast inactive only. The route and the worker answer first (T10, AC33);
    // this guard keeps a direct caller from writing item rows in FG mode.
    const setting = await getRunSetting(db);
    if (setting.fg_forecast_active) {
        throw new ConflictError(RM_RUN_FG_FORECAST_ACTIVE_MESSAGE, RM_RUN_FG_FORECAST_ACTIVE_CODE);
    }
    const { items, skippedItemIds: invalidItemIds, skippedSkus: invalidItemSkus, unreadableSkippedCount } =
        await findEligibleItemsForRun(db, itemId);

    if (items.length === 0) {
        if (itemId || invalidItemIds.length === 0) {
            throw new NotFoundError(ITEM_NOT_ACTIVE);
        }
        return resolveEmptyBatchOutcome({
            isTargetedRun: false,
            skippedSkus: invalidItemSkus,
            skippedReasons: new Map(),
            anchor,
            unreadableSkippedCount,
        });
    }
    const itemIds = items.map((item) => item.id);

    const histPeriods = Array.from({ length: FORECAST_HISTORY_MONTHS }, (_, i) =>
        shiftMonth(anchor.year, anchor.month, -(FORECAST_HISTORY_MONTHS - 1) + i),
    );

    const [usageParts, stockMap, existingForecasts, preferredSuppliers, forecastParams, previousModels] =
        await Promise.all([
            loadItemUsageMap(db, itemIds, histPeriods),
            loadLiveStockOfItems(db, itemIds),
            db.rMForecast.findMany({
                where: {
                    item_id: { in: itemIds },
                    OR: monthsRange.map((m) => ({ year: m.year, month: m.month })),
                },
                select: { item_id: true, month: true, year: true, additional_ratio: true },
            }),
            db.itemSupplier.findMany({
                where: { item_id: { in: itemIds }, is_preferred: true, supplier: { deleted_at: null } },
                select: { item_id: true, lead_time: true },
                orderBy: { id: "asc" },
            }),
            db.rawMaterialForecastParam.findMany({
                where: { item_id: { in: itemIds } },
                select: { item_id: true, z_value: true },
            }),
            // BR3: one query before scoring (D09).
            readRmPreviousModels(db, itemIds, { year: start_year, month: start_month }),
        ]);

    const issuanceMap = new Map([...usageParts].map(([key, parts]) => [key, itemUsageTotal(parts)]));
    const addRatioMap = new Map<string, number>();
    for (const f of existingForecasts) {
        if (f.item_id !== null) addRatioMap.set(`${f.item_id}|${f.month}|${f.year}`, Number(f.additional_ratio ?? 0));
    }
    const leadTimeMap = new Map<string, number>();
    for (const supplier of preferredSuppliers) {
        if (supplier.lead_time !== null && !leadTimeMap.has(supplier.item_id)) {
            leadTimeMap.set(supplier.item_id, supplier.lead_time);
        }
    }
    const zValueMap = new Map<string, number>();
    for (const param of forecastParams) {
        if (param.item_id !== null && param.z_value !== null) zValueMap.set(param.item_id, Number(param.z_value));
    }

    const { batch, ssSeed, skippedSkus, skippedReasons, decisions } = prepareRmRunCandidates({
        items,
        isTargetedRun: Boolean(itemId),
        anchor,
        histPeriods,
        monthsRange,
        horizon,
        modelUsed: model_used,
        mapeThreshold: setting.auto_mape_threshold,
        switchMargin: setting.auto_switch_margin,
        previousModels,
        issuanceMap,
        stockMap,
        leadTimeMap,
        zValueMap,
    });
    skippedSkus.push(...invalidItemSkus);

    if (batch.length === 0) {
        return resolveEmptyBatchOutcome({
            isTargetedRun: Boolean(itemId),
            skippedSkus,
            skippedReasons,
            anchor,
            unreadableSkippedCount,
        });
    }

    const generatedIn = new Date();
    generatedIn.setUTCHours(0, 0, 0, 0);
    const generatedInStr = generatedIn.toISOString().slice(0, 10);

    const itemIdsForRun = [...new Set(batch.map((r) => r.item_id))].sort();
    const rowsByItem = groupRmRowsByItem(batch);
    const modelDecisions: RmRunModelDecisions = {
        previousModels,
        decisions,
        margin: setting.auto_switch_margin,
        threshold: setting.auto_mape_threshold,
    };
    const skuById = new Map(items.map((item) => [item.id, item.sku]));

    let processedRecordCount = 0;
    let processedItemCount = 0;

    let firstChunkError: unknown = null;
    for (let i = 0; i < itemIdsForRun.length; i += FORECAST_RUN_CHUNK_SIZE) {
        const chunk = itemIdsForRun.slice(i, i + FORECAST_RUN_CHUNK_SIZE);
        try {
            const chunkResult = await db.$transaction(
                (tx) =>
                    processRmRunChunk({
                        tx,
                        chunkItemIds: chunk,
                        isTargetedRun: Boolean(itemId),
                        rowsByItem,
                        safetyStockSeeds: ssSeed,
                        existingAdditionalRatios: addRatioMap,
                        monthsRange,
                        startMonth: start_month,
                        startYear: start_year,
                        generatedIn: generatedInStr,
                        actorEmail,
                        modelDecisions,
                    }),
                { timeout: FORECAST_RUN_TRANSACTION_TIMEOUT_MS },
            );
            processedRecordCount += chunkResult.recordCount;
            processedItemCount += chunkResult.itemCount;
            for (const skippedId of chunkResult.skippedItemIds) {
                skippedSkus.push(skuById.get(skippedId) ?? skippedId);
            }
        } catch (err) {
            if (itemId && err instanceof NotFoundError) throw err;
            firstChunkError = err;
            break;
        }
    }

    if (firstChunkError) {
        throw new Error(
            `Forecast global run RM gagal pada sebagian item (sudah tersimpan ${processedRecordCount} record / ${processedItemCount} item): ${
                firstChunkError instanceof Error ? firstChunkError.message : String(firstChunkError)
            }`,
        );
    }

    return {
        message: buildRmRunSuccessMessage(processedRecordCount, unreadableSkippedCount),
        processed_rm_count: processedItemCount,
        processed_record_count: processedRecordCount,
        skipped_rm_count: skippedSkus.length + unreadableSkippedCount,
        skipped_items: skippedSkus,
    };
};
