import type { ResponseDiscontinueMaterialDTO } from "@erp/shared/forecast/discontinue/discontinue.schema";
import { formatQuantity } from "@/lib/utils";
import { formatSignOffPeriod, renderSignedTablePrintHtml } from "@/lib/utils/print-signature";
import { EMPTY_CONFIRMED_NOTE, resolvePrintSignOff, type PrintSignOffSource } from "../components/forecast-print";

const workOrderText = (row: ResponseDiscontinueMaterialDTO): string =>
    row.work_order ? `${row.work_order.status}: ${formatQuantity(row.work_order.quantity)}` : "—";

/**
 * The Discontinue material table of one month, then the "Dibuat Oleh", "Diketahui Oleh", and "Disetujui Oleh" boxes (AC34, AC30).
 * `signOff` is the fresh unit read of the new flow, or the sign-off view of a legacy unit. A unit in the stage Kosong
 * Terkonfirmasi prints its note in place of the table (BR14, BR23).
 */
export function renderDiscontinuePrintHtml(
    rows: ResponseDiscontinueMaterialDTO[],
    period: { month: number; year: number },
    signOff: PrintSignOffSource,
    partial = false,
): string {
    const resolved = resolvePrintSignOff(signOff);
    return renderSignedTablePrintHtml({
        title: "Rekomendasi Discontinue",
        subtitle: "Kebutuhan material dari FG Discontinue",
        period: formatSignOffPeriod(period.month, period.year),
        columns: [
            { label: "SKU" },
            { label: "Nama" },
            { label: "Satuan" },
            { label: "Stok", align: "right" },
            { label: "Open PO", align: "right" },
            { label: "Total Kebutuhan", align: "right" },
            { label: "Rekomendasi", align: "right" },
            { label: "Work Order" },
        ],
        // A unit confirmed empty can still list a material with a zero-quantity WO: the note replaces the table (BR14, BR23).
        rows: (resolved.emptyConfirmed ? [] : rows).map((row) => [
            row.sku,
            row.name,
            row.uom ?? "—",
            formatQuantity(row.stock),
            formatQuantity(row.open_po),
            formatQuantity(row.total_need),
            formatQuantity(row.recommendation),
            workOrderText(row),
        ]),
        emptyText: resolved.emptyConfirmed ? EMPTY_CONFIRMED_NOTE : "Belum ada kebutuhan material pada periode ini.",
        signOff: resolved.signOff,
        partial,
    });
}
