import type { ItemType } from "@prisma/client";
import type { ReportCellDTO, ReportColumnDTO, ResponseTableReportDTO } from "@erp/shared/report/report.schema";
import { BadRequestError, ValidationError } from "../../../../../lib/errors.js";
import type { ItemStockPageBalanceRow } from "./stock-read.shared.js";
import { ITEM_STOCK_SUMMARY_REPORT_COLUMN_KEYS, type ResponseItemStockSummaryItemDTO } from "./stock.schema.js";

// Pure helpers of the item stock reports (docs/modules/warehouse/item-stock/api.md → Reports, BR36). The service
// reads the rows and calls these functions for the columns, the labels, and the table. No function here touches the database.
// The Ringkasan columns (Saldo Awal, Masuk, Keluar, Saldo Akhir, Tersedia) are the movement report of item-stock-live BR13.

export type ReportLocation = { slug: string; name: string };

const DAFTAR_LABELS = new Map<string, string>([
    ["sku", "SKU"],
    ["name", "Nama"],
    ["good_qty", "Good"],
    ["good_reserved_qty", "Good Dipesan"],
    ["good_available_qty", "Good Tersedia"],
    ["good_shortage_qty", "Good Kurang"],
    ["hold_qty", "HOLD"],
    ["reject_qty", "REJECT"],
    ["reject_reserved_qty", "Gudang Reject Dipesan"],
    ["return_qty", "Gudang Return Saldo"],
    ["return_reserved_qty", "Gudang Return Dipesan"],
    ["total_qty", "Total"],
]);

// The Daftar columns that exist for FG only (S7e BR75). An RM report refuses them before any read (H06).
const FG_ONLY_DAFTAR_COLUMNS: readonly string[] = ["reject_reserved_qty", "return_qty", "return_reserved_qty"];

// Refuses a requested FG-only column for an RM report. The service calls it before it opens the snapshot.
export function assertDaftarColumnsFor(itemType: ItemType, requested: readonly string[] | undefined): void {
    if (itemType !== "RM" || !requested) return;
    if (requested.some((key) => FG_ONLY_DAFTAR_COLUMNS.includes(key))) {
        throw new BadRequestError("Kolom ini hanya untuk item FG", "STOCK_REPORT_COLUMN_INVALID");
    }
}

const unknownColumn = (): ValidationError =>
    new ValidationError("Kolom laporan tidak dikenal", [{ path: ["columns"], message: "Kolom laporan tidak dikenal" }]);

export const locationColumnKey = (slug: string): string => `location_${slug}`;

// The Warehouses that have a balance row in the view, in name order (api.md → Response shapes).
export const locationsOf = (rows: readonly ItemStockPageBalanceRow[]): ReportLocation[] => {
    const bySlug = new Map<string, ReportLocation>();
    for (const row of rows) bySlug.set(row.location_slug, { slug: row.location_slug, name: row.location_name });
    return [...bySlug.values()].sort((left, right) => left.name.localeCompare(right.name) || left.slug.localeCompare(right.slug));
};

// Daftar columns (ui.md → Columns (Daftar), S7c1 BR55, S7e BR75): SKU, Nama, one column per Warehouse of the view, Good, Good Dipesan,
// Good Tersedia, Good Kurang, HOLD (only when the view holds some), REJECT, Total. FG adds Gudang Reject Dipesan, Gudang Return Saldo,
// and Gudang Return Dipesan after REJECT, and labels REJECT as Gudang Reject Saldo. RM keeps REJECT. A requested column keeps the order of the request (AB13: the server picks the defaults).
export const daftarColumns = (
    requested: readonly string[] | undefined,
    locations: readonly ReportLocation[],
    options: { showHold: boolean; itemType: ItemType },
): ReportColumnDTO[] => {
    const locationLabels = new Map(locations.map((location) => [locationColumnKey(location.slug), location.name]));
    const isFg = options.itemType === "FG";
    const defaults = [
        "sku",
        "name",
        ...locations.map((location) => locationColumnKey(location.slug)),
        "good_qty",
        "good_reserved_qty",
        "good_available_qty",
        "good_shortage_qty",
        ...(options.showHold ? ["hold_qty"] : []),
        "reject_qty",
        ...(isFg ? ["reject_reserved_qty", "return_qty", "return_reserved_qty"] : []),
        "total_qty",
    ];
    return (requested ?? defaults).map((key) => {
        const label = (isFg && key === "reject_qty" ? "Gudang Reject Saldo" : DAFTAR_LABELS.get(key)) ?? locationLabels.get(key);
        if (label === undefined) throw unknownColumn();
        return { key, label };
    });
};

// Ringkasan columns (ui.md → Ringkasan table): the fixed movement columns of the shared contract, no month column.
// A requested column keeps the order of the request. The shared schema already refuses a key outside the list.
const SUMMARY_LABELS: Record<(typeof ITEM_STOCK_SUMMARY_REPORT_COLUMN_KEYS)[number], string> = {
    sku: "SKU",
    name: "Nama",
    opening: "Saldo Awal",
    in: "Masuk",
    out: "Keluar",
    closing: "Saldo Akhir",
    available: "Tersedia",
};

export const summaryColumns = (requested: readonly string[] | undefined): ReportColumnDTO[] =>
    (requested ?? ITEM_STOCK_SUMMARY_REPORT_COLUMN_KEYS).map((key) => {
        const label = (SUMMARY_LABELS as Record<string, string | undefined>)[key];
        if (label === undefined) throw unknownColumn();
        return { key, label };
    });

// The report row of one Ringkasan row, keyed by the column keys of the contract.
export const summaryReportValues = (row: ResponseItemStockSummaryItemDTO): Record<string, ReportCellDTO> => ({
    sku: row.sku,
    name: row.name,
    opening: row.opening_qty,
    in: row.in_qty,
    out: row.out_qty,
    closing: row.closing_qty,
    available: row.available_qty,
});

// The title names the range, so a printed page shows what it covers.
export const summaryReportTitle = (itemType: ItemType, from: string, to: string): string =>
    `Ringkasan stok item ${itemType} ${from === to ? from : `${from} s.d. ${to}`}`;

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
