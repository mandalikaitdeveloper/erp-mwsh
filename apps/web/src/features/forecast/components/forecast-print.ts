import { forecastGroupTones } from "./forecast-group-colors";
import type { ResponseTableReportDTO } from "@erp/shared/report/report.schema";
import { ResponseForecastPrintReportSchema } from "@erp/shared/forecast/forecast.schema";
import type { PrintReportIdentity } from "@/lib/utils/print-report";
import { SIGNATURE_BLOCK_CSS, recommendationSignatureBoxes, renderSignatureBlock } from "@/lib/utils/print-signature";
import type { ResponseSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import type { ResponseRecommendationUnitDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { brand } from "@/lib/brand";
import { formatForecastModelLabel } from "../model-label";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { buildForecastReportColumns, isForecastReportColumnId } from "@erp/shared/forecast/forecast-report";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const number = (value: number | null | undefined): string => value == null ? "—" : new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 }).format(value);
const forecastNumber = (value: number | null | undefined): string => value == null ? "—" : new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(Math.round(value));
const needLabel = (value: number, action: "Produksi" | "Pembelian" = "Produksi"): string => value > 0 ? `${action} ${forecastNumber(value)}` : value < 0 ? `Sisa ${forecastNumber(Math.abs(value))}` : "0";
const needDifference = (periods: { month: number; year: number; base_forecast: number; final_forecast: number | null }[], currentStock: number, fallback: number): number => {
    const anchor = periods[0];
    return anchor ? (anchor.final_forecast ?? anchor.base_forecast) - currentStock : fallback;
};
/** The original RM engine table/print meaning: first-month forecast minus stock. */
export function formatRmEngineNeedPurchase(item: Pick<ResponseForecastRmDTO, "monthly_data" | "current_stock" | "need_produce">): string {
    return needLabel(needDifference(item.monthly_data, item.current_stock, item.need_produce), "Pembelian");
}
const needProduceLabel = (item: ResponseForecastDTO): string => {
    if (item.need_produce > 0) return `Produksi ${forecastNumber(item.need_produce)}`;
    const base = `Sisa ${forecastNumber(item.stock_surplus)}`;
    return item.stock_covered_until
        ? `${base} s/d ${MONTHS[item.stock_covered_until.month - 1]} ${item.stock_covered_until.year}`
        : base;
};
const escape = (value: unknown): string => String(value ?? "—").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const style = `

*{box-sizing:border-box}
html,body{margin:0;padding:0;background:#fff;color:#222;font-family:Poppins,ui-sans-serif,system-ui,sans-serif;font-size:12px}
body{padding:32px}
.header{display:flex;justify-content:space-between;align-items:flex-start;gap:24px;border-bottom:2px solid #222;padding-bottom:16px;margin-bottom:24px}
.header h1{font-size:20px;font-weight:700;margin:0 0 4px;text-transform:uppercase;letter-spacing:-.025em}
.muted{color:#555;font-size:10px;line-height:1.5}
.kpis{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 16px}
.kpi{border:1px solid #888;border-radius:4px;padding:5px 8px;min-width:115px}
.kpi b{display:block;font-size:12px}
.kpi span{font-size:8px;color:#555;text-transform:uppercase;font-weight:700}
table{width:100%;border-collapse:collapse;font-size:11px;border:1px solid #888}
th,td{border:1px solid #888;padding:7px 8px;vertical-align:middle}
th{background:#eee;color:#222;font-weight:900;font-size:10px;letter-spacing:.05em;text-transform:uppercase;text-align:center;white-space:normal}
td.num{text-align:right;font-variant-numeric:tabular-nums;font-weight:700}
td.name{text-align:left;font-weight:400;white-space:normal;overflow-wrap:anywhere}
td.name strong{font-weight:800}
tbody tr:nth-child(even){background:#f5f5f5}
.need-positive,.need-negative{font-weight:800}
.fg-report table{font-size:10px}
.rm-report table{font-size:11px;table-layout:auto;width:100%}
.fg-report th,.fg-report td,.rm-report th,.rm-report td{padding:6px 5px}
.fg-report th{font-size:9px;letter-spacing:0}
.rm-report th{font-size:10px;letter-spacing:0;padding:7px 5px;overflow-wrap:break-word}
.rm-report td{padding:6px 5px;overflow-wrap:break-word}
.rm-report .report-sheet{break-after:page;page-break-after:always}
.rm-report .report-sheet:last-child{break-after:auto;page-break-after:auto}
.fg-report td.name,.rm-report td.name{min-width:100px;max-width:160px}
.rm-report td.forecast{background:#fff;color:#19293b}
.rm-report td.forecast.in-horizon{background:#edf2f6}
.rm-report td.manual-override{font-weight:900;border-color:#8a5900}
.rm-report td.forecast.allocation-shortage{color:#c0392b;font-weight:900}
.rm-report th.sales,.rm-report td.sales{color:oklch(55.4% 0.046 257.417)}
.rm-report th.forecast{background:oklch(96.2% 0.018 272.314 / .35);color:oklch(45.7% 0.24 277.023)}
.rm-report th.safety,.rm-report td.safety{background:oklch(97.9% 0.021 166.113 / .45);color:oklch(50.8% 0.118 165.612)}
.rm-report th.reference,.rm-report td.reference{background:oklch(98.7% 0.022 95.277 / .45);color:oklch(55.5% 0.163 48.998)}
.rm-report th.quantity,.rm-report td.quantity{background:oklch(98% 0.016 73.684 / .45);color:oklch(55.3% 0.195 38.402);font-weight:900}
.rm-report th.stock,.rm-report td.stock{color:oklch(44.6% 0.043 257.281)}
.rm-report th.openpo,.rm-report td.openpo{background:oklch(96.9% 0.016 293.756 / .35);color:oklch(49.1% 0.27 292.581)}
.rm-report td.recommendation .need-positive{color:oklch(55.3% 0.195 38.402)}
.rm-report td.recommendation .need-negative{color:oklch(50.8% 0.118 165.612)}
.rm-report td.recommendation .need-zero{color:#555}
.rm-report td.rm-need-positive{color:#c0392b;background:rgba(192,57,43,.05);border-color:rgba(192,57,43,.2)}
.rm-report td.rm-need-negative{color:#167249;background:rgba(22,114,73,.05);border-color:rgba(22,114,73,.2)}
.rm-report td.rm-need-zero{color:#555;background:#eee}
/* General print follows Legacy's color cues at the user's request. */
.fg-report{color:oklch(20.8% 0.042 265.755)}
.fg-report table,.fg-report th,.fg-report td{border-color:oklch(86.9% 0.022 252.894)}
.fg-report th{background:oklch(96.8% 0.007 247.896);color:oklch(20.8% 0.042 265.755)}
.fg-report tbody tr:nth-child(even){background:oklch(98.4% 0.003 247.858 / .3)}
.fg-report td.name{color:oklch(27.9% 0.041 260.031)}
.fg-report td.name strong,.fg-report td.stock{color:oklch(44.6% 0.043 257.281)}
.fg-report td.code{color:oklch(44.6% 0.043 257.281)}
.fg-report th.sales,.fg-report th.stock{background:oklch(98.4% 0.003 247.858)}
.fg-report th.sales,.fg-report td.sales{color:oklch(55.4% 0.046 257.417)}
.fg-report th.forecast{background:oklch(96.2% 0.018 272.314 / .6)}
.fg-report td.forecast{background:oklch(96.2% 0.018 272.314 / .05);color:oklch(45.7% 0.24 277.023)}
.fg-report td.forecast.safety-window{background:oklch(97.9% 0.021 166.113 / .6)}
.fg-report th.total-forecast{background:oklch(96.9% 0.016 293.756 / .6)}
.fg-report td.total-forecast{color:oklch(49.1% 0.27 292.581)}
.fg-report th.demand{background:oklch(96.9% 0.015 12.422 / .6)}
.fg-report td.demand{color:oklch(51.4% 0.222 16.935)}
.fg-report th.safety{background:oklch(97.9% 0.021 166.113 / .6)}
.fg-report td.safety,.fg-report .need-negative{color:oklch(50.8% 0.118 165.612)}
.fg-report td.distribution{color:oklch(45.7% 0.24 277.023)}
.fg-report th.reference,.fg-report th.safety-percentage{background:oklch(98.7% 0.022 95.277 / .6)}
.fg-report th.reference,.fg-report td.reference,.fg-report td.safety-percentage{color:oklch(55.5% 0.163 48.998)}
.fg-report td.reference{background:oklch(98.7% 0.022 95.277 / .1)}
.fg-report th.need{background:oklch(98% 0.016 73.684 / .6)}
.fg-report .need-positive{color:oklch(55.3% 0.195 38.402)}
.row-number{width:26px}
.signature-area{display:flex;justify-content:space-between;gap:20px;margin-top:48px;break-inside:avoid;page-break-inside:avoid}
.sig-box{text-align:center;width:30%}
.sig-title{font-size:10px;font-weight:700;margin:0 0 56px;text-transform:uppercase;letter-spacing:.1em;color:#222;text-decoration:underline;text-underline-offset:4px}
.sig-line{border-top:1px solid #222;margin:0 auto 4px;width:90%}
.sig-role{font-size:8px;color:#555;font-weight:700;text-transform:uppercase}
.toolbar{display:flex;gap:8px;margin-bottom:16px}
.toolbar button{font-family:inherit;font-size:12px;font-weight:600;padding:6px 14px;border:1px solid #888;background:#fff;border-radius:4px;cursor:pointer}
.toolbar button.primary{background:#222;color:#fff;border-color:#222}
.print-exact{-webkit-print-color-adjust:exact;print-color-adjust:exact}
.forecast-model-label{display:block;margin-top:2px;color:#555;font-size:.9em;font-weight:400;line-height:1.2;white-space:normal;overflow-wrap:anywhere}
@media print{
@page{size:A4 landscape;margin:8mm}
body{padding:0;font-size:12px}
.toolbar{display:none!important}
.print-exact,table,th,td{-webkit-print-color-adjust:exact;print-color-adjust:exact}
thead{display:table-header-group}
tr{break-inside:avoid!important;page-break-inside:avoid!important}
}
.fg-report table td.grp-top-light{background:#fbf9f5}.fg-report table td.grp-top-strong{background:#f1e9de}.fg-report table td.grp-c0{background:#f6f8f9}.fg-report table td.grp-c1{background:#ecf0f3}.fg-report table td.grp-c2{background:#e0e9f0}.fg-report table td.grp-c3{background:#e2e9ee}.fg-report table td.grp-c4{background:#eff4f8}.fg-report table td.grp-c5{background:#d9e2e8}.fg-report table td.grp-boundary{border-top:3px solid #b8935a}.grp-edge{box-shadow:inset 3px 0 0 #b8935a}.forecast-group-rank{display:inline-block;margin-top:2px;padding:0 6px;border:1px solid #dfceb5;border-radius:999px;background:#f2ece1;color:#6b4f1f;font-size:.85em;font-weight:700}
`;
type CellPart = { value: string | number | null; bold?: boolean; modelLabel?: true; groupRank?: true };
export type PrintReportCell = { value?: string | number | null; className?: string; parts?: CellPart[] };
type Cell = PrintReportCell;
type PrintReportPage = { headers: Cell[]; rows: Cell[][] };
const renderCell = (cell: Cell): string => {
    const content = cell.parts
        ? cell.parts.map((part) => {
            const value = escape(part.value);
            if (part.groupRank) return `<span class="forecast-group-rank">${value}</span>`;
            if (part.modelLabel) return `<span class="forecast-model-label">${value}</span>`;
            return part.bold ? `<strong>${value}</strong>` : value;
        }).join("")
        : escape(cell.value);
    if (cell.className?.includes("need") || cell.className?.includes("recommendation")) {
        const raw = String(cell.value ?? "");
        const numeric = Number(raw.replace(/[^0-9,-]/g, "").replace(/\./g, "").replace(",", "."));
        const tone = raw.startsWith("Produksi") || raw.startsWith("Pembelian") || (cell.className.includes("recommendation") && numeric > 0) ? "need-positive" : raw.startsWith("Sisa") || (cell.className.includes("recommendation") && numeric <= 0) ? "need-negative" : "need-zero";
        return `<span class="${tone}">${content}</span>`;
    }
    return content;
};
const renderTable = (headers: Cell[], rows: Cell[][]): string => `<table class="print-exact"><thead><tr><th class="row-number">#</th>${headers.map((cell) => `<th class="${cell.className ?? ""}">${renderCell(cell)}</th>`).join("")}</tr></thead><tbody>${rows.map((row, index) => `<tr><td class="num ${row[0]?.className?.split(" ").filter(value => value.startsWith("grp-") && value !== "grp-edge").join(" ") ?? ""}">${index + 1}</td>${row.map((cell) => `<td class="${cell.className ?? ""}">${renderCell(cell)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
const delayedPrintTrigger = 'window.addEventListener("load",()=>setTimeout(()=>window.print(),200));';
// RM prints wait for the fonts and two frames, so a slow PC paints the report before the blocking print dialog.
const paintedPrintTrigger = 'window.addEventListener("load",()=>{const print=()=>requestAnimationFrame(()=>requestAnimationFrame(()=>window.print()));document.fonts?document.fonts.ready.then(print,print):print();});';
const defaultSignatureArea = (preparedBy?: PrintReportIdentity): string => `<div class="signature-area"><div class="sig-box"><p class="sig-title">Dibuat Oleh:</p><div class="sig-line"></div><span class="sig-role">${escape(preparedBy?.fullName ?? "Staff Produksi & Inventory")}</span>${preparedBy ? `<br><span class="sig-role">${escape(`${preparedBy.position} — ${preparedBy.division}`)}</span>` : ""}</div><div class="sig-box"><p class="sig-title">Diketahui Oleh:</p><div class="sig-line"></div><span class="sig-role">Kepala Bagian / Manager</span></div><div class="sig-box"><p class="sig-title">Disetujui Oleh:</p><div class="sig-line"></div><span class="sig-role">Direktur / CSCO</span></div></div>`;
const render = (title: string, subtitle: string, headers: Cell[], rows: Cell[][], kpis: string[], preparedBy?: PrintReportIdentity, materialReport = false, pages?: PrintReportPage[], signatureHtml?: string, emptyNote?: string): string => `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>${escape(title)}</title><style>${style}</style></head><body class="print-exact${(title === "Forecast FG" || title === "Forecast Others") ? " fg-report" : materialReport ? " rm-report" : ""}"><div class="toolbar"><button class="primary" onclick="window.print()">Print / Simpan PDF</button><button onclick="window.close()">Tutup</button></div><div class="header"><div><h1>${escape(title)}</h1><div class="muted">${escape(subtitle)}</div></div><div style="text-align:right"><b>Tanggal Cetak</b><br>${escape(new Intl.DateTimeFormat("id-ID", { dateStyle: "long", timeStyle: "short" }).format(new Date()))}<br><span class="muted">${escape(`${brand.name} - AUTO GENERATED`)}</span></div></div>${kpis.length > 0 ? `<div class="kpis">${kpis.map((kpi) => `<div class="kpi">${kpi}</div>`).join("")}</div>` : ""}${emptyNote ? `<div class="empty-note">${escape(emptyNote)}</div>` : pages ? pages.map((page) => `<section class="report-sheet">${renderTable(page.headers, page.rows)}</section>`).join("") : renderTable(headers, rows)}${signatureHtml ?? defaultSignatureArea(preparedBy)}<script>${materialReport ? paintedPrintTrigger : delayedPrintTrigger}</script></body></html>`;
/** Reuse Forecast FG document framing without opening a window or recomputing quantities. */
export function renderMaterialForecastPrint(
    title: string,
    subtitle: string,
    headers: Cell[],
    rows: Cell[][],
    preparedBy?: PrintReportIdentity,
): string {
    return render(title, subtitle, headers, rows, [], preparedBy, true);
}

export function renderMaterialForecastPrintPages(
    title: string,
    subtitle: string,
    pages: PrintReportPage[],
    preparedBy?: PrintReportIdentity,
): string {
    return render(title, subtitle, [], [], [], preparedBy, true, pages);
}

/** The read of a unit of the new flow (`GET unit`, flow RECOMMENDATION): the source of the three boxes of a Recommendation print (BR23). */
type NewFlowUnitRead = Extract<ResponseRecommendationUnitDTO, { flow: "RECOMMENDATION" }>;

/** What a Recommendation print builds its boxes from: the unit read of the new flow, or the sign-off view of a unit that finishes in the old flow (BR20). */
export type PrintSignOffSource = ResponseSignOffDTO | NewFlowUnitRead;

/** The note that takes the place of the table of a unit in the stage Kosong Terkonfirmasi (BR14, BR23). */
export const EMPTY_CONFIRMED_NOTE = "Rekomendasi kosong dikonfirmasi";

const isNewFlowUnit = (source: PrintSignOffSource): source is NewFlowUnitRead => "flow" in source;

/**
 * The sign-off view and the empty state of a print source. A unit of the new flow gives its level-1 signature as "Dibuat
 * Oleh" and its level-2 signature (or the empty confirmation) as "Diketahui Oleh"; the third box stays the fixed text with no signer.
 * A legacy view passes through unchanged, so a print of a legacy unit does not change.
 */
export function resolvePrintSignOff(source: PrintSignOffSource): { signOff: ResponseSignOffDTO; emptyConfirmed: boolean } {
    if (!isNewFlowUnit(source)) return { signOff: source, emptyConfirmed: false };
    const { maker, approver } = source;
    // A maker row whose content changed after the signature (`SIGN_OFF_STALE`) prints the stale note, never the old signer (BR7, BR23).
    const stale = source.blockers.some((blocker) => blocker.cause === "SIGN_OFF_STALE");
    return {
        emptyConfirmed: source.stage === "CONFIRMED_EMPTY",
        signOff: {
            status: maker ? (stale ? "STALE" : "VALID") : "UNSIGNED",
            fingerprint: source.fingerprint,
            signer_name: maker?.signer_name ?? null,
            signer_email: maker?.signer_email ?? null,
            signature_url: maker?.signature_url ?? null,
            signed_at: maker?.signed_at ?? null,
            approvers: [],
            stage: approver ? "DIRILIS" : maker ? "DIAJUKAN" : "DRAFT",
            approver_sign_off: approver ? { signer_name: approver.signer_name, signature_url: approver.signature_url, signed_at: approver.signed_at } : null,
            all_approved: source.stage === "APPROVED",
        },
    };
}

/** Recommendation uses Legacy's compact, continuous table instead of column sheets. */
/** With `signOff`, the signature area shows "Dibuat Oleh" (maker), "Diketahui Oleh" (approver sign-off, AC49), and "Disetujui Oleh" (fixed text). */
export function renderRecommendationPrint(title: string, headers: Cell[], rows: Cell[][], source?: PrintSignOffSource, partial = false): string {
    const resolved = source ? resolvePrintSignOff(source) : undefined;
    const signOff = resolved?.signOff;
    const compactStyle = `
body{padding:16px;font-size:10px;color:#0f172a}
.rm-report table{font-size:10px;line-height:1.15;border-color:#cbd5e1}
.rm-report th,.rm-report td{border-color:#cbd5e1;padding:1px;overflow-wrap:normal}
.rm-report th{background:#f8fafc;font-size:9px}
.rm-report td.num{text-align:center;font-weight:500}
.rm-report td.name{min-width:0;max-width:160px;font-size:9px;color:#64748b}
.rm-report td.name strong{display:block;font-size:11px;color:#0f172a}
.rm-report th.name{text-align:left}
.rm-report th.sales{background:#f1f5f9;color:#475569}
.rm-report th.forecast,.rm-report th.reference{background:#fffbeb;color:#b45309}
.rm-report td.forecast{color:#0f172a}
.rm-report td.forecast.in-horizon{background:#fffbeb;border-color:#fde68a}
.rm-report td.forecast.manual-override{background:#fff7ed;color:#c2410c;border-color:#fed7aa;font-weight:900}
.rm-report td.forecast.allocation-shortage{color:#dc2626}
.rm-report th.safety,.rm-report td.safety{background:#fff;color:#4f46e5}
.rm-report th.openpo,.rm-report td.openpo{background:#ecfdf5;color:#047857}
.rm-report td.quantity{font-weight:900}
.rm-report td.quantity.recommendation-positive{background:#fef2f2;color:#b91c1c}
.rm-report td.quantity.recommendation-enough{background:#ecfdf5;color:#059669}
.signature-area{margin-top:24px}.sig-role{font-size:9px;font-style:italic}
.empty-note{padding:32px 0;text-align:center;border:1px dashed #888;color:#555;font-size:12px}
@media screen{
.rm-report th,.rm-report td{padding:3px 2px}
.rm-report th,.rm-report td.num{white-space:nowrap}
.rm-report th.stock,.rm-report th.reference{white-space:normal;text-wrap:balance}
.rm-report .row-number{min-width:24px}
.rm-report td.name{width:160px}
}
@media print{
@page{size:A4 landscape;margin:10mm 5mm}
body{padding:0}
.rm-report .header{padding-bottom:8px;margin-bottom:12px}
.rm-report th,.rm-report td.num{font-family:Arial,sans-serif}
.rm-report th{font-weight:700;text-transform:none;text-wrap:balance;padding-block:3px}
}
`;
    const signatureHtml = signOff ? renderSignatureBlock(recommendationSignatureBoxes(signOff), undefined, partial) : undefined;
    const html = render(title, "Laporan Rekomendasi Pengadaan Material", headers, rows, [], undefined, true, undefined, signatureHtml, resolved?.emptyConfirmed ? EMPTY_CONFIRMED_NOTE : undefined)
        .replace("</style>", `${compactStyle}${signOff ? SIGNATURE_BLOCK_CSS : ""}</style>`);
    // The legacy captions of the default area only. A signed print writes its own boxes (printSignatureBoxes), already wrapped.
    if (signOff) return html;
    return html
        .replace("Staff Produksi &amp; Inventory", "( PPIC )")
        .replace("Kepala Bagian / Manager", "( Head Dept / Manager )")
        .replace("Direktur / CSCO", "( Direktur / CSCO )");
}

const openPrint = (html: string): boolean => { const win = window.open("", "_blank", "width=1400,height=900"); if (!win) return false; win.document.open(); win.document.write(html); win.document.close(); return true; };

type PrintForecastOptions = { preparedBy?: PrintReportIdentity; fgForecastActive?: boolean; safetyWindowMonths?: number; columnIds?: string[]; periods?: PrintPeriod[] };
type PrintPeriod = { month: number; year: number };

const orderedPeriods = (periods: PrintPeriod[]): PrintPeriod[] => {
    const unique = new Map(periods.map((period) => [`${period.year}|${period.month}`, period]));
    return [...unique.values()].sort((a, b) => a.year - b.year || a.month - b.month);
};
const periodLabel = (period: PrintPeriod): string => `${MONTHS[period.month - 1]} ${period.year}`;
const samePeriod = (a: PrintPeriod, b: PrintPeriod): boolean => a.year === b.year && a.month === b.month;
const identityCell = (item: ResponseForecastDTO): Cell => ({
    parts: [{ value: item.sku, bold: true }, { value: ` ${item.name}` }], className: "name",
});
const printForecastReport = (items: ResponseForecastDTO[], options: PrintForecastOptions, reportTitle: "Forecast FG" | "Forecast Others"): boolean => {
    if (items.length === 0) return false;
    const active = options.fgForecastActive !== false;
    const history = orderedPeriods(items.flatMap((item) => item.sales_history));
    const periods = orderedPeriods(items.flatMap((item) => item.monthly_data));
    const hasPercentage = items.some((item) => item.monthly_data.some((entry) => entry.model_used === "PERCENTAGE"));
    const percentageHeaders: Cell[] = hasPercentage && active
        ? [{ value: "% EDAR", className: "distribution" }, { value: "% ACUAN", className: "reference" }, { value: "% SAFETY", className: "safety-percentage" }]
        : [];
    const headers: Cell[] = [
        { value: "BARCODE / FG" }, ...percentageHeaders,
        ...history.map((period) => ({ value: `ACT ${periodLabel(period)}`, className: "sales" })),
        ...(active ? [
            ...periods.map((period) => ({ value: `FC ${periodLabel(period)}`, className: "forecast" })),
            { value: "TOTAL FORECAST", className: "total-forecast" }, { value: "SAFETY STOCK FC", className: "safety" },
            { value: "SS TOKO (PER BULAN)", className: "safety" }, { value: "SS GUDANG (PER BULAN)", className: "safety" },
            { value: "JML FC", className: "demand" },
            { value: "STOK FISIK", className: "stock" }, { value: "NEED PRODUCE", className: "need" },
        ] : [{ value: "MAPE" }]),
    ];
    const rows = items.map((item): Cell[] => {
        const percentage = item.monthly_data.some((entry) => entry.model_used === "PERCENTAGE");
        const identity: Cell[] = [identityCell(item), ...(hasPercentage && active ? [
            { value: percentage ? number(item.distribution_percentage) : "—", className: "num distribution" },
            { value: percentage ? number(item.reference_distribution_percentage) : "—", className: "num reference" },
            { value: percentage ? number(item.safety_percentage) : "—", className: "num safety-percentage" },
        ] : [])];
        const sales: Cell[] = history.map((period) => ({
            value: number(item.sales_history.find((entry) => samePeriod(entry, period))?.actual_sales), className: "num sales",
        }));
        if (!active) return [...identity, ...sales, { value: item.mape == null ? "—" : `${number(item.mape)}%`, className: "num" }];
        const forecast: Cell[] = periods.map((period, index) => {
            const entry = item.monthly_data.find((entry) => samePeriod(entry, period));
            const safetyHighlighted = options.safetyWindowMonths !== undefined && index < options.safetyWindowMonths;
            return { value: forecastNumber(entry?.final_forecast ?? entry?.base_forecast), className: `num forecast${safetyHighlighted ? " safety-window" : ""}` };
        });
        return [
            ...identity, ...sales, ...forecast,
            { value: forecastNumber(item.monthly_data.reduce((sum, entry) => sum + (entry.final_forecast ?? entry.base_forecast), 0)), className: "num total-forecast" },
            { value: forecastNumber(item.safety_stock), className: "num safety" },
            { value: forecastNumber(item.safety_stock_outlet), className: "num safety" },
            { value: forecastNumber(item.safety_stock_warehouse), className: "num safety" },
            { value: forecastNumber(item.total_demand), className: "num demand" },
            { value: number(item.current_stock), className: "num stock" },
            { value: needProduceLabel(item), className: "num need" },
        ];
    });
    const models = [...new Set(items.flatMap((item) => item.monthly_data.flatMap((entry) => entry.model_used ? [entry.model_used] : [])))];
    const subtitle = reportTitle === "Forecast Others"
        ? "Laporan manual forecast Finished Good Others"
        : active
        ? `Forecast Finished Goods · Model: ${models.join(", ") || "Belum dihitung"}. Need Produce = Maks(0, gross M1 − stok); sisa stok dialokasikan lagi mulai M1.`
        : "Forecast nonaktif · Histori penjualan dan evaluasi MAPE";
    if (options.columnIds !== undefined) {
        const requestedColumns = options.columnIds.filter(isForecastReportColumnId);
        const columns = buildForecastReportColumns(items, requestedColumns, options.periods);
        const selectedHeaders: Cell[] = columns.map((column) => ({ value: column.label, className: column.tone }));
        const selectedRows: Cell[][] = items.map((item) => columns.map((column) => {
            const raw = column.value(item);
            const safetyHighlighted = column.periodIndex !== undefined && options.safetyWindowMonths !== undefined && column.periodIndex < options.safetyWindowMonths;
            const value = column.tone === "need" ? needProduceLabel(item)
                : typeof raw === "number" ? (["percentage", "safety-percentage", "distribution", "reference"].includes(column.tone) ? `${number(raw)}%`
                    : ["forecast", "total-forecast", "safety", "demand"].includes(column.tone) ? forecastNumber(raw) : number(raw))
                : raw;
            return {
                value,
                className: `${column.tone === "name" || column.tone === "code" ? "" : "num "}${column.tone}${safetyHighlighted ? " safety-window" : ""}`,
                ...(column.tone === "code" ? { parts: [{ value: raw, bold: true }] } : {}),
            };
        }));
        return openPrint(render(reportTitle, subtitle, selectedHeaders, selectedRows, [], options.preparedBy));
    }
    return openPrint(render(reportTitle, subtitle, headers, rows, [], options.preparedBy));
};

export const printForecast = (items: ResponseForecastDTO[], options: PrintForecastOptions = {}): boolean =>
    printForecastReport(items, options, "Forecast FG");

export const printForecastRm = (items: ResponseForecastRmDTO[]): boolean => {
    if (items.length === 0) return false;
    const history = items[0]?.sales_history ?? [];
    const periods = items[0]?.monthly_data ?? [];
    const headers: Cell[] = [{ value: "BARCODE / RM" }, ...history.map((p) => ({ value: `${MONTHS[p.month - 1]} ${p.year}`, className: "sales" })), ...periods.map((p) => ({ value: `${MONTHS[p.month - 1]} ${p.year}`, className: "forecast" })), { value: "TOTAL FORECAST", className: "forecast" }, { value: "SAFETY STOCK", className: "safety" }, { value: "CURRENT STOCK", className: "stock" }, { value: "OPEN PO", className: "openpo" }, { value: "NEED PURCHASE", className: "recommendation" }, { value: "STATUS", className: "status-finalized" }];
    const rows = items.map((item) => { const itemPeriods = item.monthly_data; const total = itemPeriods.reduce((sum, p) => sum + (p.final_forecast ?? p.base_forecast), 0); const need = needDifference(itemPeriods, item.current_stock, item.need_produce); return [{ parts: [{ value: item.sku, bold: true }, { value: ` ${item.name}` }], className: "name" }, ...history.map((p) => ({ value: number(item.sales_history.find((h) => h.month === p.month && h.year === p.year)?.actual_sales), className: "num sales" })), ...periods.map((p) => ({ value: forecastNumber(itemPeriods.find((value) => value.month === p.month && value.year === p.year)?.final_forecast ?? itemPeriods.find((value) => value.month === p.month && value.year === p.year)?.base_forecast), className: "num forecast" })), { value: forecastNumber(total), className: "num forecast" }, { value: forecastNumber(item.effective_safety_stock), className: "num safety" }, { value: number(item.current_stock), className: "num stock" }, { value: number(item.open_po_quantity), className: "num openpo" }, { value: needLabel(need, "Pembelian"), className: "num recommendation" }, { value: item.monthly_data[0]?.status ?? "—", className: `status-${(item.monthly_data[0]?.status ?? "draft").toLowerCase()}` }]; });
    return openPrint(render("Forecast RM", "Laporan hasil perhitungan forecast Raw Material dan Open PO", headers, rows, [`<b>${items.length}</b><span>RM</span>`, `<b>${number(items.reduce((sum, item) => sum + needDifference(item.monthly_data, item.current_stock, item.need_produce), 0))}</b><span>Total Selisih M1</span>`, `<b>${number(items.reduce((sum, item) => sum + item.open_po_quantity, 0))}</b><span>Total Open PO</span>`]));
};

export const printForecastOthers = (items: ResponseForecastDTO[], options: PrintForecastOptions = {}): boolean =>
    printForecastReport(items, {
        ...options,
        columnIds: options.columnIds ?? [
            "fg_code", "fg_name", "sales-history", "forecast-values", "safety_percentage",
            "total_forecast", "safety_stock", "total_demand", "current_stock", "need_produce",
        ],
    }, "Forecast Others");

export const downloadCsv = (blob: Blob, filename: string): void => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    window.setTimeout(() => {
        link.remove();
        URL.revokeObjectURL(url);
    }, 0);
};

/** Render validated server cells through the existing FG/Others document. */
export function renderForecastTableReport(input: ResponseTableReportDTO, preparedBy?: PrintReportIdentity): string {
    const report = ResponseForecastPrintReportSchema.parse(input);
    const tones: Record<string, string> = { fg_code: "code", fg_name: "name", distribution_percentage: "distribution", reference_distribution_percentage: "reference", safety_percentage: "safety-percentage", add_ss_ratio: "safety-percentage", safety_stock_ratio: "safety-percentage", total_forecast: "total-forecast", safety_stock: "safety", safety_stock_outlet: "safety", total_demand: "demand", current_stock: "stock", need_produce: "need", mape: "percentage" };
    const tone = (key: string): string => {
        if (key.startsWith("sales-history:")) return "sales";
        if (key.startsWith("forecast-values:")) {
            const index = report.periods.findIndex(period => key === `forecast-values:${period.year}:${period.month}`);
            return `forecast${index >= 0 && report.safety_window_months !== undefined && index < report.safety_window_months ? " safety-window" : ""}`;
        }
        return tones[key] ?? "";
    };
    const columns = report.columns.filter(column => !["model_used", "forecast_group_id", "forecast_group_name", "forecast_group_rank"].includes(column.key));
    const groupTones = forecastGroupTones(report.rows.map(row => ({ groupId: typeof row.forecast_group_id === "string" ? row.forecast_group_id : null, rank: typeof row.forecast_group_rank === "number" ? row.forecast_group_rank : null })));
    const headers = columns.map(column => ({ value: column.label, className: tone(column.key) }));
    const rows = report.rows.map((row, rowIndex) => columns.map((column, columnIndex): Cell => {
        const group = groupTones[rowIndex]!;
        const groupClass = [group.tone ? `grp-${group.tone.replace("cycle-", "c")}` : "", group.boundary ? "grp-boundary" : "", group.topEdge && columnIndex === 0 ? "grp-edge" : ""].filter(Boolean).join(" ");
        const raw = row[column.key];
        const value = typeof raw === "number" ? (column.key === "need_produce" ? needLabel(raw) : column.key === "mape" || column.key.endsWith("percentage") || column.key.endsWith("ratio") ? `${number(raw)}%` : ["forecast", "total-forecast", "safety", "demand"].includes(tone(column.key).split(" ")[0]) ? forecastNumber(raw) : number(raw)) : typeof raw === "boolean" ? raw ? "Ya" : "Tidak" : raw ?? "—";
        const model = column.key === "fg_name" ? formatForecastModelLabel(row.model_used) : null;
        if (column.key === "fg_name" && (model || group.topEdge)) {
            const parts: CellPart[] = [{ value }];
            if (model) parts.push({ value: model, modelLabel: true });
            if (group.topEdge) parts.push({ value: `#${row.forecast_group_rank} ${row.forecast_group_name ?? ""}`, groupRank: true });
            return { className: `name ${groupClass}`, parts };
        }
        return { value, className: `${groupClass} ${column.key === "fg_name" || column.key === "fg_code" ? "" : "num "}${tone(column.key)}` };
    }));
    const subtitle = `${report.export_mode === "PURE" ? "Pure Forecast" : "Forecast sesuai tampilan"}${report.periods.length ? ` · ${report.periods.map(period => `${MONTHS[period.month - 1]} ${period.year}`).join(" – ")}` : ""}`;
    return render(report.title, subtitle, headers, rows, [], preparedBy);
}
