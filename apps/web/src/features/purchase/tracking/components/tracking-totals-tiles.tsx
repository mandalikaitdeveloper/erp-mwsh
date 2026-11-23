import type { ResponsePurchaseTrackingDetailDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { InfoTile } from "@/components/ui/info-tile";
import { formatOptionalTrackingQuantity, formatTrackingQuantity } from "../tracking-format";

/** Unit totals displayed as compact KPI tiles above the tracking sections. */
export function TrackingTotalsTiles({ detail }: { detail: ResponsePurchaseTrackingDetailDTO }) {
    if (detail.totals.length === 0) return null;

    return (
        <div aria-label="Total per satuan" role="group" className="flex flex-col gap-3">
            {detail.totals.map((total) => {
                const unit = total.unit ?? "tanpa satuan";
                const tiles = [
                    { label: "Dipesan", value: formatTrackingQuantity(total.ordered_qty, total.unit) },
                    { label: "Dikirim", value: formatOptionalTrackingQuantity(total.shipped_qty, total.unit) },
                    { label: "Sisa Kirim", value: formatOptionalTrackingQuantity(total.remaining_to_ship_qty, total.unit) },
                    { label: "Diterima", value: formatTrackingQuantity(total.received_qty, total.unit) },
                ];

                return (
                    <div key={unit} className="flex flex-col gap-2">
                        <h2 className="text-xs font-bold text-muted-foreground">Total {unit}</h2>
                        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                            {tiles.map((tile) => <InfoTile key={tile.label} label={tile.label} className="rounded-md p-3"><span className="tabular-nums">{tile.value}</span></InfoTile>)}
                        </div>
                    </div>
                );
            })}
        </div>
    );
}
