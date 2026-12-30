import type { ResponsePurchaseTrackingItemDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { formatOptionalTrackingQuantity } from "../tracking-format";
import { KPI_LABELS, KPI_ORDER, unitKpis, type KpiKey, type UnitKpis } from "../tracking-progress";

type KpiValueProps = { kpi: KpiKey; groups: UnitKpis[]; itemCount: number };

/** One KPI value: a sum when the PO has one unit, else the item count with each unit's sum (never one mixed sum). */
function KpiValue({ kpi, groups, itemCount }: KpiValueProps) {
    if (groups.length === 1) return <>{formatOptionalTrackingQuantity(groups[0].values[kpi], groups[0].unit)}</>;
    return (
        <>
            <span>{itemCount} item</span>
            {groups.map((group) => (
                <span key={group.unit ?? "none"} className="text-xs font-medium text-muted-foreground">
                    {formatOptionalTrackingQuantity(group.values[kpi], group.unit)}
                </span>
            ))}
        </>
    );
}

export type TrackingTotalsTilesProps = { items: ResponsePurchaseTrackingItemDTO[]; compact?: boolean };

/** Header KPIs of the PO (Dipesan, Dikirim, Dalam QC, Diterima, Open), summed from the item quantities. */
export function TrackingTotalsTiles({ items, compact = false }: TrackingTotalsTilesProps) {
    if (items.length === 0) return null;
    const groups = unitKpis(items);
    return (
        <div role="group" aria-label="Ringkasan PO" className={compact
            ? "grid grid-cols-3 gap-y-3 rounded-md border bg-card py-3 md:grid-cols-5 md:divide-x"
            : "grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5"}>
            {KPI_ORDER.map((kpi) => (
                <dl key={kpi} className={compact ? "flex min-w-0 flex-col gap-1 px-2 [overflow-wrap:anywhere] sm:px-4" : "flex min-w-0 flex-col gap-1 rounded-md border border-border bg-card p-3"}>
                    <dt className={compact ? "text-xs font-medium text-muted-foreground" : "text-xs font-bold text-muted-foreground"}>{KPI_LABELS[kpi]}</dt>
                    <dd className={compact ? "flex flex-col gap-0.5 text-xs font-bold tabular-nums sm:text-base xl:text-lg" : "flex flex-col gap-0.5 text-base font-bold tabular-nums text-foreground"}>
                        <KpiValue kpi={kpi} groups={groups} itemCount={items.length} />
                    </dd>
                </dl>
            ))}
        </div>
    );
}
