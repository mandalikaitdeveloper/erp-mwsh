import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";

type MonthlyForecastRm = ResponseForecastRmDTO["monthly_data"][number];

export function getMutableSafetyAnchor(row: ResponseForecastRmDTO, month: number, year: number): MonthlyForecastRm | null {
    const anchor = row.monthly_data.find((item) => item.month === month && item.year === year);
    if (!anchor || !anchor.is_actionable || (anchor.status !== "DRAFT" && anchor.status !== "ADJUSTED")) return null;
    return anchor;
}