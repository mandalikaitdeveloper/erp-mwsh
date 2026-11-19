import type { PurchaseOrderFormValues } from "./po.form.schema";

export type DraftDifference = { label: string; mine: string; saved: string };

const HEADER_FIELDS = [
    ["supplier_slug", "Supplier"],
    ["po_date", "Tanggal PO"],
    ["expected_delivery_date", "Perkiraan Pengiriman"],
    ["destination_warehouse_slug", "Gudang Tujuan"],
    ["currency", "Mata Uang"],
    ["exchange_rate", "Kurs"],
    ["notes", "Catatan"],
] as const;

const text = (value: unknown): string => (value === null || value === undefined || value === "" ? "-" : String(value));

/**
 * What the buyer changed against the saved draft, for review after a stale-version reload. Lines match by
 * material, never by position, so a reordered or added line does not look like a change of every line below it.
 */
export function diffDraftValues(mine: PurchaseOrderFormValues, saved: PurchaseOrderFormValues): DraftDifference[] {
    const rows: DraftDifference[] = [];
    for (const [field, label] of HEADER_FIELDS) {
        if (text(mine[field]) !== text(saved[field])) rows.push({ label, mine: text(mine[field]), saved: text(saved[field]) });
    }
    const savedLines = new Map((saved.items ?? []).map((line) => [line.rm_slug, line]));
    const mineLines = new Map((mine.items ?? []).map((line) => [line.rm_slug, line]));
    for (const [rm, line] of mineLines) {
        const before = savedLines.get(rm);
        if (before === undefined) {
            rows.push({ label: `Material ditambahkan · ${rm}`, mine: text(line.ordered_qty), saved: "-" });
            continue;
        }
        if (text(line.ordered_qty) !== text(before.ordered_qty)) rows.push({ label: `Qty Pesan · ${rm}`, mine: text(line.ordered_qty), saved: text(before.ordered_qty) });
        if (text(line.unit_price) !== text(before.unit_price)) rows.push({ label: `Harga · ${rm}`, mine: text(line.unit_price), saved: text(before.unit_price) });
    }
    for (const [rm, line] of savedLines) {
        if (!mineLines.has(rm)) rows.push({ label: `Material dihapus · ${rm}`, mine: "-", saved: text(line.ordered_qty) });
    }
    for (const [field, label] of [["charges", "Jumlah biaya"], ["payment_terms", "Jumlah termin"]] as const) {
        const a = (mine[field] ?? []).length;
        const b = (saved[field] ?? []).length;
        if (a !== b) rows.push({ label, mine: String(a), saved: String(b) });
    }
    return rows;
}
