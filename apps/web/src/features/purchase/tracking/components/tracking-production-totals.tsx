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
        <div role="group" aria-label="Ringkasan item outstanding" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {tiles.map(([label, value]) => (
                <dl key={label} className="flex min-w-0 flex-col gap-1 rounded-md border border-border bg-card p-3">
                    <dt className="text-xs font-bold text-muted-foreground">{label}</dt>
                    <dd className="text-base font-bold tabular-nums text-foreground">{value}</dd>
                </dl>
            ))}
        </div>
    );
}
