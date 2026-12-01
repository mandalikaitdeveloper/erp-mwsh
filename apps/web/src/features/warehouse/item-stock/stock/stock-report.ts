import {
    ITEM_STOCK_REPORT_COLUMN_KEYS,
    ITEM_STOCK_SUMMARY_REPORT_FIELDS,
    type RequestItemStockReportDTO,
    type RequestItemStockSummaryReportDTO,
    type ResponseItemStockSummaryItemDTO,
} from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import { ApiClientError } from "@/lib/api";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import { toRingkasanQuery, type ItemStockSearch } from "./stock-state";

/** The text of a report that the rate limit refuses (ui.md → Messages). It replaces the server message. */
export const REPORT_RATE_LIMIT_MESSAGE = "Terlalu banyak permintaan laporan. Tunggu sebentar, lalu coba lagi.";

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

/** The months where a loaded row shows Hold: the cell shows the Hold line only when its month holds some (ui.md, Ringkasan). */
export function heldPeriodsOf(rows: readonly ResponseItemStockSummaryItemDTO[]): string[] {
    const periods = rows.flatMap((row) => row.months.filter((month) => month.hold_qty > 0).map((month) => month.period_month));
    return [...new Set(periods)];
}

/**
 * The report columns of Ringkasan: each visible month column gives its fields, in the cell order. The Hold field
 * follows the screen: it is sent only for a month in `heldPeriods` (BR36, AC55).
 */
export function summaryReportColumns(visibleColumnIds: readonly string[], heldPeriods: readonly string[]): string[] {
    return visibleColumnIds.flatMap((id) => {
        if (id.startsWith(MONTH_COLUMN_PREFIX)) {
            const period = id.slice(MONTH_COLUMN_PREFIX.length);
            return ITEM_STOCK_SUMMARY_REPORT_FIELDS
                .filter((field) => field !== "hold" || heldPeriods.includes(period))
                .map((field) => `period_${period}_${field}`);
        }
        return SUMMARY_COLUMN_KEYS.includes(id) ? [id] : [];
    });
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
export function summaryReportBody(
    search: ItemStockSearch,
    visibleColumnIds: readonly string[],
    heldPeriods: readonly string[],
): RequestItemStockSummaryReportDTO {
    const { search: text, period_month, period_month_to, sortBy, sortOrder } = toRingkasanQuery(search);
    return {
        query: { search: text, period_month, period_month_to, sortBy, sortOrder },
        columns: summaryReportColumns(visibleColumnIds, heldPeriods),
    };
}
