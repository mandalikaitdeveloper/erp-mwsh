import type { ReportCellDTO, ReportColumnDTO } from "@erp/shared/report/report.schema";
import type { ResponseItemStockOutletItemDTO } from "@erp/shared/warehouse/item-stock/outlet/outlet.schema";
import { reportTable } from "../stock/stock-report.shared.js";

// Pure helpers of the outlet item stock report (docs/modules/warehouse/item-stock/api.md → S7f delta; README BR36, BR84). The service reads the
// rows and calls these functions for the columns and the table. No function here touches the database. The columns are fixed:
// the outlet view has no per-location column and no month, so the CSV holds the numbers of the screen.

export const OUTLET_REPORT_COLUMNS: readonly ReportColumnDTO[] = [
    { key: "outlet", label: "Outlet" },
    { key: "sku", label: "SKU" },
    { key: "name", label: "Nama" },
    { key: "good_qty", label: "Good" },
    { key: "return_qty", label: "Return" },
    { key: "return_reserved_qty", label: "Return Dipesan" },
    { key: "return_available_qty", label: "Return Tersedia" },
    { key: "total_qty", label: "Total" },
];

// One report row of one list row: the same numbers as the screen, under the keys of the columns.
export const outletReportRow = (row: ResponseItemStockOutletItemDTO): Record<string, ReportCellDTO> => ({
    outlet: row.outlet.name,
    sku: row.item.sku,
    name: row.item.name,
    good_qty: row.good_qty,
    return_qty: row.return_qty,
    return_reserved_qty: row.return_reserved_qty,
    return_available_qty: row.return_available_qty,
    total_qty: row.total_qty,
});

export const outletReportTable = (rows: readonly ResponseItemStockOutletItemDTO[]) =>
    reportTable("Stok item FG outlet", [...OUTLET_REPORT_COLUMNS], rows.map(outletReportRow));

// BR23, S02: the log names the format and the column count. It holds no SKU, no outlet, and no quantity.
export const describeOutletReport = (format: "CSV" | "Cetak", columnCount: number): string =>
    `Laporan stok item FG outlet: ${format}, ${columnCount} kolom`;
