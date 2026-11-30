import {
    ITEM_STOCK_REPORT_COLUMN_KEYS,
    ITEM_STOCK_SUMMARY_REPORT_FIELDS,
    type RequestItemStockReportDTO,
    type RequestItemStockSummaryReportDTO,
} from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import { currentPeriodMonth, toRingkasanQuery, type ItemStockSearch } from "./components/stock-state";

// The table column ids of the two tabs. A Warehouse column is `location-<slug>`; a month column is `month-<YYYY-MM>`.
const LOCATION_COLUMN_PREFIX = "location-";
const MONTH_COLUMN_PREFIX = "month-";
const SUMMARY_COLUMN_KEYS: readonly string[] = ["sku", "name"];

/** The report columns of Daftar, in the order of the visible table columns (BR36). Other columns have no key. */
export function daftarReportColumns(visibleColumnIds: readonly string[]): string[] {
    return visibleColumnIds.flatMap((id) => {
        if (id.startsWith(LOCATION_COLUMN_PREFIX)) return [`location_${id.slice(LOCATION_COLUMN_PREFIX.length)}`];
        return (ITEM_STOCK_REPORT_COLUMN_KEYS as readonly string[]).includes(id) ? [id] : [];
    });
}

/** The report columns of Ringkasan: each visible month column gives its five fields, in the cell order. */
export function summaryReportColumns(visibleColumnIds: readonly string[]): string[] {
    return visibleColumnIds.flatMap((id) => {
        if (id.startsWith(MONTH_COLUMN_PREFIX)) {
            const period = id.slice(MONTH_COLUMN_PREFIX.length);
            return ITEM_STOCK_SUMMARY_REPORT_FIELDS.map((field) => `period_${period}_${field}`);
        }
        return SUMMARY_COLUMN_KEYS.includes(id) ? [id] : [];
    });
}

/** The body of a Daftar report: the filters of the URL and the visible columns. No window, no tab (BR36, AB13). */
export function daftarReportBody(search: ItemStockSearch, visibleColumnIds: readonly string[]): RequestItemStockReportDTO {
    return {
        query: {
            search: search.search,
            period_month: search.period_month ?? currentPeriodMonth(),
            location_slug: search.location_slug,
            stock_condition: search.stock_condition,
            sortBy: search.sortBy,
            sortOrder: search.sortOrder,
        },
        columns: daftarReportColumns(visibleColumnIds),
    };
}

/** The body of a Ringkasan report: the range and the search of the URL and the visible month columns. */
export function summaryReportBody(search: ItemStockSearch, visibleColumnIds: readonly string[]): RequestItemStockSummaryReportDTO {
    const { search: text, period_month, period_month_to, sortBy, sortOrder } = toRingkasanQuery(search);
    return {
        query: { search: text, period_month, period_month_to, sortBy, sortOrder },
        columns: summaryReportColumns(visibleColumnIds),
    };
}
