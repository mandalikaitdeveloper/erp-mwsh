import { formatCurrencyAmount, formatExchangeRate, formatIdr, formatUnitPrice } from "@/lib/utils";
import { printHtmlInHost } from "@/lib/utils/print-host";
import { escapeHtml } from "@/lib/utils/print-signature";
import { brand } from "@/lib/brand";
import type { PurchaseOrderChargeResponseDTO, ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { formatPoNumberLabel } from "../po-number-label";
import { formatDeduction } from "../po-discount";
import { itemUnitEquivalent, lineItemName, lineSku, lineUnitName } from "../po-item-display";
import { purchaseOrderStatusLabel } from "../po.labels";

type Currency = ResponsePurchaseOrderDTO["currency"];

function formatPrintDate(value: Date | string | null | undefined): string {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("id-ID", { dateStyle: "long", timeZone: "Asia/Jakarta" });
}

function renderFields(fields: ReadonlyArray<readonly [string, string?]>): string {
  return fields.map(([label, value = ""]) =>
    `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`,
  ).join("");
}

function renderProducts(po: ResponsePurchaseOrderDTO): string {
  const items = po.items ?? [];
  const rows = items.map((item, index) => {
    const manualReason = po.item_extras?.[item.slug]?.manual_reason;
    const details = [
      formatPrintDate(item.estimated_arrival_date),
      manualReason ? `Catatan qty: ${manualReason}` : null,
    ].filter(Boolean).join(" · ");
    const equivalent = po.currency === "IDR" ? "" : `<small>${escapeHtml(formatIdr(item.line_total_idr))}</small>`;
    const itemUnitQuantity = itemUnitEquivalent(item);
    return `<tr>
      <td class="num">${index + 1}</td>
      <td>${escapeHtml(lineSku(item))}</td>
      <td>${escapeHtml(lineItemName(item))}<small>${escapeHtml(details)}</small></td>
      <td class="num">${escapeHtml(String(item.ordered_qty))}${itemUnitQuantity ? `<small>${escapeHtml(itemUnitQuantity)}</small>` : ""}</td>
      <td>${escapeHtml(lineUnitName(item))}</td>
      <td class="num">${escapeHtml(formatUnitPrice(item.unit_price, po.currency))}</td>
      <td class="num">${escapeHtml(formatCurrencyAmount(item.line_total, po.currency))}${equivalent}</td>
    </tr>`;
  });

  return rows.join("") || '<tr><td colspan="7">Belum ada baris PO.</td></tr>';
}

function renderPaymentTerms(po: ResponsePurchaseOrderDTO): string {
  return (po.payment_terms ?? []).map((term, index) => `<tr>
    <th scope="row">${escapeHtml(String(term.percent_of_total))}%</th>
    <td>Term ${index + 1}<small>${escapeHtml(formatPrintDate(term.due_date))} · ${escapeHtml(term.status)}</small></td>
    <td class="num">${escapeHtml(formatCurrencyAmount(term.amount, po.currency))}</td>
  </tr>`).join("");
}

function renderAmountRow(label: string, value: string, total = false): string {
  return `<tr${total ? ' class="total-row"' : ""}><th scope="row">${escapeHtml(label)}</th><td class="num">${escapeHtml(value)}</td></tr>`;
}

function renderFinancialSummary(po: ResponsePurchaseOrderDTO, supplierCharges: PurchaseOrderChargeResponseDTO[]): string {
  const money = (value: number) => formatCurrencyAmount(value, po.currency);
  const isFreight = (charge: PurchaseOrderChargeResponseDTO) => charge.category.slug === "freight" && charge.treatment === "LANDED_COST";
  const discountCharges = supplierCharges.filter((charge) => charge.treatment === "DISCOUNT");
  const discount = po.charge_discount ?? (discountCharges.length ? {
    amount: discountCharges.reduce((total, charge) => total + charge.amount, 0),
    amount_idr: discountCharges.reduce((total, charge) => total + charge.amount_idr, 0),
  } : undefined);
  const vat = supplierCharges.filter((charge) => charge.treatment === "INPUT_VAT");
  const freight = supplierCharges.filter(isFreight);
  const otherCosts = supplierCharges.filter((charge) =>
    charge.treatment !== "INPUT_VAT" && charge.treatment !== "DISCOUNT" && !isFreight(charge),
  );
  const sum = (charges: PurchaseOrderChargeResponseDTO[]) => charges.reduce((amount, charge) => amount + charge.amount, 0);
  const rows = [
    renderAmountRow("Subtotal", money(po.subtotal_amount)),
    renderAmountRow("Discount", discount ? formatDeduction(discount.amount, po.currency) : ""),
    renderAmountRow("PPN", vat.length ? money(sum(vat)) : ""),
    renderAmountRow("Other Cost", otherCosts.length ? money(sum(otherCosts)) : ""),
    renderAmountRow("Shipping & Handling", freight.length ? money(sum(freight)) : ""),
    renderAmountRow("Total Amount", money(po.supplier_payable_amount), true),
  ];
  if (po.currency !== "IDR") {
    if (discount) rows.push(renderAmountRow("Discount (IDR)", formatDeduction(discount.amount_idr, "IDR")));
    rows.push(renderAmountRow("Total Amount (IDR)", formatIdr(po.supplier_payable_amount_idr), true));
  }
  return rows.join("");
}

function renderCharges(title: string, charges: PurchaseOrderChargeResponseDTO[], currency: Currency, totalLabel?: string): string {
  if (charges.length === 0) return "";
  const rows = charges.map((charge) => {
    const amount = charge.treatment === "DISCOUNT" ? formatDeduction(charge.amount, currency) : formatCurrencyAmount(charge.amount, currency);
    return `<tr><td>${escapeHtml(charge.label)}</td><td>${escapeHtml(charge.category.name)}</td>
      <td class="num">${charge.percent_value === null ? "" : escapeHtml(`${charge.percent_value}%`)}</td><td class="num">${escapeHtml(amount)}</td></tr>`;
  }).join("");
  const footer = totalLabel ? `<tfoot><tr class="total-row"><th colspan="3" scope="row">${escapeHtml(totalLabel)}</th>
    <td class="num">${escapeHtml(formatCurrencyAmount(charges.reduce((total, charge) => total + charge.amount, 0), currency))}</td></tr></tfoot>` : "";
  return `<table class="charges"><thead><tr><th class="bar" colspan="4">${escapeHtml(title)}</th></tr>
    <tr><th scope="col">Charge</th><th scope="col">Category</th><th scope="col">Rate</th><th scope="col">Amount</th></tr></thead>
    <tbody>${rows}</tbody>${footer}</table>`;
}

function renderPurchaseOrderPrintHtml(po: ResponsePurchaseOrderDTO): string {
  const poLabel = formatPoNumberLabel(po);
  const companyName = import.meta.env.VITE_PO_PRINT_COMPANY_NAME?.trim() || brand.name;
  const companyContact = [
    import.meta.env.VITE_PO_PRINT_ADDRESS,
    import.meta.env.VITE_PO_PRINT_PHONE,
    import.meta.env.VITE_PO_PRINT_EMAIL,
  ].map((value) => value?.trim()).filter(Boolean).join("\n");
  const shippingDate = formatPrintDate(po.expected_delivery_date);
  const arrivalDates = (po.items ?? []).map((item) => formatPrintDate(item.estimated_arrival_date));
  const [firstArrivalDate] = arrivalDates;
  const supplierCharges = (po.charges ?? []).filter((charge) => charge.billed_by !== "THIRD_PARTY");
  const thirdPartyCharges = (po.charges ?? []).filter((charge) => charge.billed_by === "THIRD_PARTY");
  const shippingFields = renderFields([
    ["Shipping Method"],
    ["Tracking Number"],
    ["Estimated Arrival Date", arrivalDates.every((date) => date === firstArrivalDate) ? firstArrivalDate : ""],
  ]);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(poLabel)} - ${escapeHtml(companyName)}</title>
  <style>
    * { box-sizing: border-box; }
    body { max-width: 210mm; margin: 0 auto; padding: 12mm; font: 10pt/1.28 Arial, sans-serif; }
    h1, h2, p, dl, dd { margin: 0; }
    h1 { margin-bottom: 3mm; font-size: 22pt; text-align: right; }
    h2 { font-size: 10pt; }
    small { display: block; font-size: 8pt; }
    table { width: 100%; border-collapse: collapse; }
    th, td { padding: 0.75mm 1.6mm; border: 1px solid; text-align: left; vertical-align: top; }
    th { font-weight: 700; }
    dd, td, th, .company, .notes { overflow-wrap: anywhere; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .header, .bill-fields, .summary { display: grid; gap: 3mm; }
    .header { grid-template-columns: 1fr 1.2fr; align-items: start; margin-bottom: 3mm; }
    .company { padding-top: 1mm; font-weight: 700; text-transform: uppercase; }
    .company-contact { margin-bottom: 1mm; font-size: 9pt; white-space: pre-line; overflow-wrap: anywhere; }
    .metadata { display: grid; grid-template-columns: 1fr 1fr; }
    .metadata dt, .metadata dd { text-align: center; }
    .metadata dd { font-weight: 700; }
    .bar, dt { padding: 0.45mm 1.5mm; font-weight: 700; }
    .bill, .shipping, .signature-area { border: 1px solid; }
    .bill > .bar { text-align: center; }
    .bill-fields { grid-template-columns: 2fr 3fr; gap: 2mm; padding: 2mm; }
    .bill-fields dl { display: grid; gap: 0.8mm; }
    dd { min-height: 4.3mm; padding: 0.3mm 1.5mm; border: 1px solid; }
    .shipping { display: grid; grid-template-columns: 2fr 1.7fr 1.2fr; margin-top: 2mm; }
    .products { table-layout: fixed; }
    .products td { height: 4.5mm; }
    .summary { grid-template-columns: 2fr 3fr; gap: 2mm; margin-top: 2mm; align-items: start; }
    .notes { padding: 1.4mm; min-height: 9mm; white-space: pre-wrap; border: 1px solid; }
    .total-row { font-weight: 700; }
    .charges { margin-top: 2mm; }
    .signature-area { margin-top: 2mm; table-layout: fixed; }
    .signature-area th { text-align: center; }
    .signature-area td { height: 21mm; }
    .toolbar { display: flex; gap: 2mm; margin-bottom: 5mm; }
    /* Use the approved company form palette in the preview and PDF. */
    h1 { color: #123262; }
    .bar, .metadata dt, .shipping dt, .products th { background: #123262; color: #fff; }
    .bill-fields, .charges thead { background: #e0eaf5; }
    dd { background: #fff; }
    th, td, dd, .bill, .shipping, .notes, .signature-area { border-color: #ccc; }
    @media print {
      @page { size: A4 portrait; margin: 10mm; }
      body { max-width: none; margin: 0; padding: 0; color: #151515; background: #fff;
        print-color-adjust: exact; -webkit-print-color-adjust: exact; }
      .toolbar { display: none; }
      thead { display: table-header-group; }
      tr, .header, .bill, .shipping, .closing, .signature-area { break-inside: avoid; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <button onclick="window.print()">Cetak / Simpan PDF</button>
    <button onclick="window.close()">Tutup</button>
  </div>
  <header class="header">
    <div><p class="company">${escapeHtml(companyName)}</p>
      ${companyContact ? `<p class="company-contact">${escapeHtml(companyContact)}</p>` : ""}
      <small>${escapeHtml(purchaseOrderStatusLabel(po.status))}</small>
      ${shippingDate ? `<small>Expected Shipping Date: ${escapeHtml(shippingDate)}</small>` : ""}</div>
    <div><h1>PURCHASE ORDER</h1><dl class="metadata">${renderFields([
      ["Date", formatPrintDate(po.po_date)], ["PO Number", poLabel],
    ])}</dl></div>
  </header>
  <section class="bill">
    <h2 class="bar">BILL TO</h2>
    <div class="bill-fields">
      <dl>${renderFields([
        ["Vendor Quotes Ref"], ["Date"], ["Production Time"], ["Expected Finish Date"],
        ["Currency Rate", po.currency === "IDR" ? po.currency : `${po.currency} / IDR · ${formatExchangeRate(po.exchange_rate)}`],
      ])}</dl>
      <dl>${renderFields([
        ["Company Name", `${po.supplier.name} (${po.supplier.code})`],
        ["Contact Person"], ["Address"], ["Phone"], ["Email Address"],
      ])}</dl>
    </div>
  </section>
  <dl class="shipping">${shippingFields}</dl>
  <table class="products" aria-label="Products">
    <colgroup><col style="width:6%"><col style="width:13%"><col style="width:27%"><col style="width:11%">
      <col style="width:8%"><col style="width:16%"><col style="width:19%"></colgroup>
    <thead><tr><th scope="col">No.</th><th scope="col">SKU</th><th scope="col">Product Description</th>
      <th scope="col" class="num">Quantity</th><th scope="col">Unit</th>
      <th scope="col" class="num">Unit Price</th><th scope="col" class="num">Amount</th></tr></thead>
    <tbody>${renderProducts(po)}</tbody>
  </table>
  <div class="closing">
    <div class="summary">
      <section aria-label="Payment terms and notes">
        <table aria-label="Payment Terms">
          <thead><tr><th class="bar" colspan="3">Payment Terms</th></tr></thead>
          <tbody>${renderPaymentTerms(po)}</tbody>
        </table>
        <h2 class="bar">Notes</h2><p class="notes">${escapeHtml(po.notes ?? "")}</p>
      </section>
      <table aria-label="Financial summary"><tbody>${renderFinancialSummary(po, supplierCharges)}</tbody></table>
    </div>
    ${renderCharges("Biaya Tambahan", supplierCharges, po.currency)}
    ${renderCharges("Biaya Impor / Pihak Ketiga", thirdPartyCharges, po.currency, "Total Pihak Ketiga")}
    <table class="signature-area" aria-label="Signatures">
      <thead><tr><th class="bar" scope="col">Sign of Director</th><th class="bar" scope="col">Sign of CSCO</th><th class="bar" scope="col">Sign of Purchaser</th></tr></thead>
      <tbody><tr><td></td><td></td><td></td></tr></tbody>
    </table>
  </div>
  <script>
    window.addEventListener("load", () => {
      setTimeout(() => window.print(), 200);
    });
  </script>
</body>
</html>`;
}

/** Open the formal PO document in the shared print host (AC47). */
export function printPurchaseOrder(po: ResponsePurchaseOrderDTO): Promise<void> {
  return printHtmlInHost(async () => renderPurchaseOrderPrintHtml(po));
}
