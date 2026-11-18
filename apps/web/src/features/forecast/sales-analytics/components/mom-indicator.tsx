import { ArrowDown, ArrowUp, Minus } from "lucide-react";
import { cn } from "@/lib/utils";
import { SALES_ANALYTICS_COPY, SALES_ANALYTICS_TREND_LABELS, type SalesAnalyticsTrend } from "../sales-analytics.labels";
import { formatMomPercent } from "../sales-analytics-format";

const TREND_ICONS = { UP: ArrowUp, DOWN: ArrowDown, STABLE: Minus } as const;

interface Props {
    trend: SalesAnalyticsTrend;
    percentage: number | null;
}

/** The MoM of one month: arrow, word, and percentage in the trend color. A null percentage shows the basis-0 hint (BR7). */
export function MomIndicator({ trend, percentage }: Props) {
    if (percentage === null) {
        return <span className="text-[10px] font-medium text-muted-foreground">{SALES_ANALYTICS_COPY.momBaseZero}</span>;
    }
    const { label, className } = SALES_ANALYTICS_TREND_LABELS[trend];
    const Icon = TREND_ICONS[trend];
    return (
        <span className={cn("inline-flex items-center gap-0.5 text-[10px] font-semibold tabular-nums", className)} data-trend={trend}>
            <Icon aria-hidden="true" className="size-3" />
            <span className="sr-only">{label} </span>
            {formatMomPercent(percentage)}
        </span>
    );
}
