export type ForecastTrend = "UP" | "DOWN" | "STABLE";

export const SYSTEM_RATIO_MIN = -99_999.99;
export const SYSTEM_RATIO_MAX = 99_999.99;

export const getTrend = (forecast: number, input: number): ForecastTrend => {
    if (forecast > input) return "UP";
    if (forecast < input) return "DOWN";
    return "STABLE";
};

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

export const safetyStockRatio = (
    ssQty: number,
    firstForecast: number,
): number => (firstForecast > 0 ? (ssQty / firstForecast) * 100 : 0);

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
    baseForecast *
    (1 +
        effectiveRatio(isActionable, safetyRatio, addSafetyRatio, manualRatio) /
            100);

/** RM forecast quantities are whole units: half rounds up, below half rounds down. */
export const roundForecastQuantity = (value: number): number =>
    Number.isFinite(value) ? Math.round(value) : 0;

export const calculateNeedProduce = (
    isActionable: boolean,
    finalForecast: number,
    currentStock: number,
): number => (isActionable ? Math.max(0, finalForecast - currentStock) : 0);
