import type { ExportColumnDTO, ExportRowDTO } from "@erp/shared/inventory/fg/fg.schema";
import { FG_EXPORT_COLUMN_LABELS, type ResponseFGDTO } from "../fg.schema";

// Bulk row-selection print (toolbar's "N terpilih" banner) works off the
// already-fetched list rows (ResponseFGDTO), not the export/print endpoint — so
// it can only offer the subset of export columns that actually exist on that
// shape (no forecast fields, no `slug`-only-visible variants).
const BULK_PRINT_KEYS = ["code", "name", "category", "gender", "size", "uom", "status"] as const;

export function rowsFromResponseFG(
    items: ResponseFGDTO[],
): { columns: ExportColumnDTO[]; rows: ExportRowDTO[] } {
    return {
        columns: BULK_PRINT_KEYS.map((key) => ({ key, label: FG_EXPORT_COLUMN_LABELS[key] })),
        rows: items.map((fg) => ({
            code: fg.code,
            name: fg.name,
            category: fg.category ?? "—",
            gender: fg.gender,
            size: fg.size ?? "—",
            uom: fg.unit ?? "—",
            status: fg.status,
        })),
    };
}

/**
 * Cetak baris FG terpilih (dan kolom terpilih) sebagai tabel "spreadsheet-style"
 * di window baru. Pakai window.open + auto-trigger print, BUKAN window.print()
 * di-halaman utama (yang akan ikut print sidebar/topbar/seluruh chrome website).
 *
 * `columns`/`rows` datang dari BE `GET /inventory/fg/export/print` — kolom &
 * key yang sama persis dengan Export CSV, jadi print & export selalu konsisten.
 *
 * Kalau popup blocker aktif, kembalikan false agar caller bisa kasih warning.
 */
export function printFGList(
    columns: ExportColumnDTO[],
    rows: ExportRowDTO[],
    title = "Daftar Finished Goods",
): boolean {
    if (rows.length === 0 || columns.length === 0) return false;

    const win = window.open("", "_blank", "width=1024,height=720");
    if (!win) return false;

    const now = new Date().toLocaleString("id-ID", {
        dateStyle: "long",
        timeStyle: "short",
    });

    const thead = columns
        .map((c) => `<th>${escapeHtml(c.label)}</th>`)
        .join("");

    const tbody = rows
        .map((row, i) => {
            const cells = columns
                .map((c) => {
                    const value = row[c.key];
                    const isNum = typeof value === "number";
                    return `<td class="${isNum ? "num" : ""}">${escapeHtml(String(value ?? "—"))}</td>`;
                })
                .join("");
            return `<tr><td class="num">${i + 1}</td>${cells}</tr>`;
        })
        .join("");

    const html = `<!doctype html>
<html lang="id">
<head>
    <meta charset="utf-8" />
    <title>${escapeHtml(title)}</title>
    <style>
        * { box-sizing: border-box; }
        html, body {
            margin: 0;
            padding: 0;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            color: #0f172a;
            background: #fff;
        }
        body { padding: 24px; }
        h1 {
            margin: 0 0 4px;
            font-size: 16px;
            font-weight: 700;
            letter-spacing: 0.02em;
        }
        .meta {
            font-size: 11px;
            color: #64748b;
            margin-bottom: 14px;
        }
        table {
            width: 100%;
            border-collapse: collapse;
            font-size: 11px;
        }
        thead th {
            background: #f1f5f9;
            color: #0f172a;
            text-align: left;
            font-weight: 700;
            font-size: 9.5px;
            letter-spacing: 0.05em;
            text-transform: uppercase;
            padding: 6px 8px;
            border: 1px solid #cbd5e1;
        }
        tbody td {
            padding: 5px 8px;
            border: 1px solid #e2e8f0;
            vertical-align: top;
        }
        tbody tr:nth-child(even) td { background: #f8fafc; }
        td.num { text-align: right; font-variant-numeric: tabular-nums; }
        .toolbar {
            display: flex;
            gap: 8px;
            margin-bottom: 12px;
        }
        button {
            font-family: inherit;
            font-size: 12px;
            font-weight: 600;
            padding: 6px 14px;
            border: 1px solid #cbd5e1;
            background: #fff;
            border-radius: 4px;
            cursor: pointer;
        }
        button.primary {
            background: #0f172a;
            color: #fff;
            border-color: #0f172a;
        }
        @media print {
            body { padding: 16px; }
            .toolbar { display: none; }
            h1 { font-size: 14px; }
            .meta { font-size: 10px; margin-bottom: 10px; }
            thead { display: table-header-group; }
            tr { page-break-inside: avoid; }
        }
        @page { margin: 16mm 12mm; size: A4 landscape; }
    </style>
</head>
<body>
    <div class="toolbar">
        <button class="primary" onclick="window.print()">Cetak / Simpan PDF</button>
        <button onclick="window.close()">Tutup</button>
    </div>
    <h1>${escapeHtml(title)}</h1>
    <div class="meta">Dicetak: ${escapeHtml(now)} &middot; Total: ${rows.length} item</div>
    <table>
        <thead>
            <tr><th style="width:40px">#</th>${thead}</tr>
        </thead>
        <tbody>${tbody}
        </tbody>
    </table>
    <script>
        window.addEventListener("load", () => {
            setTimeout(() => window.print(), 200);
        });
    </script>
</body>
</html>`;

    win.document.open();
    win.document.write(html);
    win.document.close();
    return true;
}

function escapeHtml(s: string | null | undefined): string {
    if (s == null) return "";
    return String(s)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}
