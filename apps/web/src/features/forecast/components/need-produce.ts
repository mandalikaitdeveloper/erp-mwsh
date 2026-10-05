import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";

// Percentage final_forecast already contains the net need after stock.
export function forecastNeedProduce(
    anchor: ResponseForecastDTO["monthly_data"][number] | undefined,
    currentStock: number,
    fallback: number,
): number {
    if (!anchor) return fallback;
    const finalForecast = anchor.final_forecast ?? anchor.base_forecast;
    return anchor.model_used === "PERCENTAGE" ? finalForecast : finalForecast - currentStock;
}
