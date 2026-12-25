import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import type { ResponseExchangeRateDTO } from "@erp/shared/master/exchange-rate/exchange-rate.schema";
import type { ResponsePurchaseRmCandidateBucketDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";
import type { ResponseApproversDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import type { PrintReportIdentity } from "@/lib/utils/print-report";
import { SIGNATURE_BLOCK_CSS, printSignatureBoxes, renderSignatureBlock, signerBox } from "@/lib/utils/print-signature";
import { formatIdr } from "@/lib/utils";
import { brand } from "@/lib/brand";
import { printHtmlInHost } from "@/lib/utils/print-host";
import { PURCHASE_ORDER_CATEGORY_LABELS } from "../po.labels";
import { lineItemName, lineSku } from "../po-item-display";
import { candidateUnitName } from "./candidates.source";
import {
    CANDIDATE_RATE_ESTIMATE_NOTE,
    candidateLineTotal,
    candidateTotalCountsText,
    candidateTotalTitle,
    formatCandidateAmount,
    formatCandidateUnitPrice,
    formatRateSourceLabel,
    hasVisiblePrice,
    lockStatusLabel,
    rateForRow,
    summarizeCandidateTotals,
} from "./candidates.totals";

export type CandidatesPrintOptions = {
    category: PurchaseOrderCategoryDTO;
    period: { month: number; year: number };
    rows: ResponsePurchaseRmCandidateBucketDTO[];
    rateSnapshot?: ResponseExchangeRateDTO;
    preparedBy?: PrintReportIdentity;
    /** The fresh response of the approvers read: the approvers of the whole list (BR15) and the sign-off of the main group (BR20). Set: the signature area has the three role boxes. */
    approvals?: ResponseApproversDTO;
    /** The table holds only part of the list ("Cetak terpilih"): the signature area adds the partial note (F2). */
    partial?: boolean;
};


function escapeHtml(value: string | number | null | undefined): string {
    if (value == null) return "";
    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

const formatQty = (value: number): string => value.toLocaleString("id-ID", { maximumFractionDigits: 2 });

export const formatCandidatePeriod = ({ month, year }: { month: number; year: number }): string =>
    new Date(year, month - 1, 1).toLocaleDateString("id-ID", { month: "long", year: "numeric" });

/**
 * Candidate RM Work Order list as a print document, mirroring the legacy
 * consolidation report layout (header + zebra table + dark grand-total row +
 * three signatures) in the ERP print palette (grayscale only). Totals and the
 * IDR equivalent use the master exchange-rate snapshot, never a fixed rate.
 */
const staticSignatureArea = (preparedBy: PrintReportIdentity | undefined): string => `<div class="signature-area">
        <div class="sig-box">
            <p class="sig-title">Dibuat Oleh:</p>
            <div class="sig-line"></div>
            <p class="sig-role">${escapeHtml(preparedBy?.fullName ?? "( Pembelian )")}</p>
            <p class="sig-role">${escapeHtml(preparedBy ? `${preparedBy.position} — ${preparedBy.division}` : "")}</p>
        </div>
        <div class="sig-box">
            <p class="sig-title">Diketahui Oleh:</p>
            <div class="sig-line"></div>
            <p class="sig-role">( Head Dept / Manager )</p>
        </div>
        <div class="sig-box">
            <p class="sig-title">Disetujui Oleh:</p>
            <div class="sig-line"></div>
            <p class="sig-role">( Direktur / CSCO )</p>
        </div>
    </div>`;

/** "Dibuat Oleh" is the sign-off of the main group of the category (BR20); "Diketahui Oleh" is the approver sign-off of the main group (BR15, BR20); "Disetujui Oleh" is the fixed text. */
const approvalSignatureArea = (approvals: ResponseApproversDTO, partial: boolean): string =>
    renderSignatureBlock(printSignatureBoxes(signerBox(approvals.sign_off), approvals.approver_sign_off), undefined, partial);

export function renderCandidatesPrintHtml({ category, period, rows, rateSnapshot, preparedBy, approvals, partial = false }: CandidatesPrintOptions): string {
    const title = `Kebutuhan dari WO - ${PURCHASE_ORDER_CATEGORY_LABELS[category]}`;
    const periodLabel = formatCandidatePeriod(period);
    const now = new Date().toLocaleString("id-ID", { dateStyle: "long", timeStyle: "short" });
    const totals = summarizeCandidateTotals(rows, rateSnapshot);
    const columnCount = 9;

    const tbody = rows
        .map((row, i) => {
            const lineTotal = candidateLineTotal(row);
            const rowRate = rateForRow(row, rateSnapshot);
            const lock = lockStatusLabel(row);
            // A hidden price (null) prints "-" in the price and estimate cells.
            const priced = hasVisiblePrice(row) && lineTotal !== null;
            const idrLine = rowRate && lineTotal !== null
                ? `<span class="sub">≈ ${escapeHtml(formatIdr(lineTotal * rowRate.rate))} · ${escapeHtml(formatRateSourceLabel(rowRate))}</span>`
                : lock
                    ? `<span class="sub">${escapeHtml(lock)}</span>`
                    : "";
            const unit = candidateUnitName(row) ?? "";
            const correction = row.correction?.quantity != null
                ? `<span class="sub">Usulan koreksi: ${escapeHtml(formatQty(row.correction.quantity))} ${escapeHtml(unit)}</span>`
                : "";
            return `<tr>
                <td class="num">${i + 1}</td>
                <td class="mono"><strong>${escapeHtml(lineSku(row))}</strong></td>
                <td><strong>${escapeHtml(lineItemName(row))}</strong>${row.item ? `<span class="sub">${escapeHtml(row.item.type)}</span>` : ""}</td>
                <td>${escapeHtml(row.supplier_name)}<span class="sub">${escapeHtml(row.source)}</span></td>
                <td class="num"><strong>${escapeHtml(formatQty(row.work_order_quantity))} ${escapeHtml(unit)}</strong>${correction}</td>
                <td class="num">${row.min_buy != null ? escapeHtml(formatQty(row.min_buy)) : "-"}</td>
                <td class="num">${priced ? escapeHtml(formatCandidateUnitPrice(row.unit_price, row.currency)) : "-"}</td>
                <td class="num"><strong>${priced ? escapeHtml(formatCandidateAmount(lineTotal, row.currency)) : "-"}</strong>${idrLine}</td>
                <td class="status">${escapeHtml(row.work_order_status)}</td>
            </tr>`;
        })
        .join("");

    const bucketsHtml = totals.byCurrency
        .map((bucket) => `<div class="total-line"><span class="total-key">Total ${escapeHtml(bucket.currency)}</span><span class="total-val">${escapeHtml(formatCandidateAmount(bucket.amount, bucket.currency))}</span></div>`)
        .join("");
    // Rate sources are listed whenever any row used one, even if another row still lacks a rate.
    const rateSourcesHtml = totals.rateSources.length > 0
        ? `<div class="total-note">${totals.rateSources.map((s) => `${escapeHtml(s.currency)} 1 = ${escapeHtml(formatIdr(s.rate))} · ${escapeHtml(formatRateSourceLabel(s))}`).join(" · ")}</div>`
        : "";
    const idrEquivalentHtml = totals.hasForeign
        ? (totals.idrTotal !== null
            ? `<div class="total-line"><span class="total-key">Setara IDR</span><span class="total-val">≈ ${escapeHtml(formatIdr(totals.idrTotal))}</span></div>`
            : `<div class="total-note">Kurs ${escapeHtml(totals.missingRates.join(", "))} belum tersedia</div>`) + rateSourcesHtml
            + `<div class="total-note">${escapeHtml(CANDIDATE_RATE_ESTIMATE_NOTE)}</div>`
        : "";

    const tableHtml = rows.length === 0
        ? `<div class="empty">Tidak ada kebutuhan dari WO untuk dicetak pada periode ini.</div>`
        : `<table>
        <thead>
            <tr>
                <th style="width:32px">#</th>
                <th>SKU</th>
                <th>Nama</th>
                <th>Supplier</th>
                <th class="num">Kuantitas WO</th>
                <th class="num">Min. Order</th>
                <th class="num">Harga/Unit</th>
                <th class="num">Estimasi</th>
                <th>Status WO</th>
            </tr>
        </thead>
        <tbody>${tbody}</tbody>
        <tfoot>
            <tr class="total-row">
                <td colspan="${columnCount - 2}" class="total-label">${escapeHtml(candidateTotalTitle(totals, "Grand Total Estimasi"))}<span class="total-sub">${escapeHtml(totals.hiddenCount > 0 ? candidateTotalCountsText(totals) : `${rows.length} kandidat`)} · harga supplier utama × kuantitas WO</span></td>
                <td colspan="2" class="total-cell">${bucketsHtml}${idrEquivalentHtml}</td>
            </tr>
        </tfoot>
    </table>`;

    return `<!doctype html>
<html lang="id">
<head>
    <meta charset="utf-8" />
    <title>${escapeHtml(title)} - ${escapeHtml(brand.name)}</title>
    <style>
        * { box-sizing: border-box; }
        html, body { margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; background: #fff; }
        body { padding: 24px; font-size: 11px; }

        .header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 20px; padding-bottom: 16px; border-bottom: 2px solid #0f172a; }
        .header-left h1 { margin: 0 0 4px; font-size: 20px; font-weight: 700; text-transform: uppercase; letter-spacing: -0.025em; }
        .header-left p.subtitle { margin: 0; font-size: 10px; color: #64748b; font-weight: 500; }
        .header-left p.period { margin: 4px 0 0; font-size: 11px; font-weight: 700; }
        .header-right { text-align: right; }
        .header-right p.print-date { margin: 0 0 2px; font-size: 11px; font-weight: 700; }
        .header-right p.stamp { margin: 0; font-size: 10px; color: #64748b; text-transform: uppercase; font-weight: 700; letter-spacing: -0.05em; }

        table { width: 100%; border-collapse: collapse; font-size: 11px; border: 1px solid #cbd5e1; }
        thead th { background: #f1f5f9; color: #0f172a; text-align: left; font-weight: 900; font-size: 9px; letter-spacing: 0.05em; text-transform: uppercase; padding: 6px 8px; border: 1px solid #cbd5e1; }
        thead th.num { text-align: right; }
        tbody td { padding: 5px 8px; border: 1px solid #cbd5e1; vertical-align: top; }
        tbody tr:nth-child(even) td { background: #f8fafc; }
        td.num { text-align: right; font-variant-numeric: tabular-nums; }
        td.status { text-transform: uppercase; font-weight: 900; font-size: 9px; letter-spacing: 0.1em; }
        .sub { display: block; font-size: 9px; color: #64748b; font-weight: 500; }
        .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }

        tfoot .total-row td { background: #0f172a; color: #fff; border: 1px solid #0f172a; padding: 8px 12px; vertical-align: middle; }
        tfoot .total-label { text-align: right; font-weight: 900; font-size: 11px; text-transform: uppercase; letter-spacing: 0.1em; }
        tfoot .total-sub { display: block; font-size: 8px; font-weight: 500; text-transform: none; letter-spacing: 0; color: #cbd5e1; margin-top: 2px; }
        tfoot .total-cell { text-align: right; font-variant-numeric: tabular-nums; }
        .total-line { display: flex; justify-content: space-between; gap: 16px; font-size: 12px; font-weight: 900; }
        .total-key { font-size: 9px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; color: #cbd5e1; align-self: center; }
        .total-note { font-size: 8px; color: #cbd5e1; margin-top: 2px; }

        .empty { padding: 48px 0; text-align: center; border: 2px dashed #cbd5e1; border-radius: 8px; color: #64748b; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; }

        .signature-area { margin-top: 32px; width: 100%; display: flex; justify-content: space-between; align-items: flex-start; break-inside: avoid; page-break-inside: avoid; }
        .sig-box { text-align: center; width: 200px; }
        .sig-title { font-weight: 700; font-size: 10px; margin: 0 0 56px 0; text-transform: uppercase; letter-spacing: 0.1em; color: #1e293b; text-decoration: underline; text-underline-offset: 4px; }
        .sig-line { border-top: 1px solid #0f172a; margin: 0 auto 4px auto; width: 180px; }
        .sig-role { margin: 0; font-size: 9px; color: #64748b; font-weight: 700; text-transform: uppercase; font-style: italic; }

        ${approvals ? SIGNATURE_BLOCK_CSS : ""}
        .toolbar { display: flex; gap: 8px; margin-bottom: 16px; }
        .toolbar button { font-family: inherit; font-size: 12px; font-weight: 600; padding: 6px 14px; border: 1px solid #cbd5e1; background: #fff; border-radius: 4px; cursor: pointer; }
        .toolbar button.primary { background: #0f172a; color: #fff; border-color: #0f172a; }

        @media print {
            @page { size: A4 landscape; margin: 15mm 10mm; }
            body { padding: 0; font-size: 10px; }
            .toolbar { display: none !important; }
            thead { display: table-header-group; }
            tfoot { display: table-footer-group; }
            tr { break-inside: avoid !important; page-break-inside: avoid !important; }
            table, th, td { -webkit-print-color-adjust: exact; print-color-adjust: exact; border-collapse: collapse; }
        }
    </style>
</head>
<body>
    <div class="toolbar">
        <button class="primary" onclick="window.print()">Cetak / Simpan PDF</button>
        <button onclick="window.close()">Tutup</button>
    </div>

    <div class="header">
        <div class="header-left">
            <h1>${escapeHtml(title)}</h1>
            <p class="subtitle">Laporan Kebutuhan dari WO · harga supplier utama × kuantitas Work Order</p>
            <p class="period">Periode: ${escapeHtml(periodLabel)}</p>
        </div>
        <div class="header-right">
            <p class="print-date">Tanggal Cetak: ${escapeHtml(now)}</p>
            <p class="stamp">${escapeHtml(brand.name)} - AUTO GENERATED</p>
        </div>
    </div>

    ${tableHtml}

    ${approvals ? approvalSignatureArea(approvals, partial) : staticSignatureArea(preparedBy)}

    <script>
        window.addEventListener("load", () => {
            setTimeout(() => window.print(), 200);
        });
    </script>
</body>
</html>`;
}

/**
 * Print the candidate list in the noopener print host: a new tab whose print dialog opens by itself (AC47, L057).
 * Rejects when the print cannot start, for example a blocked popup. Call it in the click task, before any await.
 */
export function printCandidates(options: CandidatesPrintOptions, loadApprovals?: () => Promise<ResponseApproversDTO>): Promise<void> {
    // The approvers and the main group sign-off load right before the print opens, so the presigned image URLs are fresh (N8).
    return printHtmlInHost(async () => renderCandidatesPrintHtml(loadApprovals ? { ...options, approvals: await loadApprovals() } : options));
}
