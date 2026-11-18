import { PackageSearch } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SALES_ANALYTICS_COPY } from "../sales-analytics.labels";

interface Props {
    hasActiveFilter: boolean;
    onReset: () => void;
}

/** Each empty case has its own text (DS-G06). The headline names the object (DS-W05). */
export function SalesAnalyticsEmpty({ hasActiveFilter, onReset }: Props) {
    const copy = hasActiveFilter ? SALES_ANALYTICS_COPY.emptyNoMatch : SALES_ANALYTICS_COPY.emptyNoFg;
    return (
        <div className="flex min-h-56 flex-col items-center justify-center gap-2 rounded-md border border-border px-4 py-8 text-center">
            <PackageSearch aria-hidden="true" className="size-6 text-muted-foreground" />
            <h3 className="text-sm font-semibold text-foreground">{copy.title}</h3>
            <p className="text-sm text-muted-foreground">{copy.description}</p>
            {hasActiveFilter && (
                <Button type="button" variant="outline" size="sm" onClick={onReset}>
                    {SALES_ANALYTICS_COPY.emptyNoMatch.action}
                </Button>
            )}
        </div>
    );
}
