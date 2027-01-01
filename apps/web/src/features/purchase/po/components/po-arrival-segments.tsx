import type { PurchaseOrderArrivalSegmentsDTO } from "@erp/shared/purchase/po/po.schema";
import { cn } from "@/lib/utils";
import { arrivalSegmentRows, arrivalTotalText } from "../po-arrival-segment-text";
import { poDetailDate } from "../po-detail-date";

/** The segment strip of one item line (ui.md → PO detail): 2 × 2 below `md`, one row with the total at the end from `md` up. */
export function PurchaseOrderArrivalSegments({ segments, itemName }: { segments: PurchaseOrderArrivalSegmentsDTO; itemName: string }) {
    const arrival = segments.estimated_arrival_date;
    return (
        <div role="group" aria-label={`Estimasi tiba rinci ${itemName}`}
            className="grid grid-cols-2 overflow-hidden rounded-md border border-border bg-muted/20 text-left font-sans text-sm font-normal tabular-nums md:flex md:items-stretch">
            {arrivalSegmentRows(segments).map((row, index) => (
                <div key={row.key} className={cn("min-w-0 border-b border-border p-2 [overflow-wrap:anywhere] md:flex-1 md:border-b-0", index % 2 === 1 && "border-l", index > 0 && "md:border-l")}>
                    <div className="text-xs text-muted-foreground">{row.label}</div>
                    <div className="max-md:flex max-md:flex-wrap max-md:items-baseline max-md:gap-x-1">
                        <div className="font-bold text-foreground">{row.days}</div>
                        {row.source !== null && <div className="text-xs text-muted-foreground max-md:before:content-['·_']">{row.source}</div>}
                        {row.note !== null && <div className="text-xs text-warning">{row.note}</div>}
                    </div>
                </div>
            ))}
            <div className="col-span-2 flex min-w-0 flex-wrap items-baseline gap-x-2 p-2 md:flex-1 md:flex-col md:gap-0 md:border-l md:border-border">
                <span className="font-bold text-foreground">{arrivalTotalText(segments.total_days)}</span>
                <span className="text-xs text-muted-foreground">Estimasi Tiba Rinci</span>
                <span className="font-semibold text-foreground">{arrival === null ? "—" : poDetailDate(arrival)}</span>
                {arrival === null && <span className="text-xs text-muted-foreground">Belum lengkap</span>}
            </div>
        </div>
    );
}
