import type { ApproverSignOffDTO, ResponseSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { brand } from "@/lib/brand";

// Signature blocks of the WO signature prints (docs/modules/forecast/wo-signature/ui.md → Print).
// Grayscale only (DS-P01). Every name and note is escaped; an image `src` passes `safeSignatureSrc` (plan N8).

export const SIGNER_TITLE = "Dibuat Oleh";
export const PARTIAL_PRINT_NOTE = "Tanda tangan berlaku untuk seluruh Rekomendasi, bukan hanya baris yang dicetak.";
export const APPROVER_TITLE = "Disetujui Oleh";
export const ACKNOWLEDGER_TITLE = "Diketahui Oleh";
// The role captions of the old blank form.
export const ACKNOWLEDGER_CAPTION = "( Head Dept / Manager )";
export const DIRECTOR_CAPTION = "( Direktur / CSCO )";
// The captions of a finished legacy unit in the purchase estimate print (BR7): wet signatures of PPIC and Manager SC.
export const PPIC_CAPTION = "( PPIC )";
export const MANAGER_SC_CAPTION = "( Manager SC )";
export const UNSIGNED_NOTE = "Belum ditandatangani";
export const STALE_NOTE = "Belum ditandatangani — isi berubah setelah ditandatangani";

export interface PrintSignatureBox {
    title: string;
    name: string | null;
    at: Date | null;
    imageUrl: string | null;
    note?: string;
}

export const escapeHtml = (value: string): string =>
    value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const currentOrigin = (): string => (typeof window === "undefined" ? "" : window.location.origin);

/** Format a sign time in WIB: date, and the hour when `withTime` (both signed boxes, BR15). */
export function formatSignatureDate(value: Date, withTime: boolean): string {
    return new Intl.DateTimeFormat("id-ID", {
        timeZone: "Asia/Jakarta",
        day: "2-digit",
        month: "short",
        year: "numeric",
        ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
    }).format(value);
}

/** "November 2026": the month of a sign-off unit in its dialog titles. */
export function formatSignOffPeriod(month: number, year: number): string {
    return new Intl.DateTimeFormat("id-ID", { timeZone: "UTC", month: "long", year: "numeric" }).format(new Date(Date.UTC(year, month - 1, 1)));
}

/**
 * The absolute URL for an image `src`, or null. The single place of the image source rule (FS03):
 * an `https:` URL always passes; an `http:` URL passes only when the page itself is served over `http:`
 * (`origin` is the page origin; local development uses MinIO over plain http), never on an `https:` page (no mixed content).
 * `javascript:`, `data:`, `blob:`, other schemes, a relative URL without an origin, and an unparsable URL do not pass.
 */
export function safeSignatureSrc(url: string | null | undefined, origin: string = currentOrigin()): string | null {
    if (!url) return null;
    let parsed: URL;
    let pageProtocol = "";
    try {
        parsed = origin ? new URL(url, origin) : new URL(url);
        pageProtocol = origin ? new URL(origin).protocol : "";
    } catch {
        return null;
    }
    if (parsed.protocol === "https:") return parsed.href;
    if (parsed.protocol === "http:" && pageProtocol === "http:") return parsed.href;
    return null;
}

export const SIGNATURE_BLOCK_CSS = `
.sign-block{display:grid;grid-template-columns:repeat(3,1fr);gap:16px 24px;margin-top:32px;break-inside:avoid;page-break-inside:avoid}
.sign-cell{text-align:center;break-inside:avoid;page-break-inside:avoid}
.sign-title{margin:0 0 6px;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.1em;color:#222;text-decoration:underline;text-underline-offset:4px}
.sign-image{display:flex;align-items:flex-end;justify-content:center;height:48px;margin-bottom:4px}
.sign-img{max-height:48px;max-width:100%;object-fit:contain}
.sign-line{border-top:1px solid #222;margin:0 auto 4px;width:90%}
.sign-name{margin:0;font-size:10px;font-weight:700;color:#222}
.sign-date{margin:0;font-size:9px;color:#555}
.sign-note{margin:0;font-size:9px;font-style:italic;color:#555}
.sign-partial{margin:12px 0 0;font-size:9px;font-style:italic;color:#555;break-inside:avoid;page-break-inside:avoid}
`;

/** Waits for `load` (images included), the fonts, and two frames before the print dialog (BR17). */
export const PAINTED_PRINT_TRIGGER =
    'window.addEventListener("load",()=>{const print=()=>requestAnimationFrame(()=>requestAnimationFrame(()=>window.print()));document.fonts?document.fonts.ready.then(print,print):print();});';

/** The sign-off fields that the "Dibuat Oleh" box needs: the view of a unit, or the summary of the candidates main group (BR20). */
export type SignerSource = Pick<ResponseSignOffDTO, "status" | "signer_name" | "signature_url" | "signed_at">;

export function signerBox(view: SignerSource): PrintSignatureBox {
    if (view.status === "VALID") {
        return { title: SIGNER_TITLE, name: view.signer_name, at: view.signed_at, imageUrl: view.signature_url };
    }
    return { title: SIGNER_TITLE, name: null, at: null, imageUrl: null, note: view.status === "STALE" ? STALE_NOTE : UNSIGNED_NOTE };
}

/** "Diketahui Oleh": the approver sign-off of the unit (BR15, BR26), or the role caption without a name (BR30: a unit without signatures keeps it). */
export const acknowledgerBox = (approverSignOff: ApproverSignOffDTO | null): PrintSignatureBox =>
    approverSignOff
        ? { title: ACKNOWLEDGER_TITLE, name: approverSignOff.signer_name, at: approverSignOff.signed_at, imageUrl: approverSignOff.signature_url }
        : { title: ACKNOWLEDGER_TITLE, name: null, at: null, imageUrl: null, note: ACKNOWLEDGER_CAPTION };

/** "Disetujui Oleh": always the fixed text of a wet signature, no name and no image. */
export const directorBox = (): PrintSignatureBox => ({ title: APPROVER_TITLE, name: null, at: null, imageUrl: null, note: DIRECTOR_CAPTION });

/**
 * The box list of every print of the WO signature feature: exactly three boxes in one row. "Dibuat Oleh" is the maker,
 * "Diketahui Oleh" is the approver sign-off of the unit, "Disetujui Oleh" is the fixed text "( Direktur / CSCO )".
 */
export const printSignatureBoxes = (maker: PrintSignatureBox, approverSignOff: ApproverSignOffDTO | null): PrintSignatureBox[] => [
    maker,
    acknowledgerBox(approverSignOff),
    directorBox(),
];

/** A finished legacy unit (purchase estimate BR7): two empty boxes with the role captions for wet signatures, then the fixed director box. */
export const legacyFinishedSignatureBoxes = (): PrintSignatureBox[] => [
    { title: SIGNER_TITLE, name: null, at: null, imageUrl: null, note: PPIC_CAPTION },
    { title: ACKNOWLEDGER_TITLE, name: null, at: null, imageUrl: null, note: MANAGER_SC_CAPTION },
    directorBox(),
];

/** The Recommendation prints (RM, Prodev, Discontinue): "Dibuat Oleh" holds the sign-off. */
export const recommendationSignatureBoxes = (view: ResponseSignOffDTO): PrintSignatureBox[] => printSignatureBoxes(signerBox(view), view.approver_sign_off);

const renderBox = (box: PrintSignatureBox, origin: string): string => {
    const src = safeSignatureSrc(box.imageUrl, origin);
    const image = src ? `<img class="sign-img" src="${escapeHtml(src)}" alt="">` : "";
    const withTime = box.title === SIGNER_TITLE || box.title === ACKNOWLEDGER_TITLE;
    return `<div class="sign-cell"><p class="sign-title">${escapeHtml(box.title)}:</p><div class="sign-image">${image}</div><div class="sign-line"></div>`
        + (box.name ? `<p class="sign-name">${escapeHtml(box.name)}</p>` : "")
        + (box.at ? `<p class="sign-date">${escapeHtml(formatSignatureDate(box.at, withTime))}</p>` : "")
        + (box.note ? `<p class="sign-note">${escapeHtml(box.note)}</p>` : "")
        + `</div>`;
};

/**
 * The signature grid, three boxes per row. Empty string for no box. Needs `SIGNATURE_BLOCK_CSS` in the document.
 * `partial`: the table holds only part of the unit (a selection, one page, a filter), so a line says the signature covers the whole.
 */
export function renderSignatureBlock(boxes: PrintSignatureBox[], origin: string = currentOrigin(), partial = false): string {
    if (boxes.length === 0) return "";
    return `<div class="sign-block">${boxes.map((box) => renderBox(box, origin)).join("")}</div>`
        + (partial ? `<p class="sign-partial">${escapeHtml(PARTIAL_PRINT_NOTE)}</p>` : "");
}

export interface SignedTablePrintColumn {
    label: string;
    align?: "left" | "right";
}

export interface SignedTablePrintOptions {
    title: string;
    subtitle: string;
    /** For example "November 2026". */
    period: string;
    columns: SignedTablePrintColumn[];
    /** Cells as formatted text; each is escaped here. */
    rows: string[][];
    emptyText: string;
    signOff: ResponseSignOffDTO;
    /** The table holds only part of the unit: the signature area adds the partial note. */
    partial?: boolean;
}

const SIGNED_TABLE_CSS = `
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:#fff;color:#222;font-family:Poppins,ui-sans-serif,system-ui,sans-serif;font-size:11px}
body{padding:24px}
.header{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:16px;padding-bottom:12px;border-bottom:2px solid #222}
.header h1{margin:0 0 4px;font-size:18px;text-transform:uppercase}
.header p{margin:0;font-size:10px;color:#555}
table{width:100%;border-collapse:collapse;border:1px solid #888}
th{background:#eee;text-align:left;font-size:9px;text-transform:uppercase;letter-spacing:.05em;padding:5px 7px;border:1px solid #888}
td{padding:4px 7px;border:1px solid #aaa;vertical-align:top}
tbody tr:nth-child(even) td{background:#f6f6f6}
.right{text-align:right;font-variant-numeric:tabular-nums}
.empty{padding:32px 0;text-align:center;border:1px dashed #888;color:#555}
.toolbar{display:flex;gap:8px;margin-bottom:16px}
.toolbar button{font-family:inherit;font-size:12px;font-weight:600;padding:6px 14px;border:1px solid #888;background:#fff;border-radius:4px;cursor:pointer}
.toolbar button.primary{background:#222;color:#fff;border-color:#222}
@media print{
@page{size:A4 landscape;margin:10mm}
body{padding:0}
.toolbar{display:none!important}
thead{display:table-header-group}
tr{break-inside:avoid;page-break-inside:avoid}
table,th,td{-webkit-print-color-adjust:exact;print-color-adjust:exact}
}
`;

/**
 * A full print document for a Recommendation table (Discontinue, Prodev): header, table, and the signature
 * block of the sign-off view. It prints after `load`, so the signature images are in the print (BR17).
 */
export function renderSignedTablePrintHtml(options: SignedTablePrintOptions, origin: string = currentOrigin()): string {
    const { title, subtitle, period, columns, rows, emptyText, signOff, partial } = options;
    const head = columns.map((column) => `<th${column.align === "right" ? ' class="right"' : ""}>${escapeHtml(column.label)}</th>`).join("");
    const body = rows
        .map((row, index) => `<tr><td class="right">${index + 1}</td>${row.map((cell, i) => `<td${columns[i]?.align === "right" ? ' class="right"' : ""}>${escapeHtml(cell)}</td>`).join("")}</tr>`)
        .join("");
    const table = rows.length === 0
        ? `<div class="empty">${escapeHtml(emptyText)}</div>`
        : `<table><thead><tr><th style="width:32px">#</th>${head}</tr></thead><tbody>${body}</tbody></table>`;
    const printed = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "long", timeStyle: "short" }).format(new Date());
    return `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>${escapeHtml(title)} - ${escapeHtml(brand.name)}</title><style>${SIGNED_TABLE_CSS}${SIGNATURE_BLOCK_CSS}</style></head><body>`
        + `<div class="toolbar"><button class="primary" onclick="window.print()">Cetak / Simpan PDF</button><button onclick="window.close()">Tutup</button></div>`
        + `<div class="header"><div><h1>${escapeHtml(title)}</h1><p>${escapeHtml(subtitle)}</p><p><b>Periode: ${escapeHtml(period)}</b></p></div>`
        + `<div style="text-align:right"><p><b>Tanggal Cetak: ${escapeHtml(printed)}</b></p><p>${escapeHtml(brand.name)} - AUTO GENERATED</p></div></div>`
        + `${table}${renderSignatureBlock(recommendationSignatureBoxes(signOff), origin, partial)}<script>${PAINTED_PRINT_TRIGGER}</script></body></html>`;
}
