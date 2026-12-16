import type { ResponseProdevRecommendationDTO } from "@erp/shared/prodev/recommendation.schema";
import type { ResponseSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { formatQuantity } from "@/lib/utils";
import { formatSignOffPeriod, renderSignedTablePrintHtml } from "@/lib/utils/print-signature";
import { formatLaunchPeriod } from "./prodev.labels";

const workOrderText = (row: ResponseProdevRecommendationDTO): string =>
    row.work_orders.length === 0 ? "—" : row.work_orders.map((wo) => `${formatLaunchPeriod(wo.month, wo.year)} · ${formatQuantity(wo.quantity)}`).join("; ");

/** The Prodev Recommendation rows of the shown page, then the "Dibuat Oleh" and "Disetujui Oleh" boxes (AC34). */
export function renderProdevRecommendationPrintHtml(
    rows: ResponseProdevRecommendationDTO[],
    period: { month: number; year: number },
    signOff: ResponseSignOffDTO,
    partial = false,
): string {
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
        rows: rows.map((row) => [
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
        emptyText: "Belum ada rekomendasi material.",
        signOff,
        partial,
    });
}
