import type { FORECAST_EXPORT_MODE } from "../enums.js";
import type { ResponseForecastDTO } from "./forecast.schema.js";

export const FORECAST_REPORT_COLUMN_IDS = [
    "fg_code", "fg_name", "fg_size", "fg_category", "distribution_percentage", "reference_distribution_percentage",
    "safety_percentage", "sales-history", "forecast-values", "add_ss_ratio",
    "total_forecast", "safety_stock", "safety_stock_outlet", "safety_stock_warehouse", "total_demand", "current_stock", "need_produce", "mape",
] as const;
export type ForecastReportColumnId = typeof FORECAST_REPORT_COLUMN_IDS[number];
export const isForecastReportColumnId = (id: string): id is ForecastReportColumnId =>
    FORECAST_REPORT_COLUMN_IDS.some((column) => column === id);

type Period = { month: number; year: number };
export type ForecastReportColumn = {
    label: string;
    tone: string;
    periodIndex?: number;
    value: (item: ResponseForecastDTO) => string | number | null;
};
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const periods = (values: Period[]): Period[] => [...new Map(values.map((p) => [`${p.year}-${p.month}`, p])).values()]
    .sort((a, b) => a.year - b.year || a.month - b.month);
const matches = (a: Period, b: Period): boolean => a.month === b.month && a.year === b.year;
const label = (p: Period): string => `${MONTHS[p.month - 1]} ${p.year}`;

/** Report column ids that follow `safety_stock`, so a report shows what Forecast M1 already holds. */
export const withSafetyAdditionColumns = (ids: readonly string[]): string[] =>
    ids.flatMap((id) => id === "safety_stock" ? [id, "safety_stock_outlet", "safety_stock_warehouse"] : id === "safety_stock_outlet" || id === "safety_stock_warehouse" ? [] : [id]);

/** Forecast report only; not an import template. Selection order is preserved. */
export function buildForecastReportColumns(items: ResponseForecastDTO[], ids: readonly ForecastReportColumnId[], forecastPeriods?: Period[], mode: typeof FORECAST_EXPORT_MODE[number] = "DISPLAY", _target: "PRINT" | "CSV" = "PRINT"): ForecastReportColumn[] {
    const pure = mode === "PURE";
    const grossTotal = (item: ResponseForecastDTO): number => item.monthly_data.reduce((sum, entry) => sum + (entry.gross_forecast ?? entry.base_forecast), 0);
    const history = periods(items.flatMap((item) => item.sales_history));
    const forecast = forecastPeriods ?? periods(items.flatMap((item) => item.monthly_data));
    const scalar: Partial<Record<ForecastReportColumnId, ForecastReportColumn[]>> = {
        // Column ids keep their names (wire of the export query). The values come from the item fields (BR18).
        fg_code: [{ label: "KODE", tone: "code", value: (item) => item.sku }],
        fg_name: [{ label: "NAMA FG", tone: "name", value: (item) => item.name }],
        fg_size: [{ label: "SIZE", tone: "name", value: (item) => item.size === null ? null : `${item.size} ml` }],
        fg_category: [{ label: "TYPE", tone: "name", value: (item) => item.category_name }],
        distribution_percentage: [{ label: "% EDAR", tone: "distribution", value: (item) => item.percentage_snapshot_available === false ? null : item.distribution_percentage }],
        reference_distribution_percentage: [{ label: "% ACUAN", tone: "reference", value: (item) => item.percentage_snapshot_available === false ? null : item.reference_distribution_percentage }],
        safety_percentage: [{ label: "% SAFETY", tone: "safety-percentage", value: (item) => item.percentage_snapshot_available === false ? null : item.safety_percentage }],
        add_ss_ratio: [
            { label: "% SAFETY SYSTEM", tone: "safety-percentage", value: (item) => item.safety_stock_summary?.safety_stock_ratio ?? null },
            { label: "% SAFETY MANUAL", tone: "safety-percentage", value: (item) => item.add_ss_ratio },
        ],
        total_forecast: [{ label: "TOTAL FORECAST", tone: "total-forecast", value: (item) => pure ? grossTotal(item) : item.total_forecast }],
        // FC Safety only. Safety Stock Toko and Gudang are inside Forecast M1 and Total Forecast, so they
        // get their own columns and never add to this one.
        safety_stock: [{ label: "SAFETY STOCK FC", tone: "safety", value: (item) => item.safety_stock }],
        safety_stock_outlet: [{ label: "SS TOKO (PER BULAN)", tone: "safety", value: (item) => item.safety_stock_outlet }],
        safety_stock_warehouse: [{ label: "SS GUDANG (PER BULAN)", tone: "safety", value: (item) => item.safety_stock_warehouse }],
        // PURE adds the FC Safety that the response counts outside Total Forecast: 0 for a MODEL row.
        total_demand: [{ label: "JML FC", tone: "demand", value: (item) => pure ? grossTotal(item) + (item.total_demand - item.total_forecast) : item.total_demand }],
        current_stock: [{ label: "STOK FISIK", tone: "stock", value: (item) => item.current_stock }],
        need_produce: [{ label: "NEED PRODUCE", tone: "need", value: (item) => item.need_produce }],
        mape: [{ label: "MAPE", tone: "percentage", value: (item) => item.mape }],
    };
    return [...new Set(ids)].flatMap((id) => {
        if (pure && id === "need_produce") return [];
        if (id === "sales-history") return history.map((p) => ({
            label: `ACT ${label(p)}`, tone: "sales",
            value: (item: ResponseForecastDTO) => item.sales_history.find((entry) => matches(entry, p))?.actual_sales ?? null,
        }));
        if (id === "forecast-values") return forecast.map((p, periodIndex) => ({
            label: `FC ${label(p)}`, tone: "forecast", periodIndex,
            value: (item: ResponseForecastDTO) => {
                const entry = item.monthly_data.find((entry) => matches(entry, p));
                return pure
                    ? entry?.gross_forecast ?? entry?.base_forecast ?? null
                    : entry?.final_forecast ?? entry?.base_forecast ?? null;
            },
        }));
        return scalar[id] ?? [];
    });
}
