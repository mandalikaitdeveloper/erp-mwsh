import { ForecastDisplayModelSchema, type ForecastDisplayModelDTO } from "@erp/shared/forecast/model-label";

// Use the compact report names. Settings include expanded aliases with their descriptions.
const modelNames: Record<ForecastDisplayModelDTO, string> = {
    SIMPLE_MOVING_AVERAGE: "Simple Moving Average",
    MA3: "Moving Average 3 Bulan",
    WEIGHTED_MOVING_AVERAGE: "Weighted Moving Average",
    EXPONENTIAL_SMOOTHING: "Exponential Smoothing",
    HOLT_WINTERS: "Holt-Winters",
    LINEAR_REGRESSION: "Regresi linear",
    ETS: "ETS (Error-Trend-Seasonality)",
    THETA: "Theta",
};

export function formatForecastModelName(value: unknown): string | null {
    const model = ForecastDisplayModelSchema.safeParse(value);
    return model.success ? modelNames[model.data] : null;
}

export function formatForecastModelLabel(value: unknown): string | null {
    const name = formatForecastModelName(value);
    return name === null ? null : `Model · ${name}`;
}
