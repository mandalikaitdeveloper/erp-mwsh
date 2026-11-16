import type { ResponseSalesAnalyticsSummaryDTO } from "@erp/shared/forecast/sales-analytics/sales-analytics.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatNumber } from "@/lib/utils";
import { SALES_ANALYTICS_COPY, SALES_ANALYTICS_TREND_LABELS } from "../sales-analytics.labels";
import { formatMonthLong, formatSummaryMom } from "../sales-analytics-format";

interface Props {
    summary: ResponseSalesAnalyticsSummaryDTO | undefined;
    isLoading: boolean;
    isError: boolean;
    onRetry: () => void;
}

/** The BR8 totals per month. They do not follow the search, the sort, or the page. */
export function TotalCards({ summary, isLoading, isError, onRetry }: Props) {
    return (
        <section aria-label={SALES_ANALYTICS_COPY.totalTitle} className="flex flex-col gap-2">
            <h2 className="text-[10px] font-extrabold uppercase text-muted-foreground">{SALES_ANALYTICS_COPY.totalTitle}</h2>
            {isError ? (
                <Alert variant="destructive" className="rounded-md">
                    <AlertDescription>
                        <p>{SALES_ANALYTICS_COPY.loadFailed}</p>
                        <Button variant="outline" size="sm" onClick={onRetry}>{SALES_ANALYTICS_COPY.retry}</Button>
                    </AlertDescription>
                </Alert>
            ) : isLoading ? (
                <div className="flex gap-3 overflow-x-auto pb-1" aria-busy="true">
                    {[0, 1, 2].map((slot) => <Skeleton key={slot} className="h-20 w-48 shrink-0 rounded-md" />)}
                </div>
            ) : (
                <div className="flex gap-3 overflow-x-auto pb-1">
                    {summary?.summary.map((item) => (
                        <Card key={`${item.year}-${item.month}`} className="w-52 shrink-0 gap-1 rounded-md border-border py-3 shadow-none">
                            <CardContent className="flex flex-col gap-1 px-4">
                                <span className="text-xs font-semibold text-muted-foreground">{formatMonthLong(item)}</span>
                                <span className="text-xl font-bold tabular-nums text-foreground">{formatNumber(item.quantity)} qty</span>
                                <span className={`text-[11px] font-semibold ${SALES_ANALYTICS_TREND_LABELS[item.trend].className}`}>
                                    {item.trend === "UP" ? "▲ " : item.trend === "DOWN" ? "▼ " : ""}
                                    {formatSummaryMom(item)}
                                </span>
                            </CardContent>
                        </Card>
                    ))}
                </div>
            )}
        </section>
    );
}
