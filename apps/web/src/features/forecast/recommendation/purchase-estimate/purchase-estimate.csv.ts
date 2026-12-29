import type {
    QueryRecommendationPurchaseEstimateDTO,
    ResponseRecommendationPurchaseEstimateDTO,
    ResponseRecommendationPurchaseEstimateRowDTO,
} from "@erp/shared/forecast/recommendation/recommendation.schema";
import { escapeSpreadsheetFormula } from "@erp/shared/lib/spreadsheet-formula";
import { downloadTableReportCsv } from "@/lib/utils/table-report";

// The CSV of the purchase estimate is built in the browser from the one read (ui.md U11, BR8): the read holds every row and
// every server-computed amount, so no report endpoint exists. Rows only; the totals stay in the print.

export type PurchaseEstimateColumnKey =
    | "sku" | "name" | "supplier_name" | "quantity" | "allocated_qty" | "remaining_qty" | "min_buy" | "unit_price" | "estimate" | "idr_value";

export interface PurchaseEstimateColumn {
    key: PurchaseEstimateColumnKey;
    label: string;
    /** Numeric columns align right in the print and stay raw numbers in the CSV. */
    numeric: boolean;
}

/** The columns of ui.md U8 in display order. */
export const PURCHASE_ESTIMATE_COLUMNS: readonly PurchaseEstimateColumn[] = [
    { key: "sku", label: "SKU", numeric: false },
    { key: "name", label: "Nama Item", numeric: false },
    { key: "supplier_name", label: "Supplier Utama", numeric: false },
    { key: "quantity", label: "Qty WO", numeric: true },
    { key: "allocated_qty", label: "Teralokasi", numeric: true },
    { key: "remaining_qty", label: "Sisa", numeric: true },
    { key: "min_buy", label: "Min. Order", numeric: true },
    { key: "unit_price", label: "Harga/Unit", numeric: true },
    { key: "estimate", label: "Estimasi", numeric: true },
    { key: "idr_value", label: "Setara IDR", numeric: true },
];

export const ALL_PURCHASE_ESTIMATE_COLUMN_KEYS: readonly PurchaseEstimateColumnKey[] = PURCHASE_ESTIMATE_COLUMNS.map((column) => column.key);

const CSV_BOM = "\uFEFF";
const CRLF = "\r\n";

/** One RFC 4180 cell: quote a value with a comma, a quote, or a line break; double the quotes. */
const quoteCell = (text: string): string => (/[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text);

const cellOf = (row: ResponseRecommendationPurchaseEstimateRowDTO, key: PurchaseEstimateColumnKey): string => {
    const value = row[key];
    if (value === null) return "";
    // A number is written raw: no thousands separator, no currency symbol.
    if (typeof value === "number") return String(value);
    return quoteCell(escapeSpreadsheetFormula(value));
};

/** The CSV text of the visible columns in the given order (default: all). UTF-8 BOM, CRLF, header and rows only. */
export function buildPurchaseEstimateCsv(
    data: Pick<ResponseRecommendationPurchaseEstimateDTO, "rows">,
    visibleKeys: readonly PurchaseEstimateColumnKey[] = ALL_PURCHASE_ESTIMATE_COLUMN_KEYS,
): string {
    const columns = visibleKeys.flatMap((key) => PURCHASE_ESTIMATE_COLUMNS.find((column) => column.key === key) ?? []);
    const header = columns.map((column) => quoteCell(column.label)).join(",");
    const lines = data.rows.map((row) => columns.map((column) => cellOf(row, column.key)).join(","));
    return CSV_BOM + [header, ...lines].join(CRLF) + CRLF;
}

/** `estimasi-pembelian-<unit>-<yyyy>-<mm>.csv`; the unit key keeps only letters, digits, and dashes. */
export function purchaseEstimateCsvFilename(unit: QueryRecommendationPurchaseEstimateDTO): string {
    const slug = unit.key.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    return `estimasi-pembelian-${slug}-${unit.year}-${String(unit.month).padStart(2, "0")}.csv`;
}

export function downloadPurchaseEstimateCsv(
    data: Pick<ResponseRecommendationPurchaseEstimateDTO, "rows" | "unit">,
    visibleKeys: readonly PurchaseEstimateColumnKey[] = ALL_PURCHASE_ESTIMATE_COLUMN_KEYS,
): void {
    const blob = new Blob([buildPurchaseEstimateCsv(data, visibleKeys)], { type: "text/csv;charset=utf-8" });
    downloadTableReportCsv(blob, purchaseEstimateCsvFilename(data.unit));
}
