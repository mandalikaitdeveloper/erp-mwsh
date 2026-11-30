import { Can } from "@/components/auth/can";
import { ReportButtons } from "@/components/ui/table/report-buttons";
import { useActionTableReport } from "@/hooks/use-table-report-actions";
import { printTableReportInHost } from "@/lib/utils/print-host";
import { PERMISSIONS } from "@/shared/permissions";
import type {
    RequestItemStockReportDTO,
    RequestItemStockSummaryReportDTO,
    ResponseItemStockReportDTO,
} from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import * as stockService from "../stock.service";
import type { ItemStockType } from "../stock.service";
import { daftarReportBody, summaryReportBody, withReportRateLimitText } from "../stock-report";
import type { ItemStockSearch } from "./stock-state";

// The report actions of the two tabs. Each call maps a 429 to the report text (AC54). The action hooks of
// use.stock.ts do not map it, so these two hooks call useActionTableReport directly with the same filenames.
function useDaftarReport(type: ItemStockType) {
    return useActionTableReport<RequestItemStockReportDTO, ResponseItemStockReportDTO>({
        csv: (body) => withReportRateLimitText(() => stockService.reportCsv(type, body)),
        report: (body) => withReportRateLimitText(() => stockService.report(type, body)),
        print: printTableReportInHost,
        filename: `stok-item-${type}.csv`,
    });
}

function useRingkasanReport(type: ItemStockType) {
    return useActionTableReport<RequestItemStockSummaryReportDTO, ResponseItemStockReportDTO>({
        csv: (body) => withReportRateLimitText(() => stockService.summaryReportCsv(type, body)),
        report: (body) => withReportRateLimitText(() => stockService.summaryReport(type, body)),
        print: printTableReportInHost,
        filename: `ringkasan-stok-item-${type}.csv`,
    });
}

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
    const report = useDaftarReport(type);
    if (!visibleColumnIds) return null;
    const columns = visibleColumnIds;
    return (
        <Can perm={READ_KEY[type]}>
            <ReportButtons
                selectedCount={0}
                isPending={report.isPending}
                onCsv={() => void report.exportCsv(daftarReportBody(search, columns))}
                onPrint={() => void report.printPdf(daftarReportBody(search, columns))}
            />
        </Can>
    );
}

/** The "CSV" and "Print PDF" buttons of Ringkasan. They report the range and the month columns (BR36). Hidden without the read key. */
export function StockRingkasanReportButtons({ type, search, visibleColumnIds }: StockReportButtonsProps) {
    const report = useRingkasanReport(type);
    if (!visibleColumnIds) return null;
    const columns = visibleColumnIds;
    return (
        <Can perm={READ_KEY[type]}>
            <ReportButtons
                selectedCount={0}
                isPending={report.isPending}
                onCsv={() => void report.exportCsv(summaryReportBody(search, columns))}
                onPrint={() => void report.printPdf(summaryReportBody(search, columns))}
            />
        </Can>
    );
}
