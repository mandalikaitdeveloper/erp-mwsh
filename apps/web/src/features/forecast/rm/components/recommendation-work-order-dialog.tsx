import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { CandidateWorkOrderPanel } from "@/features/purchase/po/candidates/components/candidate-work-order-panel";
import { formatForecastPeriod } from "@/features/forecast/components/period-label";

/**
 * Approval and correction of a DRAFT Work Order from the Recommendation table. It reuses the
 * Purchase Draft panel, so both screens call the same candidate endpoints with the same checks.
 * `row` is the live list row: after an approval the panel shows APPROVED until the user closes it.
 */
export function RecommendationWorkOrderDialog({ row, month, year, onOpenChange }: {
    row: ResponseForecastRmDTO | null;
    month: number;
    year: number;
    onOpenChange: (open: boolean) => void;
}) {
    const category = row?.planning?.purchase_category ?? null;
    if (!row || !category || row.work_order_status === null || row.work_order_id == null || row.work_order_version == null || row.work_order_quantity === null) return null;
    return (
        <Dialog open onOpenChange={onOpenChange}>
            <DialogContent className="max-w-2xl">
                <DialogHeader>
                    <DialogTitle className="text-base font-bold text-foreground">Review Work Order {row.rm_name}</DialogTitle>
                    <DialogDescription className="text-xs text-muted-foreground">
                        {formatForecastPeriod(month, year)} · Approve atau usulkan koreksi, sama seperti di Purchase Draft.
                    </DialogDescription>
                </DialogHeader>
                <CandidateWorkOrderPanel
                    scope={category}
                    rmSlug={row.rm_slug}
                    month={month}
                    year={year}
                    workOrder={{ id: row.work_order_id, version: row.work_order_version, status: row.work_order_status, quantity: row.work_order_quantity }}
                    correction={row.recommendation_correction ?? null}
                    uom={row.uom}
                />
            </DialogContent>
        </Dialog>
    );
}
