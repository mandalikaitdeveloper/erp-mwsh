import { Can } from "@/components/auth/can";
import { ReportButtons } from "@/components/ui/table/report-buttons";
import { PERMISSIONS } from "@/shared/permissions";
import type { ItemStockType } from "../stock.service";
import { daftarReportBody, daftarReportColumns, summaryReportBody, summaryReportColumns } from "../stock-report";
import { useActionItemStockReport, useActionItemStockSummaryReport } from "../use.stock";
import type { ItemStockSearch } from "../stock-state";

interface StockReportButtonsProps {
    type: ItemStockType;
    /** The URL state of the screen: the body of the report comes from it. */
    search: ItemStockSearch;
    /** Column ids of the visible table columns, in table order. Undefined until the table reports them. */
    visibleColumnIds?: readonly string[];
}

const READ_KEY = {
    fg: PERMISSIONS.warehouse.itemStockFgRead,
    rm: PERMISSIONS.warehouse.itemStockRmRead,
} as const;

/** The "CSV" and "Print PDF" buttons of Daftar. They report every row of the filter (BR36). Hidden without the read key. */
export function StockDaftarReportButtons({ type, search, visibleColumnIds }: StockReportButtonsProps) {
    const report = useActionItemStockReport(type);
    if (!visibleColumnIds) return null;
    const columns = visibleColumnIds;
    // The shared schema refuses an empty column list, so no visible reportable column disables both buttons (FS06).
    return (
        <Can perm={READ_KEY[type]}>
            <ReportButtons
                selectedCount={0}
                isPending={report.isPending}
                disabled={daftarReportColumns(columns).length === 0}
                onCsv={() => void report.exportCsv(daftarReportBody(search, columns))}
                onPrint={() => void report.printPdf(daftarReportBody(search, columns))}
            />
        </Can>
    );
}

interface StockRingkasanReportButtonsProps extends StockReportButtonsProps {
    /** The months where a loaded row shows Hold. The report sends the Hold column for these months only (BR36). */
    heldPeriods: readonly string[];
}

/** The "CSV" and "Print PDF" buttons of Ringkasan. They report the range and the month columns (BR36). Hidden without the read key. */
export function StockRingkasanReportButtons({ type, search, visibleColumnIds, heldPeriods }: StockRingkasanReportButtonsProps) {
    const report = useActionItemStockSummaryReport(type);
    if (!visibleColumnIds) return null;
    const columns = visibleColumnIds;
    // The shared schema refuses an empty column list, so no visible reportable column disables both buttons (FS06).
    return (
        <Can perm={READ_KEY[type]}>
            <ReportButtons
                selectedCount={0}
                isPending={report.isPending}
                disabled={summaryReportColumns(columns, heldPeriods).length === 0}
                onCsv={() => void report.exportCsv(summaryReportBody(search, columns, heldPeriods))}
                onPrint={() => void report.printPdf(summaryReportBody(search, columns, heldPeriods))}
            />
        </Can>
    );
}
