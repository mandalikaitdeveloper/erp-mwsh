import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { formatSignOffPeriod } from "@/lib/utils/print-signature";
import { formatRmQuantity } from "../recommendation-state";

type UnboughtEntry = NonNullable<ResponseForecastRmDTO["work_order_unbought"]>[number];

export const WORK_ORDER_UNBOUGHT_LABEL = "WO belum dibelikan";

/** One tooltip line per WO month, oldest first: "Desember 2026 · WO 10.000 · PO 0 · Selisih 10.000" (BR26). */
export function workOrderUnboughtLines(row: Pick<ResponseForecastRmDTO, "work_order_unbought">): string[] {
    const entries: readonly UnboughtEntry[] = row.work_order_unbought ?? [];
    return [...entries]
        .sort((left, right) => left.year * 12 + left.month - (right.year * 12 + right.month))
        .map((entry) => {
            const difference = Math.round((entry.work_order_quantity - entry.po_quantity) * 100) / 100;
            return `${formatSignOffPeriod(entry.month, entry.year)} · WO ${formatRmQuantity(entry.work_order_quantity)} · PO ${formatRmQuantity(entry.po_quantity)} · Selisih ${formatRmQuantity(difference)}`;
        });
}

/** The mark of the Open PO cell, or null when the row has no unbought WO month. */
export function workOrderUnboughtMark(row: Pick<ResponseForecastRmDTO, "work_order_unbought">): { label: string; lines: string[]; text: string } | null {
    const lines = workOrderUnboughtLines(row);
    if (lines.length === 0) return null;
    return { label: WORK_ORDER_UNBOUGHT_LABEL, lines, text: lines.join("; ") };
}
