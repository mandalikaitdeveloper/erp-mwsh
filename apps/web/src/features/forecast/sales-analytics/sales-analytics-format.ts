import { SALES_ANALYTICS_MAX_MONTHS } from "@erp/shared/forecast/sales-analytics/sales-analytics.schema";
import { periodMonthDiff } from "@erp/shared/lib/period-month";
import { formatNumber, formatQuantity } from "@/lib/utils";
import {
    SALES_ANALYTICS_COPY,
    SALES_ANALYTICS_MONTH_NAMES,
    SALES_ANALYTICS_MONTH_SHORT_NAMES,
    SALES_ANALYTICS_TREND_LABELS,
    type SalesAnalyticsTrend,
} from "./sales-analytics.labels";

// The screen formats what the API returns. It computes no quantity, MoM, or total (BR7, BR8).

export type SalesAnalyticsMonth = { year: number; month: number };

const percentFormat = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** "+3,3%", "-8,0%", "0,0%". A null percentage (previous month is 0) is "—" (BR7). */
export function formatMomPercent(percentage: number | null): string {
    if (percentage === null) return "—";
    const text = `${percentFormat.format(Math.abs(percentage))}%`;
    if (percentage > 0) return `+${text}`;
    return percentage < 0 ? `-${text}` : text;
}

export function formatMonthShort({ year, month }: SalesAnalyticsMonth): string {
    return `${SALES_ANALYTICS_MONTH_SHORT_NAMES[month - 1]} ${String(year).slice(-2)}`;
}

export function formatMonthLong({ year, month }: SalesAnalyticsMonth): string {
    return `${SALES_ANALYTICS_MONTH_NAMES[month - 1]} ${year}`;
}

/** A null size is "—"; a null unit leaves the size alone. */
export function formatProductSize(size: number | null, unit: string | null): string {
    if (size === null) return "—";
    return unit ? `${formatQuantity(size)} ${unit}` : formatQuantity(size);
}

/** "Naik 400 qty (+3,3%)"; "Stabil" for no change; the basis-0 hint when the percentage is null. */
export function formatSummaryMom({ difference, percentage, trend }: { difference: number; percentage: number | null; trend: SalesAnalyticsTrend }): string {
    const { label } = SALES_ANALYTICS_TREND_LABELS[trend];
    if (trend === "STABLE") return label;
    const base = `${label} ${formatNumber(Math.abs(difference))} qty`;
    return percentage === null ? `${base} · ${SALES_ANALYTICS_COPY.momBaseZero}` : `${base} (${formatMomPercent(percentage)})`;
}

const toPeriodKey = ({ year, month }: SalesAnalyticsMonth): string => `${year}-${String(month).padStart(2, "0")}`;

/**
 * One picker changed. The other side stays when the range is in order and at most 24 months (BR5);
 * otherwise it moves to the picked month, so the URL never holds a range the API rejects.
 */
export function resolvePeriodChange(
    side: "start" | "end",
    picked: SalesAnalyticsMonth,
    start: SalesAnalyticsMonth | undefined,
    end: SalesAnalyticsMonth | undefined,
): { start: SalesAnalyticsMonth; end: SalesAnalyticsMonth } {
    const other = side === "start" ? end : start;
    if (!other) return { start: picked, end: picked };
    const next = side === "start" ? { start: picked, end: other } : { start: other, end: picked };
    const span = periodMonthDiff(toPeriodKey(next.start), toPeriodKey(next.end)) + 1;
    return span >= 1 && span <= SALES_ANALYTICS_MAX_MONTHS ? next : { start: picked, end: picked };
}
