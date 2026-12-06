import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";

export function othersCellValues(month: ResponseForecastDTO["monthly_data"][number] | undefined): { input: number; allocated: number; net: number } {
    if (!month) return { input: 0, allocated: 0, net: 0 };
    const input = month.gross_forecast ?? month.base_forecast;
    const net = month.final_forecast ?? month.base_forecast;
    return { input, allocated: Math.max(0, Math.max(0, input) - net), net };
}
