export const FORECAST_MONTH_NAMES = [
    "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
    "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
] as const;

export function formatForecastPeriod(month: number, year: number): string {
    return `${FORECAST_MONTH_NAMES[month - 1]} ${year}`;
}
