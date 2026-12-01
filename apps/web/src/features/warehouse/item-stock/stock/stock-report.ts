import {
    ITEM_STOCK_REPORT_COLUMN_KEYS,
    ITEM_STOCK_SUMMARY_REPORT_COLUMN_KEYS,
    type RequestItemStockReportDTO,
    type RequestItemStockSummaryReportDTO,
} from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import { ApiClientError } from "@/lib/api";
import { toRingkasanQuery, type ItemStockSearch } from "./stock-state";

/** The text of a report that the rate limit refuses (ui.md → Messages). It replaces the server message. */
export const REPORT_RATE_LIMIT_MESSAGE = "Terlalu banyak permintaan laporan. Tunggu sebentar, lalu coba lagi.";

// The table column ids of the two tabs. A Warehouse column of Daftar is `location-<slug>`. A Ringkasan column has the id
// of its report key (`sku`, `name`, `opening`, `in`, `out`, `closing`, `available`), so the table order is the report order.
const LOCATION_COLUMN_PREFIX = "location-";

/** The report columns of Daftar, in the order of the visible table columns (BR36). Other columns have no key. */
export function daftarReportColumns(visibleColumnIds: readonly string[]): string[] {
    return visibleColumnIds.flatMap((id) => {
        if (id.startsWith(LOCATION_COLUMN_PREFIX)) return [`location_${id.slice(LOCATION_COLUMN_PREFIX.length)}`];
        return (ITEM_STOCK_REPORT_COLUMN_KEYS as readonly string[]).includes(id) ? [id] : [];
    });
}

type SummaryReportColumn = (typeof ITEM_STOCK_SUMMARY_REPORT_COLUMN_KEYS)[number];

const isSummaryReportColumn = (id: string): id is SummaryReportColumn =>
    (ITEM_STOCK_SUMMARY_REPORT_COLUMN_KEYS as readonly string[]).includes(id);

/** The report columns of Ringkasan, in the order of the visible table columns (BR13, BR36). Other columns have no key. */
export function summaryReportColumns(visibleColumnIds: readonly string[]): SummaryReportColumn[] {
    return visibleColumnIds.filter(isSummaryReportColumn);
}

/** Runs one report call. A 429 gets the report text; every other error keeps its server text (AC51, AC54). */
export async function withReportRateLimitText<T>(call: () => Promise<T>): Promise<T> {
    try {
        return await call();
    } catch (error) {
        if (error instanceof ApiClientError && error.status === 429) {
            throw new ApiClientError(429, REPORT_RATE_LIMIT_MESSAGE, error.body);
        }
        throw error;
    }
}

/** The body of a Daftar report: the filters of the URL and the visible columns. No window, no tab, no month (BR5, BR36, AB13). */
export function daftarReportBody(search: ItemStockSearch, visibleColumnIds: readonly string[]): RequestItemStockReportDTO {
    return {
        query: {
            search: search.search,
            location_slug: search.location_slug,
            stock_condition: search.stock_condition,
            sortBy: search.sortBy,
            sortOrder: search.sortOrder,
        },
        columns: daftarReportColumns(visibleColumnIds),
    };
}

/** The body of a Ringkasan report: the range and the search of the URL and the visible columns. */
export function summaryReportBody(search: ItemStockSearch, visibleColumnIds: readonly string[]): RequestItemStockSummaryReportDTO {
    const { search: text, period_month, period_month_to, sortBy, sortOrder } = toRingkasanQuery(search);
    return {
        query: { search: text, period_month, period_month_to, sortBy, sortOrder },
        columns: summaryReportColumns(visibleColumnIds),
    };
}
