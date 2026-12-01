import type { ItemType } from "@prisma/client";
import type { ReportColumnDTO, ResponseTableReportDTO } from "@erp/shared/report/report.schema";
import { ValidationError } from "../../../../../lib/errors.js";
import type { ItemStockPageBalanceRow } from "./stock-read.shared.js";

// Pure helpers of the item stock reports (docs/modules/warehouse/item-stock/api.md → Reports, BR36). The service
// reads the rows and calls these functions for the columns, the labels, and the table. No function here touches the database.
// The Ringkasan columns (Saldo Awal, Masuk, Keluar, Saldo Akhir, Tersedia) are written by T9 (item-stock-live BR13).

// D09: ids reach a batched reader in chunks of this size. Export-csv and the item reports use the same size.
export const REPORT_ID_BATCH = 1_000;

export type ReportLocation = { slug: string; name: string };

const DAFTAR_LABELS = new Map<string, string>([
    ["sku", "SKU"],
    ["name", "Nama"],
    ["good_qty", "GOOD"],
    ["hold_qty", "HOLD"],
    ["reject_qty", "REJECT"],
    ["total_qty", "Total"],
]);

const unknownColumn = (): ValidationError =>
    new ValidationError("Kolom laporan tidak dikenal", [{ path: ["columns"], message: "Kolom laporan tidak dikenal" }]);

export const locationColumnKey = (slug: string): string => `location_${slug}`;

// The Warehouses that have a balance row in the view, in name order (api.md → Response shapes).
export const locationsOf = (rows: readonly ItemStockPageBalanceRow[]): ReportLocation[] => {
    const bySlug = new Map<string, ReportLocation>();
    for (const row of rows) bySlug.set(row.location_slug, { slug: row.location_slug, name: row.location_name });
    return [...bySlug.values()].sort((left, right) => left.name.localeCompare(right.name) || left.slug.localeCompare(right.slug));
};

// Daftar columns (ui.md → Columns (Daftar)): SKU, Nama, one column per Warehouse of the view, GOOD, HOLD (only when the
// view holds some), REJECT, Total. A requested column keeps the order of the request (AB13: the server picks the defaults).
export const daftarColumns = (
    requested: readonly string[] | undefined,
    locations: readonly ReportLocation[],
    options: { showHold: boolean },
): ReportColumnDTO[] => {
    const locationLabels = new Map(locations.map((location) => [locationColumnKey(location.slug), location.name]));
    const defaults = [
        "sku",
        "name",
        ...locations.map((location) => locationColumnKey(location.slug)),
        "good_qty",
        ...(options.showHold ? ["hold_qty"] : []),
        "reject_qty",
        "total_qty",
    ];
    return (requested ?? defaults).map((key) => {
        const label = DAFTAR_LABELS.get(key) ?? locationLabels.get(key);
        if (label === undefined) throw unknownColumn();
        return { key, label };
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
