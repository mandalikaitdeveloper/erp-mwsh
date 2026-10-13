export const FORECAST_MONTH_NAMES = [
    "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
    "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
] as const;

export function formatForecastPeriod(month: number, year: number): string {
    return `${FORECAST_MONTH_NAMES[month - 1]} ${year}`;
}

export const MONTH_OPTIONS = FORECAST_MONTH_NAMES.map((label, index) => ({ label, value: index + 1 }));

export const YEAR_OPTIONS = Array.from({ length: 101 }, (_, index) => ({ label: String(2000 + index), value: 2000 + index }));

// One shared formatter: toLocaleString builds a new Intl.NumberFormat on every call.
const qtyFormatter = new Intl.NumberFormat("id-ID");

export function formatQty(n: number): string {
    return qtyFormatter.format(Math.round(n));
}

export function formatForecastQty(n: number): string {
    return qtyFormatter.format(Math.round(n));
}
