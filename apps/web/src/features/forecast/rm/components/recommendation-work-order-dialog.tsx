import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { RecommendationWorkOrderPanel } from "./recommendation-work-order-panel";
import { formatForecastPeriod } from "@/features/forecast/components/period-label";

/**
 * Approval and correction of a DRAFT Work Order from the Recommendation table. It calls the item endpoints of
 * Forecast RM and gates the actions with the Purchase bucket permission keys, like the Purchase Draft panel.
 * `row` is the live list row: after an approval the panel shows APPROVED until the user closes it.
 * A row without a Work Order gets only the correction step.
 */
export function RecommendationWorkOrderDialog({ row, month, year, onOpenChange }: {
    row: ResponseForecastRmDTO | null;
    month: number;
    year: number;
    onOpenChange: (open: boolean) => void;
}) {
    const category = row?.planning?.purchase_category ?? null;
    if (!row || !category) return null;
    const workOrder = row.work_order_status !== null && row.work_order_id != null && row.work_order_version != null && row.work_order_quantity !== null
        ? { id: row.work_order_id, version: row.work_order_version, status: row.work_order_status, quantity: row.work_order_quantity }
        : null;
    return (
        <Dialog open onOpenChange={onOpenChange}>
            <DialogContent className="max-w-2xl">
                <DialogHeader>
                    <DialogTitle className="text-base font-bold text-foreground">{workOrder ? "Tinjau Work Order" : "Koreksi Rekomendasi"} {row.name}</DialogTitle>
                    <DialogDescription className="text-xs text-muted-foreground">
                        SKU {row.sku} · {formatForecastPeriod(month, year)} · {workOrder ? "Approve atau usulkan koreksi, sama seperti di Purchase Draft." : "Usulkan koreksi; Work Order yang dibuat nanti membawa koreksi ini."}
                    </DialogDescription>
                </DialogHeader>
                <RecommendationWorkOrderPanel
                    scope={category}
                    itemId={row.item_id}
                    sku={row.sku}
                    month={month}
                    year={year}
                    workOrder={workOrder}
                    correction={row.recommendation_correction ?? null}
                    uom={row.uom}
                />
            </DialogContent>
        </Dialog>
    );
}
