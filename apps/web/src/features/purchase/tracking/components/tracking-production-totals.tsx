import type { ResponsePurchaseTrackingProductionSummaryDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { formatNumber, formatQuantity } from "@/lib/utils";

export type TrackingProductionTotalsProps = { summary: ResponsePurchaseTrackingProductionSummaryDTO };

/** "350 pcs · 2 L": one positive total per unit (BR24). "-" when nothing is outstanding. */
export function outstandingByUnitText(summary: ResponsePurchaseTrackingProductionSummaryDTO): string {
    if (summary.outstanding_by_unit.length === 0) return "-";
    return summary.outstanding_by_unit.map(({ unit, qty }) => `${formatQuantity(Number(qty))}${unit ? ` ${unit}` : ""}`).join(" · ");
}

/** The four totals of the tab `Produksi`. They cover every filtered row, not only the loaded pages (BR24, AC29). */
export function TrackingProductionTotals({ summary }: TrackingProductionTotalsProps) {
    const tiles: Array<[string, string]> = [
        ["PO Outstanding", formatNumber(summary.po_count)],
        ["Item Outstanding", formatNumber(summary.item_count)],
        ["Qty Outstanding", outstandingByUnitText(summary)],
        ["Supplier Outstanding", formatNumber(summary.supplier_count)],
    ];
    return (
        <div role="group" aria-label="Ringkasan item outstanding" className="grid grid-flow-col auto-cols-[minmax(11.5rem,1fr)] snap-x gap-2 overflow-x-auto bg-card px-3 pb-3 sm:grid-flow-row sm:grid-cols-2 lg:grid-cols-4">
            {tiles.map(([label, value]) => (
                <dl key={label} className="flex min-h-16 min-w-0 snap-start flex-col justify-center gap-0.5 rounded-md border bg-card px-2.5 py-2">
                    <dt className="text-[11px] font-medium text-muted-foreground">{label}</dt>
                    <dd className="text-xl font-bold leading-6 tabular-nums [overflow-wrap:anywhere] text-foreground">{value}</dd>
                </dl>
            ))}
        </div>
    );
}
