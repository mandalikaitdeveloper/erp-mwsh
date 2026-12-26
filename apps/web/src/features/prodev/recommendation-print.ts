import type { ResponseProdevRecommendationDTO } from "@erp/shared/prodev/recommendation.schema";
import { EMPTY_CONFIRMED_NOTE, resolvePrintSignOff, type PrintSignOffSource } from "@/features/forecast/components/forecast-print";
import { formatQuantity } from "@/lib/utils";
import { formatSignOffPeriod, renderSignedTablePrintHtml } from "@/lib/utils/print-signature";
import { formatLaunchPeriod } from "./prodev.labels";

const workOrderText = (row: ResponseProdevRecommendationDTO): string =>
    row.work_orders.length === 0 ? "—" : row.work_orders.map((wo) => `${formatLaunchPeriod(wo.month, wo.year)} · ${formatQuantity(wo.quantity)}`).join("; ");

/**
 * The Prodev Recommendation rows of the shown page, then the "Dibuat Oleh", "Diketahui Oleh", and "Disetujui Oleh" boxes (AC34, AC30).
 * `signOff` is the fresh unit read of the new flow, or the sign-off view of a legacy unit. A unit in the stage Kosong
 * Terkonfirmasi prints its note in place of the table (BR14, BR23).
 */
export function renderProdevRecommendationPrintHtml(
    rows: ResponseProdevRecommendationDTO[],
    period: { month: number; year: number },
    signOff: PrintSignOffSource,
    partial = false,
): string {
    const resolved = resolvePrintSignOff(signOff);
    return renderSignedTablePrintHtml({
        title: "Rekomendasi Material",
        subtitle: "Rekomendasi Material Proyeksi New Launching",
        period: formatSignOffPeriod(period.month, period.year),
        columns: [
            { label: "SKU" },
            { label: "Nama Material" },
            { label: "Satuan" },
            { label: "Kebutuhan Proyeksi", align: "right" },
            { label: "Safety", align: "right" },
            { label: "Target", align: "right" },
            { label: "Sudah dipesan", align: "right" },
            { label: "Rekomendasi", align: "right" },
            { label: "WO Prodev" },
        ],
        // A unit confirmed empty can still list a material with a zero-quantity WO: the note replaces the table (BR14, BR23).
        rows: (resolved.emptyConfirmed ? [] : rows).map((row) => [
            row.sku,
            row.name,
            row.uom ?? "—",
            formatQuantity(row.need_quantity),
            formatQuantity(row.safety_quantity),
            formatQuantity(row.target_quantity),
            formatQuantity(row.approved_quantity),
            formatQuantity(row.recommendation_quantity),
            workOrderText(row),
        ]),
        emptyText: resolved.emptyConfirmed ? EMPTY_CONFIRMED_NOTE : "Belum ada rekomendasi material.",
        signOff: resolved.signOff,
        partial,
    });
}
