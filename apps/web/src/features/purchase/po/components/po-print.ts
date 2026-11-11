import { formatCurrencyAmount, formatIdr, formatUnitPrice } from "@/lib/utils";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { formatPoNumberLabel } from "../po-number-label";
import { formatDeduction } from "../po-discount";
import { purchaseOrderStatusLabel } from "../po.labels";
import { brand } from "@/lib/brand";

function escapeHtml(s: string | number | null | undefined): string {
  if (s == null) return "";
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatPrintDate(value: Date | string | null | undefined): string {
  if (!value) return "-";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleDateString("id-ID", { dateStyle: "long" });
}

/**
 * Bangun dokumen PO formal (header + baris item + total + tanda tangan) sebagai
 * HTML siap cetak. BUKAN varian dari renderCanonicalPrintHtml — helper itu
 * renderer list generik (kolom/baris flat, tanpa header metadata / total row)
 * yang dipakai 5+ caller lain; PO detail adalah dokumen, bukan list.
 */
function renderPurchaseOrderPrintHtml(po: ResponsePurchaseOrderDTO): string {
  const items = po.items ?? [];
  const showIdr = po.currency !== "IDR";
  const poLabel = formatPoNumberLabel(po);
  const now = new Date().toLocaleString("id-ID", {
    dateStyle: "long",
    timeStyle: "short",
  });

  const infoRows: Array<[string, string]> = [
    ["No. PO", poLabel],
    ["Tanggal PO", formatPrintDate(po.po_date)],
    ["Status", purchaseOrderStatusLabel(po.status)],
    ["Supplier", `${po.supplier.name} (${po.supplier.code})`],
    ["Mata Uang", po.currency],
  ];
  if (showIdr)
    infoRows.push(["Kurs", po.exchange_rate.toLocaleString("id-ID")]);
  if (po.expected_delivery_date)
    infoRows.push([
      "Estimasi Kirim",
      formatPrintDate(po.expected_delivery_date),
    ]);
  if (po.notes) infoRows.push(["Catatan", po.notes]);

  const infoHtml = infoRows
    .map(
      ([label, value]) =>
        `<div class="info-row"><span class="info-label">${escapeHtml(label)}</span><span class="info-value">${escapeHtml(value)}</span></div>`,
    )
    .join("");

  const idrHeaderCell = showIdr ? "<th>Subtotal IDR</th>" : "";
  const tbody = items
    .map((item, i) => {
      const idrCell = showIdr
        ? `<td class="num">${escapeHtml(formatIdr(item.line_total_idr))}</td>`
        : "";
      const reason = po.item_extras?.[item.slug]?.manual_reason;
      const reasonHtml = reason ? `<span class="rm-code">Alasan: ${escapeHtml(reason)}</span>` : "";
      return `<tr>
                <td class="num">${i + 1}</td>
                <td>${escapeHtml(item.rm.name)}<span class="rm-code">${escapeHtml(item.rm.code ?? "-")}</span>${reasonHtml}</td>
                <td>${escapeHtml(item.rm.uom ?? "-")}</td>
                <td class="num">${escapeHtml(item.ordered_qty)}</td>
                <td>${escapeHtml(formatPrintDate(item.estimated_arrival_date))}</td>
                <td class="num">${escapeHtml(formatUnitPrice(item.unit_price, po.currency))}</td>
                <td class="num">${escapeHtml(formatCurrencyAmount(item.line_total, po.currency))}</td>
                ${idrCell}
            </tr>`;
    })
    .join("");

  // The PO goes to the supplier: its TOTAL is what the supplier bills. Third-party charges are listed separately.
  const supplierCharges = (po.charges ?? []).filter((charge) => charge.billed_by !== "THIRD_PARTY");
  const thirdPartyCharges = (po.charges ?? []).filter((charge) => charge.billed_by === "THIRD_PARTY");
  const totalIdrCell = showIdr
    ? `<td class="num">${escapeHtml(formatIdr(po.supplier_payable_amount_idr))}</td>`
    : "";
  // A discount amount is positive on the wire; the print shows it as a deduction (po-discount BR2). The sign follows the row treatment.
  const chargeAmount = (charge: (typeof supplierCharges)[number]) =>
    charge.treatment === "DISCOUNT" ? formatDeduction(charge.amount, po.currency) : formatCurrencyAmount(charge.amount, po.currency);
  const chargesHtml = supplierCharges.length > 0
    ? `<section class="financial-section"><h2>Biaya Tambahan</h2><table><thead><tr><th>Biaya</th><th>Jenis</th><th>Tipe</th><th>Nilai</th><th>Jumlah</th></tr></thead><tbody>${supplierCharges.map((charge) => `<tr><td>${escapeHtml(charge.label)}</td><td>${escapeHtml(charge.category.name)}</td><td>${charge.percent_value === null ? "Nominal" : "Persentase"}</td><td class="num">${escapeHtml(charge.percent_value === null ? chargeAmount(charge) : `${charge.percent_value}%`)}</td><td class="num">${escapeHtml(chargeAmount(charge))}</td></tr>`).join("")}</tbody></table></section>`
    : "";
  // `charge_discount` is present only when the PO has a discount row (BR7): list the goods subtotal and the discount before the TOTAL.
  const discount = po.charge_discount;
  const idrTd = (text: string) => (showIdr ? `<td class="num">${escapeHtml(text)}</td>` : "");
  const discountRowsHtml = discount
    ? `<tr><td colspan="6" class="total-label">SUBTOTAL BARANG</td><td class="num">${escapeHtml(formatCurrencyAmount(po.subtotal_amount, po.currency))}</td>${idrTd(formatIdr(po.subtotal_amount_idr))}</tr>
            <tr><td colspan="6" class="total-label">DISKON</td><td class="num">${escapeHtml(formatDeduction(discount.amount, po.currency))}</td>${idrTd(formatDeduction(discount.amount_idr, "IDR"))}</tr>`
    : "";
  const paymentTermsHtml = (po.payment_terms ?? []).length > 0
    ? `<section class="financial-section"><h2>Termin Pembayaran</h2><table><thead><tr><th>Termin</th><th>Jatuh Tempo</th><th>Status</th><th>Jumlah</th></tr></thead><tbody>${(po.payment_terms ?? []).map((term, index) => `<tr><td>Termin ${index + 1} (${escapeHtml(term.percent_of_total)}% dari tagihan supplier)</td><td>${escapeHtml(formatPrintDate(term.due_date))}</td><td>${escapeHtml(term.status)}</td><td class="num">${escapeHtml(formatCurrencyAmount(term.amount, po.currency))}</td></tr>`).join("")}</tbody></table></section>`
    : "";
  const thirdPartyHtml = thirdPartyCharges.length > 0
    ? `<section class="financial-section"><h2>Biaya Impor / Pihak Ketiga</h2><table><thead><tr><th>Biaya</th><th>Jenis</th><th>Jumlah</th></tr></thead><tbody>${thirdPartyCharges.map((charge) => `<tr><td>${escapeHtml(charge.label)}</td><td>${escapeHtml(charge.category.name)}</td><td class="num">${escapeHtml(formatCurrencyAmount(charge.amount, po.currency))}</td></tr>`).join("")}</tbody><tfoot><tr class="total-row"><td colspan="2" class="total-label">TOTAL PIHAK KETIGA</td><td class="num">${escapeHtml(formatCurrencyAmount(thirdPartyCharges.reduce((sum, charge) => sum + charge.amount, 0), po.currency))}</td></tr></tfoot></table></section>`
    : "";

  return `<!doctype html>
<html lang="id">
<head>
    <meta charset="utf-8" />
    <title>${escapeHtml(poLabel)} - ${escapeHtml(brand.name)}</title>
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
            margin-bottom: 20px;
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
        .header-left p.subtitle { margin: 0; font-size: 10px; color: #64748b; font-weight: 500; }
        .header-right { text-align: right; }
        .header-right p.print-date { margin: 0 0 2px; font-size: 11px; font-weight: 700; }
        .header-right p.stamp {
            margin: 0;
            font-size: 10px;
            color: #64748b;
            text-transform: uppercase;
            font-weight: 700;
            letter-spacing: -0.05em;
        }

        .info-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 4px 24px;
            margin-bottom: 20px;
            font-size: 11px;
        }
        .info-row { display: flex; justify-content: space-between; border-bottom: 1px dotted #cbd5e1; padding-bottom: 2px; }
        .info-label { color: #64748b; font-weight: 700; text-transform: uppercase; font-size: 9px; letter-spacing: 0.05em; }
        .info-value { font-weight: 600; text-align: right; }

        table { width: 100%; border-collapse: collapse; font-size: 11px; border: 1px solid #cbd5e1; }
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
        tbody td, tfoot td { padding: 5px 8px; border: 1px solid #cbd5e1; vertical-align: top; }
        tbody tr:nth-child(even) td { background: #f8fafc; }
        td.num { text-align: right; font-variant-numeric: tabular-nums; }
        .rm-code { display: block; font-size: 9px; color: #64748b; }
        tfoot .total-row td { font-weight: 900; background: #f1f5f9; }
        .total-label { text-transform: uppercase; font-size: 10px; letter-spacing: 0.05em; }
        .financial-section { margin-top: 18px; break-inside: avoid; page-break-inside: avoid; }
        .financial-section h2 { margin: 0 0 6px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; }

        .signature-area {
            margin-top: 32px;
            width: 100%;
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            break-inside: avoid;
            page-break-inside: avoid;
        }
        .sig-box { text-align: center; width: 200px; }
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
        .sig-line { border-top: 1px solid #0f172a; margin: 0 auto 4px auto; width: 180px; }
        .sig-role { margin: 0; font-size: 9px; color: #64748b; font-weight: 700; text-transform: uppercase; font-style: italic; }

        .toolbar { display: flex; gap: 8px; margin-bottom: 16px; }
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
        .toolbar button.primary { background: #0f172a; color: #fff; border-color: #0f172a; }

        @media print {
            @page { size: A4 portrait; margin: 15mm 12mm; }
            body { padding: 0; font-size: 10px; }
            .toolbar { display: none !important; }
            thead { display: table-header-group; }
            tr { break-inside: avoid !important; page-break-inside: avoid !important; }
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

    <div class="header">
        <div class="header-left">
            <h1>Pesanan Pembelian (PO) - ${escapeHtml(brand.name)}</h1>
            <p class="subtitle">${escapeHtml(poLabel.toUpperCase())}</p>
        </div>
        <div class="header-right">
            <p class="print-date">Tanggal Cetak: ${escapeHtml(now)}</p>
            <p class="stamp">${escapeHtml(brand.name)} - AUTO GENERATED</p>
        </div>
    </div>

    <div class="info-grid">${infoHtml}</div>

    <table>
        <thead>
            <tr>
                <th style="width:32px">#</th>
                <th>Bahan Baku</th>
                <th>Satuan</th>
                <th>Qty Pesan</th>
                <th>Estimasi Tiba</th>
                <th>Harga Satuan</th>
                <th>Subtotal</th>
                ${idrHeaderCell}
            </tr>
        </thead>
        <tbody>${tbody}</tbody>
        <tfoot>
            ${discountRowsHtml}
            <tr class="total-row">
                <td colspan="6" class="total-label">TOTAL TAGIHAN SUPPLIER</td>
                <td class="num">${escapeHtml(formatCurrencyAmount(po.supplier_payable_amount, po.currency))}</td>
                ${totalIdrCell}
            </tr>
        </tfoot>
    </table>

    ${chargesHtml}
    ${paymentTermsHtml}
    ${thirdPartyHtml}

    <div class="signature-area">
        <div class="sig-box">
            <p class="sig-title">Dibuat Oleh:</p>
            <div class="sig-line"></div>
            <p class="sig-role">( Pembelian )</p>
        </div>
        <div class="sig-box">
            <p class="sig-title">Diketahui Oleh:</p>
            <div class="sig-line"></div>
            <p class="sig-role">( Head Dept / Manager )</p>
        </div>
        <div class="sig-box">
            <p class="sig-title">Disetujui Oleh:</p>
            <div class="sig-line"></div>
            <p class="sig-role">( Direktur / COO )</p>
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

/**
 * Cetak dokumen PO formal di window baru (window.open + auto window.print()),
 * mekanisme sama dengan printFGList/printRMList. Kembalikan false kalau popup
 * blocker aktif agar caller bisa tampilkan warning inline.
 */
export function printPurchaseOrder(po: ResponsePurchaseOrderDTO): boolean {
  const win = window.open("", "_blank", "width=1024,height=720");
  if (!win) return false;

  win.document.open();
  win.document.write(renderPurchaseOrderPrintHtml(po));
  win.document.close();
  return true;
}
