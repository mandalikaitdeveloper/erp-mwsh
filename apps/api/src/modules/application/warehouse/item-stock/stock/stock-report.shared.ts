import type { ItemType } from "@prisma/client";
import { ITEM_STOCK_SUMMARY_REPORT_FIELDS } from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import type { ReportColumnDTO, ResponseTableReportDTO } from "@erp/shared/report/report.schema";
import { ValidationError } from "../../../../../lib/errors.js";
import { formatPeriodMonth } from "../../stock/stock.utils.js";
import type { ItemStockPageBalanceRow } from "./stock-read.shared.js";

// Pure helpers of the item stock reports (docs/modules/warehouse/item-stock/api.md → Reports, BR36). The service
// reads the rows and calls these functions for the columns, the labels, and the table. No function here touches the database.

// D09: ids reach a batched reader in chunks of this size. Export-csv and the item reports use the same size.
export const REPORT_ID_BATCH = 1_000;

export const chunkIds = <T>(values: readonly T[], size: number = REPORT_ID_BATCH): T[][] => {
    const parts: T[][] = [];
    for (let index = 0; index < values.length; index += size) parts.push(values.slice(index, index + size));
    return parts;
};

export type ReportLocation = { slug: string; name: string };
export type SummaryReportField = (typeof ITEM_STOCK_SUMMARY_REPORT_FIELDS)[number];

const DAFTAR_LABELS = new Map<string, string>([
    ["sku", "SKU"],
    ["name", "Nama"],
    ["good_qty", "GOOD"],
    ["hold_qty", "HOLD"],
    ["reject_qty", "REJECT"],
    ["total_qty", "Total"],
]);

const SUMMARY_FIELD_LABELS: Record<SummaryReportField, string> = {
    total: "Fisik",
    available: "Tersedia",
    good: "Good",
    hold: "Hold",
    reject: "Reject",
};

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"] as const;

const unknownColumn = (): ValidationError =>
    new ValidationError("Kolom laporan tidak dikenal", [{ path: ["columns"], message: "Kolom laporan tidak dikenal" }]);

export const locationColumnKey = (slug: string): string => `location_${slug}`;
export const periodColumnKey = (month: string, field: SummaryReportField): string => `period_${month}_${field}`;

// "2026-10" becomes "Okt 2026", the month label of the Ringkasan columns.
export const monthLabel = (month: string): string => {
    const [year, monthNumber] = month.split("-");
    return `${MONTH_NAMES[Number(monthNumber) - 1]} ${year}`;
};

// The Warehouses that have a balance row in the view, in name order (api.md → Response shapes).
export const locationsOf = (rows: readonly ItemStockPageBalanceRow[]): ReportLocation[] => {
    const bySlug = new Map<string, ReportLocation>();
    for (const row of rows) bySlug.set(row.location_slug, { slug: row.location_slug, name: row.location_name });
    return [...bySlug.values()].sort((left, right) => left.name.localeCompare(right.name) || left.slug.localeCompare(right.slug));
};

// The months of a Ringkasan range, one `YYYY-MM` key per month, starting at `from`.
export const monthKeysOf = (from: Date, count: number): string[] => Array.from({ length: count }, (_, index) => {
    const date = new Date(from);
    date.setUTCMonth(from.getUTCMonth() + index);
    return formatPeriodMonth(date);
});

// Daftar columns (ui.md → Columns (Daftar)): SKU, Nama, one column per Warehouse of the view, GOOD, HOLD (only when the
// view holds some), REJECT, Total. A requested column keeps the order of the request (AB13: the server picks the defaults).
export const daftarColumns = (
    requested: readonly string[] | undefined,
    locations: readonly ReportLocation[],
    showHold: boolean,
): ReportColumnDTO[] => {
    const locationLabels = new Map(locations.map((location) => [locationColumnKey(location.slug), location.name]));
    const defaults = [
        "sku",
        "name",
        ...locations.map((location) => locationColumnKey(location.slug)),
        "good_qty",
        ...(showHold ? ["hold_qty"] : []),
        "reject_qty",
        "total_qty",
    ];
    return (requested ?? defaults).map((key) => {
        const label = DAFTAR_LABELS.get(key) ?? locationLabels.get(key);
        if (label === undefined) throw unknownColumn();
        return { key, label };
    });
};

// Ringkasan columns (ui.md → Tab Ringkasan): SKU, Nama, then per month Fisik, Tersedia, Good, Hold (only when the
// range holds some), and Reject. A month outside the range is an unknown column.
export const summaryColumns = (
    requested: readonly string[] | undefined,
    months: readonly string[],
    showHold: boolean,
): ReportColumnDTO[] => {
    const fields = ITEM_STOCK_SUMMARY_REPORT_FIELDS.filter((field) => field !== "hold" || showHold);
    const defaults = [
        "sku",
        "name",
        ...months.flatMap((month) => fields.map((field) => periodColumnKey(month, field))),
    ];
    const known = new Set(months);
    return (requested ?? defaults).map((key) => {
        if (key === "sku") return { key, label: "SKU" };
        if (key === "name") return { key, label: "Nama" };
        const match = /^period_(\d{4}-\d{2})_(total|available|good|hold|reject)$/.exec(key);
        if (!match || !known.has(match[1]!)) throw unknownColumn();
        return { key, label: `${monthLabel(match[1]!)} ${SUMMARY_FIELD_LABELS[match[2] as SummaryReportField]}` };
    });
};

export const reportTable = (
    title: string,
    columns: ReportColumnDTO[],
    rows: ResponseTableReportDTO["rows"],
): ResponseTableReportDTO => ({ title, columns, rows, total: rows.length });

// BR23, S02: the log names the type, the tab, the format, and the column count. It holds no SKU and no quantity.
export const describeItemStockReport = (
    itemType: ItemType,
    tab: "Daftar" | "Ringkasan",
    format: "CSV" | "Cetak",
    columnCount: number,
): string => `Laporan stok item ${itemType}: ${tab}, ${format}, ${columnCount} kolom`;
