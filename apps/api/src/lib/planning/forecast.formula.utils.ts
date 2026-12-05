export type ForecastTrend = "UP" | "DOWN" | "STABLE";

export const SYSTEM_RATIO_MIN = -99_999.99;
export const SYSTEM_RATIO_MAX = 99_999.99;

export const getTrend = (forecast: number, input: number): ForecastTrend => {
    if (forecast > input) return "UP";
    if (forecast < input) return "DOWN";
    return "STABLE";
};

/** Engine outputs below half a cent are floating-point leftovers (for example 1.8e-15): store them as 0. */
const ENGINE_FORECAST_EPSILON = 0.005;

export const normalizeEngineForecast = (value: number): number =>
    Number.isFinite(value) && value >= ENGINE_FORECAST_EPSILON ? value : 0;

export const resolveMae = (
    engineMae: number,
    firstForecast: number,
    lastActual: number,
): number => {
    const deviation = Math.abs(firstForecast - lastActual);
    return engineMae > 0 ? engineMae : deviation;
};

export const leadTimeFactor = (
    useLeadTime: boolean,
    leadTimeDays: number,
): number => (useLeadTime ? Math.sqrt(leadTimeDays / 30) : 1);

export const safetyStockQty = (
    zValue: number,
    mae: number,
    factor: number,
): number => zValue * mae * factor;

/**
 * Safety Stock Gudang: sum × percentage ÷ (count × 100), rounded half up to whole FG units (BR4).
 * `sum` is the issuance of the sales window; `count` is the number of window months above 0.
 * 0% or no month above 0 gives 0. The math stays in integers until the one rounding.
 */
export const warehouseSafetyStock = (
    sum: number,
    count: number,
    percentage: number,
): number => {
    if (percentage <= 0 || count <= 0 || sum <= 0) return 0;
    const numerator = 2 * sum * percentage + count * 100;
    const denominator = 2 * count * 100;
    return (numerator - (numerator % denominator)) / denominator;
};

/** Sum and count of the months above 0 in the last `n` entries of `sales` (oldest first, last = M−1). */
export const positiveSalesWindow = (
    sales: readonly number[],
    n: number,
): { sum: number; count: number } => {
    let sum = 0;
    let count = 0;
    for (const quantity of sales.slice(Math.max(0, sales.length - n))) {
        if (quantity > 0) {
            sum += quantity;
            count += 1;
        }
    }
    return { sum, count };
};

export const safetyStockRatio = (
    ssQty: number,
    firstForecast: number,
): number => {
    const forecast = normalizeEngineForecast(firstForecast);
    return forecast > 0 ? (ssQty / forecast) * 100 : 0;
};

export const systemRatio = (
    firstForecast: number,
    lastActual: number,
): number =>
    lastActual > 0 ? ((firstForecast - lastActual) / lastActual) * 100 : 0;

export const isSystemRatioOutOfRange = (ratio: number): boolean =>
    !Number.isFinite(ratio) ||
    ratio < SYSTEM_RATIO_MIN ||
    ratio > SYSTEM_RATIO_MAX;

export const effectiveRatio = (
    isActionable: boolean,
    safetyRatio: number,
    addSafetyRatio: number,
    manualRatio: number,
): number =>
    isActionable ? safetyRatio + addSafetyRatio + manualRatio : manualRatio;

export const resolveFinalForecast = (
    isActionable: boolean,
    baseForecast: number,
    safetyRatio: number,
    addSafetyRatio: number,
    manualRatio: number,
): number =>
    // Each ratio is bounded at -100, but their sum is not: never store a negative forecast.
    Math.max(
        0,
        baseForecast *
            (1 +
                effectiveRatio(isActionable, safetyRatio, addSafetyRatio, manualRatio) /
                    100),
    );

/** The run stores the SS ratio with 2 decimals before it builds Final Forecast M1. */
export const roundSafetyStockRatio = (ratio: number): number =>
    Math.round(ratio * 100) / 100;

const DEFAULT_Z_VALUE = 1.65;
const DEFAULT_LEAD_TIME_DAYS = 30;

export type ModelSafetyStockInput = {
    engineMae: number;
    /** First engine forecast after `normalizeEngineForecast`. */
    firstForecast: number;
    lastActual: number;
    /** `null` when the FG has no forecast parameter. */
    zValue: number | null;
    /** `null` when the FG has no forecast parameter. A lead time of 0 stays 0. */
    leadTimeDays: number | null;
    useLeadTime: boolean;
};

export type ModelSafetyStock = {
    mae: number;
    zValue: number;
    leadTimeDays: number;
    leadTimeFactor: number;
    safetyStockQuantity: number;
    safetyStockRatio: number;
    roundedSafetyStockRatio: number;
    systemRatio: number;
    systemRatioOutOfRange: boolean;
};

/** MODEL safety stock of one FG run: SS = Z × MAE × √(lead time ÷ 30), its ratios, and the defaults. */
export const resolveModelSafetyStock = (input: ModelSafetyStockInput): ModelSafetyStock => {
    const mae = resolveMae(input.engineMae, input.firstForecast, input.lastActual);
    const zValue = input.zValue ?? DEFAULT_Z_VALUE;
    const leadTimeDays = input.leadTimeDays ?? DEFAULT_LEAD_TIME_DAYS;
    const factor = leadTimeFactor(input.useLeadTime, leadTimeDays);
    const quantity = safetyStockQty(zValue, mae, factor);
    const ratio = safetyStockRatio(quantity, input.firstForecast);
    const sysRatio = systemRatio(input.firstForecast, input.lastActual);
    return {
        mae,
        zValue,
        leadTimeDays,
        leadTimeFactor: factor,
        safetyStockQuantity: quantity,
        safetyStockRatio: ratio,
        roundedSafetyStockRatio: roundSafetyStockRatio(ratio),
        systemRatio: sysRatio,
        systemRatioOutOfRange: isSystemRatioOutOfRange(sysRatio),
    };
};

/** RM forecast quantities are whole units: half rounds up, below half rounds down. */
export const roundForecastQuantity = (value: number): number =>
    Number.isFinite(value) ? Math.round(value) : 0;

export const calculateNeedProduce = (
    isActionable: boolean,
    finalForecast: number,
    currentStock: number,
): number => (isActionable ? Math.max(0, finalForecast - currentStock) : 0);
