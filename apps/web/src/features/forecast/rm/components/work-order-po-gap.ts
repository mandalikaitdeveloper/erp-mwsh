import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { formatRmQuantity } from "../recommendation-state";

type WorkOrderPoGap = NonNullable<ResponseForecastRmDTO["work_order_po_gaps"]>[number];

/** The gap of one Open PO month, or undefined when the PO quantity of that month matches its Work Order (or no field). */
export function findWorkOrderPoGap(
    row: Pick<ResponseForecastRmDTO, "work_order_po_gaps">,
    period: { month: number; year: number },
): WorkOrderPoGap | undefined {
    return row.work_order_po_gaps?.find((gap) => gap.month === period.month && gap.year === period.year);
}

/** "PO <po> · WO <wo> · selisih <po − wo>". The difference is rounded to 2 decimals to avoid float drift. */
export function workOrderPoGapLabel(gap: WorkOrderPoGap): string {
    const difference = Math.round((gap.po_quantity - gap.work_order_quantity) * 100) / 100;
    return `PO ${formatRmQuantity(gap.po_quantity)} · WO ${formatRmQuantity(gap.work_order_quantity)} · selisih ${formatRmQuantity(difference)}`;
}
