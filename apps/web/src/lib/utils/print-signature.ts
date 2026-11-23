import type { ResponseSignOffDTO, SignOffApproverDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";

// Signature blocks of the WO signature prints (docs/modules/forecast/wo-signature/ui.md → Print).
// Grayscale only (DS-P01). Every name and note is escaped; an image `src` passes `safeSignatureSrc` (plan N8).

export const SIGNER_TITLE = "Dibuat Oleh";
export const APPROVER_TITLE = "Disetujui Oleh";
export const UNSIGNED_NOTE = "Belum ditandatangani";
export const STALE_NOTE = "Belum ditandatangani — isi berubah setelah ditandatangani";

export interface PrintSignatureBox {
    title: string;
    name: string | null;
    at: Date | null;
    imageUrl: string | null;
    note?: string;
}

const escapeHtml = (value: string): string =>
    value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const currentOrigin = (): string => (typeof window === "undefined" ? "" : window.location.origin);

/** Format a sign time in WIB: date and time for the signer, date only for an approver. */
export function formatSignatureDate(value: Date, withTime: boolean): string {
    return new Intl.DateTimeFormat("id-ID", {
        timeZone: "Asia/Jakarta",
        day: "2-digit",
        month: "short",
        year: "numeric",
        ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
    }).format(value);
}

/**
 * The absolute URL for an image `src`, or null. Only an `https:` URL or a URL of this origin passes;
 * `javascript:`, `data:`, `blob:`, and a cross-origin `http:` URL do not.
 */
export function safeSignatureSrc(url: string | null | undefined, origin: string = currentOrigin()): string | null {
    if (!url) return null;
    let parsed: URL;
    try {
        parsed = origin ? new URL(url, origin) : new URL(url);
    } catch {
        return null;
    }
    if (parsed.protocol === "https:") return parsed.href;
    // A `blob:` URL reports the origin of its creator, so the protocol must be checked as well.
    if (parsed.protocol === "http:" && origin && parsed.origin === origin) return parsed.href;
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
`;

/** Waits for `load` (images included), the fonts, and two frames before the print dialog (BR17). */
export const PAINTED_PRINT_TRIGGER =
    'window.addEventListener("load",()=>{const print=()=>requestAnimationFrame(()=>requestAnimationFrame(()=>window.print()));document.fonts?document.fonts.ready.then(print,print):print();});';

export function signerBox(view: ResponseSignOffDTO): PrintSignatureBox {
    if (view.status === "VALID") {
        return { title: SIGNER_TITLE, name: view.signer_name, at: view.signed_at, imageUrl: view.signature_url };
    }
    return { title: SIGNER_TITLE, name: null, at: null, imageUrl: null, note: view.status === "STALE" ? STALE_NOTE : UNSIGNED_NOTE };
}

export const approverBoxes = (approvers: SignOffApproverDTO[]): PrintSignatureBox[] =>
    approvers.map((approver) => ({ title: APPROVER_TITLE, name: approver.name, at: approver.approved_at, imageUrl: approver.signature_url }));

/** "Dibuat Oleh" first, then one "Disetujui Oleh" per approver. */
export const recommendationSignatureBoxes = (view: ResponseSignOffDTO): PrintSignatureBox[] => [signerBox(view), ...approverBoxes(view.approvers)];

const renderBox = (box: PrintSignatureBox, origin: string): string => {
    const src = safeSignatureSrc(box.imageUrl, origin);
    const image = src ? `<img class="sign-img" src="${escapeHtml(src)}" alt="">` : "";
    const withTime = box.title === SIGNER_TITLE;
    return `<div class="sign-cell"><p class="sign-title">${escapeHtml(box.title)}:</p><div class="sign-image">${image}</div><div class="sign-line"></div>`
        + (box.name ? `<p class="sign-name">${escapeHtml(box.name)}</p>` : "")
        + (box.at ? `<p class="sign-date">${escapeHtml(formatSignatureDate(box.at, withTime))}</p>` : "")
        + (box.note ? `<p class="sign-note">${escapeHtml(box.note)}</p>` : "")
        + `</div>`;
};

/** The signature grid, three boxes per row. Empty string for no box. Needs `SIGNATURE_BLOCK_CSS` in the document. */
export function renderSignatureBlock(boxes: PrintSignatureBox[], origin: string = currentOrigin()): string {
    if (boxes.length === 0) return "";
    return `<div class="sign-block">${boxes.map((box) => renderBox(box, origin)).join("")}</div>`;
}
