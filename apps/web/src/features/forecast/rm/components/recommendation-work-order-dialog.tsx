import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { CandidateWorkOrderPanel } from "@/features/purchase/po/candidates/components/candidate-work-order-panel";
import { formatForecastPeriod } from "@/features/forecast/components/period-label";

/**
 * Approval and correction of a DRAFT Work Order from the Recommendation table. It reuses the
 * Purchase Draft panel, so both screens call the same candidate endpoints with the same checks.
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
                    <DialogTitle className="text-base font-bold text-foreground">{workOrder ? "Review Work Order" : "Koreksi Rekomendasi"} {row.name}</DialogTitle>
                    <DialogDescription className="text-xs text-muted-foreground">
                        SKU {row.sku} · {formatForecastPeriod(month, year)} · {workOrder ? "Approve atau usulkan koreksi, sama seperti di Purchase Draft." : "Usulkan koreksi; Work Order yang dibuat nanti membawa koreksi ini."}
                    </DialogDescription>
                </DialogHeader>
                <CandidateWorkOrderPanel
                    scope={category}
                    rmSlug={row.item_id}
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
