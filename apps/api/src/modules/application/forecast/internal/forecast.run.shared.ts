import { BadRequestError } from "../../../../lib/errors.js";
import {
    runForecastEngine,
    type ForecastModelKey,
} from "../forecast.engine.js";
import {
    SYSTEM_RATIO_MAX,
    SYSTEM_RATIO_MIN,
    getTrend,
    isSystemRatioOutOfRange,
    leadTimeFactor,
    resolveMae,
    safetyStockQty,
    safetyStockRatio,
    systemRatio,
    type ForecastTrend,
} from "./forecast.formula.utils.js";
import type {
    ForecastPeriod,
    SelectedFG,
} from "./forecast.types.shared.js";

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
        } = runForecastEngine(
            modelUsed,
            engineHistory.length >= 2 ? engineHistory : [0, 0],
            horizon,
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

export const groupRowsByFg = (batch: BatchRow[]): Map<string, BatchRow[]> => {
    const rowsByFg = new Map<string, BatchRow[]>();
    for (const row of batch) {
        const rows = rowsByFg.get(row.fg_id) ?? [];
        rows.push(row);
        rowsByFg.set(row.fg_id, rows);
    }
    return rowsByFg;
};
