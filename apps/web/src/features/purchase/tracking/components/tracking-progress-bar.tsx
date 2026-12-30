import type { ResponsePurchaseTrackingItemDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { formatOptionalTrackingQuantity, formatTrackingQuantity } from "../tracking-format";
import { trackingItemName } from "../tracking-item-display";
import { itemProgressSegments, type ProgressSegment } from "../tracking-progress";

const SEGMENT_CLASS: Record<ProgressSegment["key"], string> = {
    received: "bg-success",
    shipping: "bg-primary",
    open: "bg-border",
};

const segmentText = (segment: ProgressSegment, unit: string | null): string => `${segment.label} ${formatOptionalTrackingQuantity(segment.quantity, unit)}`;

export type TrackingProgressBarProps = { item: ResponsePurchaseTrackingItemDTO; compact?: boolean };

/** Stacked progress of one item. The bar has an accessible name; the numbers under it are text. */
export function TrackingProgressBar({ item, compact = false }: TrackingProgressBarProps) {
    const segments = itemProgressSegments(item);
    const name = `Progres ${trackingItemName(item)}: ${segments.map((segment) => segmentText(segment, item.unit)).join(", ")}`;
    return (
        <div className={compact ? "flex min-w-0 flex-col gap-2" : "flex min-w-48 flex-col gap-1.5"}>
            <div role="img" aria-label={name} className="flex h-2 w-full overflow-hidden rounded-full bg-muted">
                {segments.map((segment) => (
                    <span key={segment.key} data-progress-segment={segment.key} className={`h-full ${SEGMENT_CLASS[segment.key]}`} style={{ width: `${segment.percent}%` }} />
                ))}
            </div>
            <dl className={compact ? "grid grid-cols-[1fr_1.6fr_1.1fr] gap-2 text-xs max-sm:text-[11px]" : "flex flex-col gap-0.5 text-xs"}>
                {segments.map((segment) => (
                    <div key={segment.key} className={compact ? "flex min-w-0 flex-col justify-between gap-0.5" : "flex flex-wrap justify-between gap-x-3"}>
                        <dt className="min-w-0 text-muted-foreground">{segment.label}</dt>
                        <dd className="shrink-0 font-bold tabular-nums">{formatOptionalTrackingQuantity(segment.quantity, item.unit)}</dd>
                    </div>
                ))}
            </dl>
            <div className={compact ? "flex flex-wrap gap-x-5 gap-y-1 tabular-nums" : "contents"}>
                <p className="text-xs text-muted-foreground">Dalam QC {formatOptionalTrackingQuantity(item.in_qc_qty ?? null, item.unit)}</p>
                {item.remaining_to_ship_qty !== null && <p className="text-xs text-muted-foreground">Sisa Kirim {formatTrackingQuantity(item.remaining_to_ship_qty, item.unit)}</p>}
            </div>
            {typeof item.shippable_qty === "number" && item.remaining_to_ship_qty !== null && item.shippable_qty < item.remaining_to_ship_qty && (
                <p className="text-xs text-muted-foreground">
                    {item.shippable_qty > 0 ? `Siap kirim ${formatTrackingQuantity(item.shippable_qty, item.unit)}, sisanya menunggu produksi selesai` : "Belum ada yang siap kirim: menunggu produksi selesai"}
                </p>
            )}
            {item.excess_shipped_qty !== null && item.excess_shipped_qty > 0 && <p className="text-xs font-bold text-warning">Lebih {formatTrackingQuantity(item.excess_shipped_qty, item.unit)}</p>}
        </div>
    );
}
