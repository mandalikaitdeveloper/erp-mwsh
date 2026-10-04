import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";

type MonthlyForecast = ResponseForecastDTO["monthly_data"][number];

export function getMutableSafetyAnchor(
    row: ResponseForecastDTO,
    month: number,
    year: number,
): MonthlyForecast | null {
    const anchor = row.monthly_data.find(
        (item) => item.month === month && item.year === year,
    );
    if (
        !anchor ||
        !anchor.is_actionable ||
        anchor.model_used === "PERCENTAGE" ||
        (anchor.status !== "DRAFT" && anchor.status !== "ADJUSTED")
    ) {
        return null;
    }
    return anchor;
}
