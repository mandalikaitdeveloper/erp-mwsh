import type {
    ResponseRecommendationPurchaseEstimateDTO,
    ResponseRecommendationPurchaseEstimateRateDTO,
    ResponseRecommendationPurchaseEstimateRowDTO,
    ResponseRecommendationPurchaseEstimateTotalsDTO,
} from "@erp/shared/forecast/recommendation/recommendation.schema";
import { SupplierCurrencyEnumSchema, type SupplierCurrencyDTO } from "@erp/shared";
import { APPROVAL_STAGE_LABELS } from "@/components/signature/unit-stage";
import { brand } from "@/lib/brand";
import { formatIdr } from "@/lib/utils";
import { printHtmlInHost } from "@/lib/utils/print-host";
import type { PrintReportIdentity } from "@/lib/utils/print-report";
import {
    PAINTED_PRINT_TRIGGER,
    SIGNATURE_BLOCK_CSS,
    STALE_NOTE,
    UNSIGNED_NOTE,
    escapeHtml,
    formatSignOffPeriod,
    legacyFinishedSignatureBoxes,
    printSignatureBoxes,
    renderSignatureBlock,
    type PrintSignatureBox,
    SIGNER_TITLE,
} from "@/lib/utils/print-signature";
import {
    ALL_PURCHASE_ESTIMATE_COLUMN_KEYS,
    PURCHASE_ESTIMATE_COLUMNS,
    type PurchaseEstimateColumn,
    type PurchaseEstimateColumnKey,
} from "./purchase-estimate.csv";
import { formatEstimateAmount, formatEstimateUnitPrice } from "./purchase-estimate.format";

// The print of the purchase estimate is built in the browser from the one read (ui.md U12, BR6, BR7). It formats the server
// amounts and computes no sum (FD09). Every value goes through `escapeHtml`, numbers too (FS03, L595). Grayscale only (DS-P01).

/** ui.md U13: the price basis of the estimate, on the page and in the print. */
export const PURCHASE_ESTIMATE_NOTE = "Estimasi dari harga supplier utama di master supplier. Harga dan kurs PO dapat berbeda.";
export const NO_PRICE_TEXT = "Belum ada harga";
const EMPTY_CELL = "-";

type TotalsCounts = Pick<ResponseRecommendationPurchaseEstimateTotalsDTO, "priced_count" | "unpriced_count">;

/** BR5: a total that skips a row without a price is the subtotal of the priced rows. */
export const purchaseEstimateTotalTitle = (totals: Pick<ResponseRecommendationPurchaseEstimateTotalsDTO, "unpriced_count">): string =>
    totals.unpriced_count > 0 ? "Subtotal Estimasi" : "Grand Total Estimasi";

export const purchaseEstimateTotalCounts = (totals: TotalsCounts): string =>
    `${totals.priced_count} WO dihitung, ${totals.unpriced_count} WO tanpa harga tidak dihitung`;

export const purchaseEstimateMissingRateText = (currencies: readonly string[]): string => `Kurs ${currencies.join(", ")} belum tersedia`;

/** "kurs terkunci 05/01/2027" or "kurs live 05/01/2027 (stale)": the source of one rate (BR5, AC8). */
export const formatEstimateRateLabel = (rate: Pick<ResponseRecommendationPurchaseEstimateRateDTO, "source" | "fetched_at" | "stale">): string =>
    `${rate.source === "SNAPSHOT" ? "kurs terkunci" : "kurs live"} ${rate.fetched_at.toLocaleDateString("id-ID")}${rate.stale ? " (stale)" : ""}`;

export const asCurrency = (currency: string | null): SupplierCurrencyDTO | null => {
    const parsed = SupplierCurrencyEnumSchema.safeParse(currency);
    return parsed.success ? parsed.data : null;
};

/** An amount with its currency; the page and the print share it. */
export const money = (amount: number, currency: string): string => {
    const known = asCurrency(currency);
    return known ? formatEstimateAmount(amount, known) : `${amount.toLocaleString("id-ID", { maximumFractionDigits: 2 })} ${currency}`;
};

export const formatQty = (value: number): string => value.toLocaleString("id-ID", { maximumFractionDigits: 2 });

const cell = (value: string, numeric: boolean, sub = ""): string =>
    `<td${numeric ? ' class="num"' : ""}>${escapeHtml(value)}${sub ? `<span class="sub">${escapeHtml(sub)}</span>` : ""}</td>`;

function rowCell(row: ResponseRecommendationPurchaseEstimateRowDTO, column: PurchaseEstimateColumn): string {
    const { key, numeric } = column;
    switch (key) {
        case "sku":
            return `<td class="mono"><strong>${escapeHtml(row.sku)}</strong></td>`;
        case "name":
            return cell(row.name, false);
        case "supplier_name":
            return row.supplier_name === null ? cell(NO_PRICE_TEXT, false) : cell(row.supplier_name, false);
        case "quantity":
            return cell(`${formatQty(row.quantity)} ${row.unit_name}`, numeric);
        case "allocated_qty":
            return cell(formatQty(row.allocated_qty), numeric);
        case "remaining_qty":
            return cell(formatQty(row.remaining_qty), numeric);
        case "min_buy":
            return cell(row.min_buy === null ? EMPTY_CELL : formatQty(row.min_buy), numeric);
        case "unit_price": {
            const currency = asCurrency(row.currency);
            return cell(row.unit_price === null || currency === null ? EMPTY_CELL : formatEstimateUnitPrice(row.unit_price, currency), numeric);
        }
        case "estimate":
            return cell(row.estimate === null || row.currency === null ? EMPTY_CELL : money(row.estimate, row.currency), numeric);
        case "idr_value": {
            if (row.idr_value === null) return cell(EMPTY_CELL, numeric);
            const label = row.rate && row.currency && row.currency !== "IDR" ? `1 ${row.currency} = ${formatIdr(row.rate.value)} · ${formatEstimateRateLabel(row.rate)}` : "";
            return cell(formatIdr(row.idr_value), numeric, label);
        }
    }
}

/** The three boxes (BR6, BR7): a legacy unit prints wet-signature boxes; a new-flow unit prints the active sign-offs. */
export function purchaseEstimateSignatureBoxes(data: Pick<ResponseRecommendationPurchaseEstimateDTO, "flow" | "maker" | "approver" | "maker_stale">): PrintSignatureBox[] {
    if (data.flow === "LEGACY") return legacyFinishedSignatureBoxes();
    const { maker } = data;
    const makerBox: PrintSignatureBox = data.maker_stale || maker === null
        ? { title: SIGNER_TITLE, name: null, at: null, imageUrl: null, note: data.maker_stale ? STALE_NOTE : UNSIGNED_NOTE }
        : { title: SIGNER_TITLE, name: maker.signer_name, at: maker.signed_at, imageUrl: maker.signature_url };
    return printSignatureBoxes(makerBox, data.approver);
}

function totalBlock(totals: ResponseRecommendationPurchaseEstimateTotalsDTO): string {
    const lines = totals.by_currency
        .map((bucket) => `<div class="total-line"><span class="total-key">Total ${escapeHtml(bucket.currency)}</span><span class="total-val">${escapeHtml(money(bucket.amount, bucket.currency))}</span></div>`)
        .join("");
    const hasForeign = totals.by_currency.some((bucket) => bucket.currency !== "IDR");
    const idr = !hasForeign
        ? ""
        : totals.idr_total !== null
            ? `<div class="total-line total-idr">${escapeHtml(`Setara IDR ≈ ${formatIdr(totals.idr_total)}`)}</div>`
            : `<div class="total-note">${escapeHtml(purchaseEstimateMissingRateText(totals.missing_rate_currencies))}</div>`;
    const rates = totals.rate_sources
        .map((rate) => `<div class="total-note">${escapeHtml(`${rate.currency} 1 = ${formatIdr(rate.value)} · ${formatEstimateRateLabel(rate)}`)}</div>`)
        .join("");
    return `<div class="total-block"><p class="total-title">${escapeHtml(purchaseEstimateTotalTitle(totals))}</p>`
        + `<p class="total-counts">${escapeHtml(purchaseEstimateTotalCounts(totals))}</p>${lines}${idr}${rates}`
        + `<div class="total-note">${escapeHtml(PURCHASE_ESTIMATE_NOTE)}</div></div>`;
}

const PURCHASE_ESTIMATE_PRINT_CSS = `
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:#fff;color:#222;font-family:Poppins,ui-sans-serif,system-ui,sans-serif;font-size:11px}
body{padding:24px}
.header{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:16px;padding-bottom:12px;border-bottom:2px solid #222}
.header h1{margin:0 0 4px;font-size:18px;text-transform:uppercase}
.header p{margin:0 0 2px;font-size:10px;color:#555}
.header .strong{font-size:11px;font-weight:700;color:#222}
table{width:100%;border-collapse:collapse;border:1px solid #888}
th{background:#eee;text-align:left;font-size:9px;text-transform:uppercase;letter-spacing:.05em;padding:5px 7px;border:1px solid #888}
td{padding:4px 7px;border:1px solid #aaa;vertical-align:top}
tbody tr:nth-child(even) td{background:#f6f6f6}
th.num,td.num{text-align:right;font-variant-numeric:tabular-nums}
.mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
.sub{display:block;font-size:9px;color:#555;font-weight:400}
.empty{padding:32px 0;text-align:center;border:1px dashed #888;color:#555}
.total-block{margin:16px 0 0 auto;width:360px;padding:8px 12px;border:1px solid #222;break-inside:avoid;page-break-inside:avoid}
.total-title{margin:0;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.08em}
.total-counts{margin:0 0 6px;font-size:9px;color:#555}
.total-line{display:flex;justify-content:space-between;gap:16px;font-size:11px;font-weight:700;font-variant-numeric:tabular-nums}
.total-key{font-size:9px;text-transform:uppercase;letter-spacing:.08em;align-self:center}
.total-idr{margin-top:4px;padding-top:4px;border-top:1px solid #888}
.total-note{margin-top:3px;font-size:9px;color:#555}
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

export interface PurchaseEstimatePrintOptions {
    /** The account that prints (the header shows its name, position, and division). */
    preparedBy?: PrintReportIdentity;
    /** The page origin for the signature image rule (`safeSignatureSrc`). */
    origin?: string;
    /** The visible columns in display order; default all. */
    visibleKeys?: readonly PurchaseEstimateColumnKey[];
}

const unitLabel = (data: ResponseRecommendationPurchaseEstimateDTO): string => {
    const { kind, key, month, year } = data.unit;
    const option = data.unit_options.find((item) => item.unit.kind === kind && item.unit.key === key);
    return `${option?.label ?? key} · ${formatSignOffPeriod(month, year)}`;
};

export function renderPurchaseEstimatePrintHtml(data: ResponseRecommendationPurchaseEstimateDTO, options: PurchaseEstimatePrintOptions = {}): string {
    const { preparedBy, origin, visibleKeys = ALL_PURCHASE_ESTIMATE_COLUMN_KEYS } = options;
    const columns = visibleKeys.flatMap((key) => PURCHASE_ESTIMATE_COLUMNS.find((column) => column.key === key) ?? []);
    const title = "Estimasi Pembelian";
    const printed = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "long", timeStyle: "short" }).format(new Date());
    const stage = data.stage ? APPROVAL_STAGE_LABELS[data.stage] : null;
    const head = columns.map((column) => `<th${column.numeric ? ' class="num"' : ""}>${escapeHtml(column.label)}</th>`).join("");
    const body = data.rows
        .map((row, index) => `<tr><td class="num">${escapeHtml(String(index + 1))}</td>${columns.map((column) => rowCell(row, column)).join("")}</tr>`)
        .join("");
    const table = data.rows.length === 0
        ? `<div class="empty">${escapeHtml("Tidak ada WO yang disetujui pada unit ini")}</div>`
        : `<table><thead><tr><th style="width:32px">#</th>${head}</tr></thead><tbody>${body}</tbody></table>`;
    const printer = preparedBy ? `<p>${escapeHtml(`Dicetak oleh: ${preparedBy.fullName} · ${preparedBy.position} · ${preparedBy.division}`)}</p>` : "";
    const legacy = data.flow === "LEGACY" ? `<p class="strong">${escapeHtml("Alur lama")}</p>` : "";
    return `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>${escapeHtml(title)} - ${escapeHtml(brand.name)}</title><style>${PURCHASE_ESTIMATE_PRINT_CSS}${SIGNATURE_BLOCK_CSS}</style></head><body>`
        + `<div class="toolbar"><button class="primary" onclick="window.print()">Cetak / Simpan PDF</button><button onclick="window.close()">Tutup</button></div>`
        + `<div class="header"><div><h1>${escapeHtml(title)}</h1><p class="strong">${escapeHtml(unitLabel(data))}</p>`
        + `${stage ? `<p>${escapeHtml(`Tahap: ${stage}`)}</p>` : ""}${legacy}</div>`
        + `<div style="text-align:right"><p class="strong">${escapeHtml(`Tanggal Cetak: ${printed}`)}</p>${printer}<p>${escapeHtml(brand.name)} - AUTO GENERATED</p></div></div>`
        + `${table}${totalBlock(data.totals)}${renderSignatureBlock(purchaseEstimateSignatureBoxes(data), origin)}<script>${PAINTED_PRINT_TRIGGER}</script></body></html>`;
}

/** Print through the noopener print host (L057). Call it in the click task, before any await. */
export const printPurchaseEstimate = (data: ResponseRecommendationPurchaseEstimateDTO, options: PurchaseEstimatePrintOptions = {}): Promise<void> =>
    printHtmlInHost(async () => renderPurchaseEstimatePrintHtml(data, options));
