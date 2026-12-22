import { brand } from "@/lib/brand";
export interface PrintReportColumn {
    key: string;
    label: string;
}

export interface PrintReportOptions {
    title: string;
    subtitle?: string;
    columns: PrintReportColumn[];
    rows: Record<string, unknown>[];
    preparedBy?: PrintReportIdentity;
}

export interface PrintReportIdentity {
    fullName: string;
    position: string;
    division: string;
}

export function escapeHtml(s: string | number | null | undefined): string {
    if (s == null) return "";
    return String(s)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

/**
 * Helper kanonikal untuk menghasilkan HTML laporan siap cetak (A4 Landscape)
 * dengan struktur Header 2 kolom, tabel bergaris tegas, dan 3 kolom blok tanda tangan.
 * Sesuai panduan SOP @.claude/skills/frontend-ui-design (Bagian 10: Print Layout Standards).
 */
export function renderCanonicalPrintHtml({
    title,
    subtitle = "Laporan Master / Inventory Data",
    columns,
    rows,
    preparedBy,
}: PrintReportOptions): string {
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
                    return `<td class="${isNum ? "num" : ""}">${escapeHtml(value != null ? value as string | number : "—")}</td>`;
                })
                .join("");
            return `<tr><td class="num">${i + 1}</td>${cells}</tr>`;
        })
        .join("");

    return `<!doctype html>
<html lang="id">
<head>
    <meta charset="utf-8" />
    <title>${escapeHtml(title)} - ${escapeHtml(brand.name)}</title>
    <style>
        * { box-sizing: border-box; }
        html, body {
            margin: 0;
            padding: 0;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            color: #0f172a;
            background: #fff;
        }
        body { padding: 24px; font-size: 11px; }
        
        .header {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            margin-bottom: 24px;
            padding-bottom: 16px;
            border-bottom: 2px solid #0f172a;
        }
        .header-left h1 {
            margin: 0 0 4px;
            font-size: 20px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: -0.025em;
        }
        .header-left p.subtitle {
            margin: 0;
            font-size: 10px;
            color: #64748b;
            font-weight: 500;
        }
        .header-right {
            text-align: right;
        }
        .header-right p.print-date {
            margin: 0 0 2px;
            font-size: 11px;
            font-weight: 700;
        }
        .header-right p.stamp {
            margin: 0;
            font-size: 10px;
            color: #64748b;
            text-transform: uppercase;
            font-weight: 700;
            letter-spacing: -0.05em;
        }

        table {
            width: 100%;
            border-collapse: collapse;
            font-size: 11px;
            border: 1px solid #cbd5e1;
        }
        thead th {
            background: #f1f5f9;
            color: #0f172a;
            text-align: left;
            font-weight: 900;
            font-size: 9px;
            letter-spacing: 0.05em;
            text-transform: uppercase;
            padding: 6px 8px;
            border: 1px solid #cbd5e1;
        }
        tbody td {
            padding: 5px 8px;
            border: 1px solid #cbd5e1;
            vertical-align: top;
        }
        tbody tr:nth-child(even) td { background: #f8fafc; }
        td.num { text-align: right; font-variant-numeric: tabular-nums; }

        .signature-area {
            margin-top: 32px;
            width: 100%;
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            break-inside: avoid;
            page-break-inside: avoid;
        }
        .sig-box {
            text-align: center;
            width: 200px;
        }
        .sig-title {
            font-weight: 700;
            font-size: 10px;
            margin: 0 0 56px 0;
            text-transform: uppercase;
            letter-spacing: 0.1em;
            color: #1e293b;
            text-decoration: underline;
            text-underline-offset: 4px;
        }
        .sig-line {
            border-top: 1px solid #0f172a;
            margin: 0 auto 4px auto;
            width: 180px;
        }
        .sig-role {
            margin: 0;
            font-size: 9px;
            color: #64748b;
            font-weight: 700;
            text-transform: uppercase;
            font-style: italic;
        }

        .toolbar {
            display: flex;
            gap: 8px;
            margin-bottom: 16px;
        }
        .toolbar button {
            font-family: inherit;
            font-size: 12px;
            font-weight: 600;
            padding: 6px 14px;
            border: 1px solid #cbd5e1;
            background: #fff;
            border-radius: 4px;
            cursor: pointer;
        }
        .toolbar button.primary {
            background: #0f172a;
            color: #fff;
            border-color: #0f172a;
        }

        @media print {
            @page {
                size: A4 landscape;
                margin: 10mm 5mm;
            }
            body { padding: 0; font-size: 10px; }
            .toolbar { display: none !important; }
            thead { display: table-header-group; }
            thead tr:first-child th { padding-top: 30px !important; }
            tr {
                break-inside: avoid !important;
                page-break-inside: avoid !important;
            }
            table, th, td {
                -webkit-print-color-adjust: exact;
                print-color-adjust: exact;
                border-collapse: collapse;
            }
        }
    </style>
</head>
<body>
    <div class="toolbar">
        <button class="primary" onclick="window.print()">Cetak / Simpan PDF</button>
        <button onclick="window.close()">Tutup</button>
    </div>

    <div class="header flex justify-between items-start mb-6 border-b-2 border-slate-900 pb-4">
        <div class="header-left">
            <h1 class="text-xl font-bold uppercase tracking-tight">${escapeHtml(title)} - ${escapeHtml(brand.name)}</h1>
            <p class="subtitle text-[10px] text-slate-500 font-medium">${escapeHtml(subtitle)}</p>
        </div>
        <div class="header-right text-right">
            <p class="print-date font-bold">Tanggal Cetak: ${escapeHtml(now)}</p>
            <p class="stamp text-[10px] text-slate-500 uppercase font-bold tracking-tighter">${escapeHtml(brand.name)} - AUTO GENERATED</p>
        </div>
    </div>

    <table>
        <thead>
            <tr><th style="width:40px">#</th>${thead}</tr>
        </thead>
        <tbody>${tbody}
        </tbody>
    </table>

    <div class="signature-area" style="break-inside: avoid; page-break-inside: avoid;">
        <div class="sig-box">
            <p class="sig-title underline">Dibuat Oleh:</p>
            <div class="sig-line"></div>
            <p class="sig-role">${escapeHtml(preparedBy?.fullName ?? "( PPIC )")}</p>
            <p class="sig-role">${escapeHtml(preparedBy ? `${preparedBy.position} — ${preparedBy.division}` : "")}</p>
        </div>
        <div class="sig-box">
            <p class="sig-title underline">Diketahui Oleh:</p>
            <div class="sig-line"></div>
            <p class="sig-role">( Head Dept / Manager )</p>
        </div>
        <div class="sig-box">
            <p class="sig-title underline">Disetujui Oleh:</p>
            <div class="sig-line"></div>
            <p class="sig-role">( Direktur / CSCO )</p>
        </div>
    </div>

    <script>
        window.addEventListener("load", () => {
            setTimeout(() => window.print(), 200);
        });
    </script>
</body>
</html>`;
}

// ─── Document print (metadata, items, watermark, signatures) ─────────────────
// For one business document, not a list. renderCanonicalPrintHtml above stays unchanged for list callers.

export interface PrintDocumentField {
    label: string;
    value: string | number | null | undefined;
    /** Keeps every space, tab, and line break of the value (white-space: pre-wrap), for a value whose whitespace counts. */
    keepSpaces?: boolean;
}

export interface PrintDocumentColumn {
    key: string;
    label: string;
    align?: "left" | "right";
    /** Keeps every space, tab, and line break of the cells (white-space: pre-wrap), for a value whose whitespace counts. */
    keepSpaces?: boolean;
}

export interface PrintDocumentSignature {
    /** Heading above the signature space, for example "Disetujui". */
    title: string;
    /** Position below the line, for example "Kepala QC". */
    role: string;
    /** Printed name from server data; null leaves the name line empty. */
    name: string | null;
    /** Server identity and time, for example "email · 18 Okt 2026 14.30 WIB". */
    detail: string | null;
}

/** One more table below the item table, with its own title. */
export interface PrintDocumentSection {
    title: string;
    columns: PrintDocumentColumn[];
    rows: Array<Record<string, string | number | null | undefined>>;
}

/** One photo of a form print. Only an http or https address prints; another one prints as an empty paste box. */
export interface PrintDocumentPhoto {
    src: string;
    caption: string;
}

/** A titled text part of a form. A line without text prints as an empty ruled line to fill in by hand. */
export interface PrintDocumentBlock {
    title: string;
    lines: Array<{ label?: string; text: string | null }>;
    /**
     * The texts can be long: the label stays at the top beside its text, and a long word wraps. They can push the signatures to a page
     * of their own, so the signatures then name the document.
     */
    longText?: boolean;
}

export interface PrintDocumentOptions {
    title: string;
    documentNumber: string;
    revision?: number;
    status: string;
    /** Identity block: kept on one page. */
    fields: PrintDocumentField[];
    columns: PrintDocumentColumn[];
    rows: Array<Record<string, string | number | null | undefined>>;
    /** Title of the item table, for a document with more than one table. */
    tableTitle?: string;
    sections?: PrintDocumentSection[];
    /** Large diagonal status mark, for example "BELUM DISETUJUI". */
    watermark?: string | null;
    /** Signature boxes in print order, three per row. */
    signatures: PrintDocumentSignature[];
    footnote?: string;
    generatedAt?: Date;
    /** A paper form is A4 portrait. Default landscape. */
    orientation?: "landscape" | "portrait";
    /** Paragraph between the identity block and the first table. */
    intro?: string;
    /** Photos after the tables. Without photos it prints two empty paste boxes. */
    photos?: { title: string; items: PrintDocumentPhoto[] };
    /** Text parts after the photos. */
    blocks?: PrintDocumentBlock[];
    /** Closing paragraph above the signatures. */
    statement?: string;
}

/** The print shows an image only at an absolute http(s) address; any other address prints a paste box. */
export const isPrintableImage = (src: string): boolean => /^https?:\/\//i.test(src);

const PHOTO_PASTE_BOXES = 2;
const PHOTO_PENDING_NOTE = "Foto belum termuat. Tunggu sebentar, lalu cetak lagi.";
const PHOTO_MISSING_NOTE = "Foto tidak termuat. Tutup halaman ini, lalu cetak lagi.";
/**
 * A document with a photo part prints only when every photo loaded (final-decision BR52). It starts as `photo-pending`: the print
 * button is off, and a manual print shows only the waiting note. The load script then prints, or sets `photo-missing`: the note
 * shows, the print button goes, and a manual print shows only that note.
 */
const PHOTO_CHECK_CSS = `
        .photo-note { display: none; margin: 0 0 16px; padding: 8px 12px; border: 2px solid #0f172a; font-size: 13px; font-weight: 700; }
        body.photo-missing .photo-missing-note { display: block; }
        body.photo-missing .toolbar .primary { display: none; }
        @media print {
            body.photo-pending > :not(.photo-pending-note), body.photo-missing > :not(.photo-missing-note) { display: none !important; }
            body.photo-pending .photo-pending-note { display: block; }
        }`;

function renderPhotos({ title, items }: NonNullable<PrintDocumentOptions["photos"]>): string {
    const shown = items.length > 0 ? items : Array.from({ length: PHOTO_PASTE_BOXES }, (_value, index) => ({ src: "", caption: `Foto ${index + 1}. ……………………` }));
    const boxes = shown
        .map(({ src, caption }) => `<figure class="photo">${isPrintableImage(src)
            ? `<img src="${escapeHtml(src)}" alt="${escapeHtml(caption)}" />`
            : '<div class="photo-paste">[Tempel foto]</div>'}<figcaption>${escapeHtml(caption)}</figcaption></figure>`)
        .join("");
    return `<h2 class="table-title">${escapeHtml(title)}</h2><div class="photo-grid" data-photos="${escapeHtml(items.length)}">${boxes}</div>`;
}

/** Only a document with a long text gets this CSS, so every other document prints as before (form-templates N11). */
const LONG_TEXT_CSS = `
        .long-text { align-items: flex-start; }
        .long-text .block-text { overflow-wrap: anywhere; }
        .sig-document { grid-column: 1 / -1; margin: 0; font-size: 9px; color: #334155; }`;

const renderBlock = ({ title, lines, longText }: PrintDocumentBlock): string => `<section class="text-block"><h2 class="table-title">${escapeHtml(title)}</h2>${lines
    .map(({ label, text }) => `<p class="block-line${longText && text ? " long-text" : ""}">${label ? `<span class="block-label">${escapeHtml(label)}</span>` : ""}${text
        ? `<span class="block-text">${escapeHtml(text)}</span>`
        : '<span class="block-blank"></span>'}</p>`)
    .join("")}</section>`;

/**
 * HTML for one A4 landscape, grayscale document: header with number, revision and status, an
 * identity block that does not split over pages, an item table with repeating headers, an optional
 * watermark, and a signature grid (three per row). Every free-text value is escaped.
 */
export function renderDocumentPrintHtml({
    title,
    documentNumber,
    revision,
    status,
    fields,
    columns,
    rows,
    tableTitle,
    sections = [],
    watermark,
    signatures,
    footnote,
    generatedAt = new Date(),
    orientation = "landscape",
    intro,
    photos,
    blocks = [],
    statement,
}: PrintDocumentOptions): string {
    const printedAt = generatedAt.toLocaleString("id-ID", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Jakarta" });
    const classOf = (names: string[]) => (names.length > 0 ? ` class="${names.join(" ")}"` : "");
    const alignNames = (column: PrintDocumentColumn) => (column.align === "right" ? ["num"] : []);
    // Only a cell keeps the whitespace of its value; the header is a fixed label.
    const cellClass = (column: PrintDocumentColumn) => classOf([...alignNames(column), ...(column.keepSpaces ? ["keep-spaces"] : [])]);
    const meta = fields
        .map((field) => `<div class="meta-row"><span class="meta-label">${escapeHtml(field.label)}</span><span class="meta-value${field.keepSpaces ? " keep-spaces" : ""}">${escapeHtml(field.value ?? "—")}</span></div>`)
        .join("");
    const table = (section: Pick<PrintDocumentSection, "columns" | "rows"> & { title?: string }) => {
        const thead = section.columns.map((column) => `<th${classOf(alignNames(column))}>${escapeHtml(column.label)}</th>`).join("");
        const tbody = section.rows
            .map((row) => `<tr>${section.columns.map((column) => `<td${cellClass(column)}>${escapeHtml(row[column.key] ?? "—")}</td>`).join("")}</tr>`)
            .join("");
        return `${section.title ? `<h2 class="table-title">${escapeHtml(section.title)}</h2>` : ""}<table>
        <thead><tr>${thead}</tr></thead>
        <tbody>${tbody}</tbody>
    </table>`;
    };
    const signatureBoxes = signatures
        .map((signature) => `<div class="sig-box">
            <p class="sig-title">${escapeHtml(signature.title)}</p>
            <div class="sig-space"></div>
            <p class="sig-name">${escapeHtml(signature.name ?? "")}</p>
            <div class="sig-line"></div>
            <p class="sig-role">${escapeHtml(signature.role)}</p>
            <p class="sig-detail">${escapeHtml(signature.detail ?? "")}</p>
        </div>`)
        .join("");
    const hasLongText = blocks.some(({ longText }) => longText);
    const revisionText = revision === undefined ? "" : ` · Revisi ${escapeHtml(revision)}`;

    return `<!doctype html>
<html lang="id">
<head>
    <meta charset="utf-8" />
    <title>${escapeHtml(documentNumber)} - ${escapeHtml(title)}</title>
    <style>
        * { box-sizing: border-box; }
        html, body { margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; background: #fff; }
        body { padding: 24px; font-size: 11px; }
        .header { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; padding-bottom: 12px; margin-bottom: 12px; border-bottom: 2px solid #0f172a; }
        .header h1 { margin: 0 0 4px; font-size: 18px; font-weight: 700; text-transform: uppercase; }
        .header .doc-number { margin: 0; font-size: 13px; font-weight: 700; font-variant-numeric: tabular-nums; }
        .header .doc-status { margin: 4px 0 0; font-size: 11px; font-weight: 700; text-transform: uppercase; }
        .header .print-date { margin: 0; font-size: 10px; color: #475569; text-align: right; }
        .doc-meta { display: grid; grid-template-columns: repeat(2, 1fr); gap: 4px 24px; margin-bottom: 12px; padding: 8px; border: 1px solid #94a3b8; break-inside: avoid; page-break-inside: avoid; }
        .meta-row { display: flex; gap: 8px; }
        .meta-label { min-width: 140px; color: #475569; font-weight: 700; text-transform: uppercase; font-size: 9px; }
        .meta-value { font-weight: 600; }
        table { width: 100%; border-collapse: collapse; border: 1px solid #64748b; }
        thead th { background: #e2e8f0; text-align: left; font-weight: 900; font-size: 9px; text-transform: uppercase; padding: 6px 8px; border: 1px solid #64748b; }
        tbody td { padding: 5px 8px; border: 1px solid #94a3b8; vertical-align: top; }
        tbody tr:nth-child(even) td { background: #f8fafc; }
        .num { text-align: right; font-variant-numeric: tabular-nums; }
        .keep-spaces { white-space: pre-wrap; }
        .table-title { margin: 12px 0 4px; font-size: 11px; font-weight: 700; break-after: avoid; page-break-after: avoid; }
        .signature-area { margin-top: 24px; display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px 24px; break-inside: avoid; page-break-inside: avoid; }
        .sig-box { text-align: center; }
        .sig-title { margin: 0; font-weight: 700; font-size: 10px; text-transform: uppercase; }
        .sig-space { height: 48px; }
        .sig-name { margin: 0; min-height: 14px; font-weight: 700; }
        .sig-line { border-top: 1px solid #0f172a; margin: 2px auto 4px; width: 80%; }
        .sig-role { margin: 0; font-size: 9px; font-weight: 700; text-transform: uppercase; color: #334155; }
        .sig-detail { margin: 2px 0 0; min-height: 12px; font-size: 9px; color: #475569; }
        .footnote { margin-top: 16px; font-size: 9px; color: #475569; }
        .intro, .statement { margin: 8px 0 12px; line-height: 1.5; }
        .photo-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; break-inside: avoid; page-break-inside: avoid; }
        .photo { margin: 0; text-align: center; break-inside: avoid; page-break-inside: avoid; }
        .photo img { display: block; width: 100%; height: 200px; object-fit: contain; border: 1px solid #94a3b8; }
        .photo-paste { display: flex; align-items: center; justify-content: center; height: 200px; border: 1px dashed #64748b; color: #475569; }
        .photo figcaption { margin-top: 4px; font-size: 10px; }
        .text-block { break-inside: avoid; page-break-inside: avoid; }
        .block-line { display: flex; gap: 8px; align-items: flex-end; margin: 6px 0; min-height: 16px; }
        .block-label { min-width: 140px; font-weight: 700; }
        .block-text { flex: 1; white-space: pre-wrap; }
        .block-blank { flex: 1; border-bottom: 1px dotted #0f172a; height: 14px; }
        .watermark { position: fixed; top: 45%; left: 50%; transform: translate(-50%, -50%) rotate(-24deg); font-size: 72px; font-weight: 900; color: #0f172a; opacity: 0.08; white-space: nowrap; pointer-events: none; z-index: 0; }
        .toolbar { display: flex; gap: 8px; margin-bottom: 16px; }
        .toolbar button { font-family: inherit; font-size: 12px; font-weight: 600; padding: 6px 14px; border: 1px solid #cbd5e1; background: #fff; border-radius: 4px; cursor: pointer; }
        .toolbar button.primary { background: #0f172a; color: #fff; border-color: #0f172a; }${photos ? PHOTO_CHECK_CSS : ""}${hasLongText ? LONG_TEXT_CSS : ""}
        @media print {
            @page { size: A4 ${orientation}; margin: 10mm 8mm; }
            body { padding: 0; font-size: 10px; }
            .toolbar { display: none !important; }
            thead { display: table-header-group; }
            tr { break-inside: avoid !important; page-break-inside: avoid !important; }
            table, th, td, .watermark { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
    </style>
</head>
<body${photos ? ' class="photo-pending"' : ""}>
    <div class="toolbar">
        <button class="primary" onclick="window.print()"${photos ? " disabled" : ""}>Cetak / Simpan PDF</button>
        <button onclick="window.close()">Tutup</button>
    </div>
    ${photos ? `<p class="photo-note photo-pending-note">${PHOTO_PENDING_NOTE}</p><p class="photo-note photo-missing-note" role="alert">${PHOTO_MISSING_NOTE}</p>` : ""}
    ${watermark ? `<div class="watermark" aria-hidden="true">${escapeHtml(watermark)}</div>` : ""}
    <div class="header">
        <div>
            <h1>${escapeHtml(title)}</h1>
            <p class="doc-number">${escapeHtml(documentNumber)}${revisionText}</p>
            <p class="doc-status">Status: ${escapeHtml(status)}</p>
        </div>
        <p class="print-date">Tanggal cetak: ${escapeHtml(printedAt)} WIB</p>
    </div>
    <div class="doc-meta">${meta}</div>
    ${intro ? `<p class="intro">${escapeHtml(intro)}</p>` : ""}
    ${[{ title: tableTitle, columns, rows }, ...sections].map(table).join("")}
    ${photos ? renderPhotos(photos) : ""}
    ${blocks.map(renderBlock).join("")}
    ${statement ? `<p class="statement">${escapeHtml(statement)}</p>` : ""}
    <div class="signature-area">${hasLongText ? `<p class="sig-document">Tanda tangan untuk ${escapeHtml(title)} ${escapeHtml(documentNumber)}</p>` : ""}${signatureBoxes}</div>
    ${footnote ? `<p class="footnote">${escapeHtml(footnote)}</p>` : ""}
    <script>
        window.addEventListener("load", () => {
            const images = Array.from(document.querySelectorAll(".photo img"));
            // A photo whose address the page cannot show has no image, so fewer images than photos is a missing photo too.
            const expected = Number(document.querySelector(".photo-grid")?.dataset.photos ?? 0);
            const missing = images.length < expected || images.some((image) => !image.complete || image.naturalWidth === 0);
            document.body.classList.remove("photo-pending");
            if (missing) {
                document.body.classList.add("photo-missing");
                return;
            }
            document.querySelector(".toolbar .primary")?.removeAttribute("disabled");
            setTimeout(() => window.print(), 200);
        });
    </script>
</body>
</html>`;
}
