import {
    RequestSalesAnalyticsReportSchema,
    SALES_ANALYTICS_REPORT_COLUMN_KEYS,
    SalesAnalyticsReportColumnSchema,
    type RequestSalesAnalyticsReportDTO,
    type ResponseSalesAnalyticsReportDTO,
    type SalesAnalyticsReportColumnDTO,
} from "@erp/shared/forecast/sales-analytics/sales-analytics.schema";
import type { AuthUser } from "@/features/auth/auth.schema";
import { useActionTableReport } from "@/hooks/use-table-report-actions";
import { printTableReportInHost } from "@/lib/utils/print-host";
import type { PrintReportIdentity } from "@/lib/utils/print-report";
import { renderSalesAnalyticsReport } from "./components/sales-analytics-print";
import * as salesAnalyticsService from "./sales-analytics.service";
import type { SalesAnalyticsSearch } from "./sales-analytics-search.schema";

export type SalesAnalyticsReportOptions = {
    scope: "ALL" | "SELECTED";
    /** The list search of the URL. `page` and `take` stay out of the request. */
    query: SalesAnalyticsSearch;
    /** The ids of the visible table columns. Without them the server sends every column. */
    columnIds?: readonly string[];
    /** `fg_slug` of the selected rows. */
    selectedIds: readonly string[];
    preparedBy?: PrintReportIdentity;
};

const PERIOD_COLUMN_ID = /^period_(\d{4})_(\d{1,2})$/;
// The product column of the table carries these report columns.
const PRODUCT_REPORT_KEYS = SALES_ANALYTICS_REPORT_COLUMN_KEYS.filter((key) => key !== "total_quantity");

const isReportColumn = (key: string): key is SalesAnalyticsReportColumnDTO => SalesAnalyticsReportColumnSchema.safeParse(key).success;

/** Table column ids → report column keys, in the order of the table. A hidden column is not in the list. */
export function toReportColumnKeys(columnIds: readonly string[] | undefined): SalesAnalyticsReportColumnDTO[] | undefined {
    const keys = (columnIds ?? []).flatMap((id): string[] => {
        if (id === "product") return PRODUCT_REPORT_KEYS;
        if (id === "total_quantity") return [id];
        const period = PERIOD_COLUMN_ID.exec(id);
        if (!period) return [];
        const month = String(period[2]).padStart(2, "0");
        return [`qty_${period[1]}_${month}`, `mom_${period[1]}_${month}`];
    });
    const columns = keys.filter(isReportColumn);
    return columns.length > 0 ? columns : undefined;
}

export function buildSalesAnalyticsReportRequest(options: SalesAnalyticsReportOptions): RequestSalesAnalyticsReportDTO {
    const { page: _page, take: _take, ...query } = options.query;
    const columns = toReportColumnKeys(options.columnIds);
    const shared = { query, ...(columns ? { columns } : {}) };
    const body: RequestSalesAnalyticsReportDTO = options.scope === "SELECTED"
        ? { scope: "SELECTED", ...shared, selected_ids: [...new Set(options.selectedIds)] }
        : { scope: "ALL", ...shared };
    // The schema checks the body. The wire body keeps `channel_codes` as the comma string, because the
    // schema output turns it into an array. So the body goes out as built, not as parsed.
    RequestSalesAnalyticsReportSchema.parse(body);
    return body;
}

export function toPreparedBy(user: AuthUser | null | undefined): PrintReportIdentity | undefined {
    if (!user) return undefined;
    return {
        fullName: [user.profile.first_name, user.profile.last_name].filter(Boolean).join(" "),
        position: user.position?.name ?? user.role,
        division: user.division?.name ?? "",
    };
}

// ACTION — CSV and print of the filtered rows (ALL) or the selected rows (SELECTED). A report changes no data,
// so the hook invalidates nothing. The print runs in the noopener host tab (L057).
export function useActionSalesAnalyticsReport() {
    const actions = useActionTableReport<RequestSalesAnalyticsReportDTO, ResponseSalesAnalyticsReportDTO>({
        csv: salesAnalyticsService.exportReportCsv,
        report: salesAnalyticsService.report,
        filename: "sales-analytics.csv",
        render: renderSalesAnalyticsReport,
        print: printTableReportInHost,
    });
    return {
        isPending: actions.isPending,
        exportCsv: (options: SalesAnalyticsReportOptions) => actions.exportCsvSnapshot(() => buildSalesAnalyticsReportRequest(options)),
        printPdf: (options: SalesAnalyticsReportOptions) => actions.printPdfSnapshot(() => buildSalesAnalyticsReportRequest(options), options.preparedBy),
    };
}
