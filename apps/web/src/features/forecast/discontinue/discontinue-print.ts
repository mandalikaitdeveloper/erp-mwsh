import type { ResponseDiscontinueMaterialDTO } from "@erp/shared/forecast/discontinue/discontinue.schema";
import type { ResponseSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { formatQuantity } from "@/lib/utils";
import { formatSignOffPeriod, renderSignedTablePrintHtml } from "@/lib/utils/print-signature";
import { DISCONTINUE_IN_QC_LABEL } from "./discontinue.labels";

const workOrderText = (row: ResponseDiscontinueMaterialDTO): string =>
    row.work_order ? `${row.work_order.status}: ${formatQuantity(row.work_order.quantity)}` : "—";

/** The Discontinue material table of one month, then the "Dibuat Oleh" and "Disetujui Oleh" boxes (AC34). */
export function renderDiscontinuePrintHtml(
    rows: ResponseDiscontinueMaterialDTO[],
    period: { month: number; year: number },
    signOff: ResponseSignOffDTO,
    partial = false,
): string {
    return renderSignedTablePrintHtml({
        title: "Rekomendasi Discontinue",
        subtitle: "Kebutuhan material dari FG Discontinue",
        period: formatSignOffPeriod(period.month, period.year),
        columns: [
            { label: "Kode RM" },
            { label: "Nama RM" },
            { label: "Satuan" },
            { label: "Stok", align: "right" },
            { label: DISCONTINUE_IN_QC_LABEL, align: "right" },
            { label: "Open PO", align: "right" },
            { label: "Total Kebutuhan", align: "right" },
            { label: "Rekomendasi", align: "right" },
            { label: "Work Order" },
        ],
        rows: rows.map((row) => [
            row.rm_code ?? "—",
            row.rm_name,
            row.uom ?? "—",
            formatQuantity(row.stock),
            formatQuantity(row.in_qc),
            formatQuantity(row.open_po),
            formatQuantity(row.total_need),
            formatQuantity(row.recommendation),
            workOrderText(row),
        ]),
        emptyText: "Belum ada kebutuhan material pada periode ini.",
        signOff,
        partial,
    });
}
