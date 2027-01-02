import { formatCurrencyAmount, formatExchangeRate, formatIdr, formatUnitPrice } from "@/lib/utils";
import { printHtmlInHost } from "@/lib/utils/print-host";
import { escapeHtml } from "@/lib/utils/print-signature";
import { brand } from "@/lib/brand";
import type { PurchaseChargeBilledByDTO, PurchaseChargeTreatmentDTO } from "@erp/shared";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { PurchaseOrderRevisionPrintModelDTO, PurchaseOrderRevisionSplitReadDTO } from "@erp/shared/purchase/po/revision/revision.schema";
import { arrivalEstimate } from "../po-arrival-estimate";
import { leadTimeText } from "../po-arrival-segment-text";
import { formatDeduction } from "../po-discount";
import { itemUnitEquivalent, lineItemName, lineSku, lineUnitName } from "../po-item-display";
import { purchaseOrderStatusLabel } from "../po.labels";
import { previewChargesFromForm } from "../po-charge-preview";
import { previewChargeAmounts, round2, summarizeChargeScopes } from "../po-charge-scope";
import type { PurchaseOrderFormValues } from "./form/po.form.schema";

type Currency = ResponsePurchaseOrderDTO["currency"];

// The print reads one view model. A saved PO and the values on the page (BR15) both map to it, so they share one layout.
type PrintLine = {
  sku: string; name: string; arrival: string; reason: string | null; qty: string; itemUnitQty: string | null;
  /** The parts of the text under the item name (po-eta-lead-time BR9). A saved PO only; without it the text holds `arrival`. */
  arrivalParts?: ReadonlyArray<string | null>;
  unit: string; unitPrice: string; amount: string; amountIdr: string | null;
};
type PrintCharge = {
  label: string; categorySlug: string; categoryName: string; treatment: PurchaseChargeTreatmentDTO | undefined;
  billedBy: PurchaseChargeBilledByDTO | undefined; percentValue: number | null; amount: number; amountIdr: number;
};
type PrintTerm = { percent: string; dueDate: string; status: string; amount: number };
type PrintModel = {
  currency: Currency; rateText: string; numberLabel: string;
  /** A small text under the number (the proposed print: "Usulan Rev <n>"). Empty for a normal print. */
  numberNote: string; statusLabel: string; unsaved: boolean; supplier: string;
  poDate: string; shippingDate: string; notes: string; lines: PrintLine[]; terms: PrintTerm[]; charges: PrintCharge[];
  chargeDiscount: { amount: number; amountIdr: number } | undefined;
  subtotal: number; payable: number; payableIdr: number;
};

const rateTextOf = (currency: Currency, rate: number | undefined): string =>
  currency === "IDR" ? currency : `${currency} / IDR${rate === undefined ? "" : ` · ${formatExchangeRate(rate)}`}`;

/** BR5: a PO without a number prints the status text in the number cell. BR19: a revision above 0 adds " Rev <n>". */
export const PO_PENDING_NUMBER_TEXT = "Menunggu Persetujuan";
function printNumberLabel(po: Pick<ResponsePurchaseOrderDTO, "po_number" | "revision_no">): string {
  if (po.po_number === null) return PO_PENDING_NUMBER_TEXT;
  return po.revision_no !== undefined && po.revision_no >= 1 ? `${po.po_number} Rev ${po.revision_no}` : po.po_number;
}

function toPrintModel(po: ResponsePurchaseOrderDTO): PrintModel {
  return {
    currency: po.currency,
    rateText: rateTextOf(po.currency, po.exchange_rate),
    numberLabel: printNumberLabel(po),
    numberNote: "",
    statusLabel: purchaseOrderStatusLabel(po.status),
    unsaved: false,
    supplier: `${po.supplier.name} (${po.supplier.code})`,
    poDate: formatPrintDate(po.po_date),
    shippingDate: formatPrintDate(po.expected_delivery_date),
    notes: po.notes ?? "",
    lines: (po.items ?? []).map((item) => ({
      sku: lineSku(item),
      name: lineItemName(item),
      ...printArrivalOf(item),
      reason: po.item_extras?.[item.slug]?.manual_reason ?? null,
      qty: String(item.ordered_qty),
      itemUnitQty: itemUnitEquivalent(item),
      unit: lineUnitName(item),
      unitPrice: formatUnitPrice(item.unit_price, po.currency),
      amount: formatCurrencyAmount(item.line_total, po.currency),
      amountIdr: po.currency === "IDR" ? null : formatIdr(item.line_total_idr),
    })),
    terms: (po.payment_terms ?? []).map((term) => ({
      percent: String(term.percent_of_total), dueDate: formatPrintDate(term.due_date), status: term.status, amount: term.amount,
    })),
    charges: (po.charges ?? []).map((charge) => ({
      label: charge.label, categorySlug: charge.category.slug, categoryName: charge.category.name, treatment: charge.treatment,
      billedBy: charge.billed_by, percentValue: charge.percent_value, amount: charge.amount, amountIdr: charge.amount_idr,
    })),
    chargeDiscount: po.charge_discount ? { amount: po.charge_discount.amount, amountIdr: po.charge_discount.amount_idr } : undefined,
    subtotal: po.subtotal_amount,
    payable: po.supplier_payable_amount,
    payableIdr: po.supplier_payable_amount_idr,
  };
}

/** What the editor knows beyond the form values: the names of the chosen supplier, items, and charge categories. */
export type PoPreviewContext = {
  supplier: { code: string; name: string } | undefined;
  /** `YYYY-MM-DD`: the stored PO date, or today for a new draft. The form holds none (po-date-lock BR2). */
  poDate: string;
  /** "SKU - name" by item id (the item labels of the line editors). */
  itemLabels: ReadonlyMap<string, string>;
  chargeMasters: ReadonlyMap<string, { name: string; treatment: PurchaseChargeTreatmentDTO; billed_by: PurchaseChargeBilledByDTO }>;
  /** True when the values differ from the saved draft, or no draft exists (BR15: the label "Belum disimpan"). */
  unsaved: boolean;
};

const textNumber = (text: string | null | undefined): number | null => {
  const value = Number((text ?? "").trim());
  return (text ?? "").trim() !== "" && Number.isFinite(value) ? value : null;
};

/**
 * The print of the values on the page (BR15): status "Draf", no PO number, and the totals of the preview mirror
 * (`po-charge-scope.ts`). It reads only the values it gets and never calls the API.
 */
function previewToPrintModel(values: PurchaseOrderFormValues, context: PoPreviewContext): PrintModel {
  const currency: Currency = values.currency ?? "IDR";
  const rateValue = currency === "IDR" ? 1 : textNumber(values.exchange_rate);
  const rate = rateValue !== null && rateValue > 0 ? rateValue : undefined;
  const items = values.items ?? [];
  const lineAmounts = items.map((item) => {
    const qty = textNumber(item.ordered_qty);
    const price = textNumber(item.unit_price);
    return qty !== null && price !== null ? round2(qty * price) : null;
  });
  const subtotalRaw = items.reduce((total, item) => total + (Number(item.ordered_qty) * Number(item.unit_price) || 0), 0);
  const scopeCharges = previewChargesFromForm(values.charges ?? [], context.chargeMasters);
  const scopes = summarizeChargeScopes(subtotalRaw, scopeCharges, rate ?? 1);
  const chargeAmounts = previewChargeAmounts(subtotalRaw, scopeCharges, rate ?? 1);
  const discounts = scopeCharges.flatMap((charge, index) => (charge.treatment === "DISCOUNT" ? [chargeAmounts[index]!] : []));
  return {
    currency,
    rateText: rateTextOf(currency, currency === "IDR" ? undefined : rate),
    numberLabel: "",
    numberNote: "",
    statusLabel: purchaseOrderStatusLabel("DRAFT"),
    unsaved: context.unsaved,
    supplier: context.supplier ? `${context.supplier.name} (${context.supplier.code})` : "",
    poDate: formatPrintDate(context.poDate),
    shippingDate: formatPrintDate(values.expected_delivery_date),
    notes: values.notes ?? "",
    lines: items.map((item, index) => {
      const label = context.itemLabels.get(item.item_id) ?? "";
      const separator = label.indexOf(" - ");
      const amount = lineAmounts[index] ?? null;
      return {
        sku: separator < 0 ? "—" : label.slice(0, separator),
        name: separator < 0 ? label || "—" : label.slice(separator + 3),
        arrival: formatPrintDate(item.expected_delivery_date),
        reason: item.manual_reason?.trim() ? item.manual_reason : null,
        qty: (item.ordered_qty ?? "").trim(),
        itemUnitQty: null,
        unit: item.unit_name ?? "—",
        unitPrice: textNumber(item.unit_price) === null ? "" : formatUnitPrice(Number(item.unit_price), currency),
        amount: amount === null ? "" : formatCurrencyAmount(amount, currency),
        amountIdr: currency === "IDR" || amount === null || rate === undefined ? null : formatIdr(round2(amount * rate)),
      };
    }),
    terms: (values.payment_terms ?? []).map((term) => ({
      percent: term.percent_of_total, dueDate: formatPrintDate(term.due_date), status: "",
      amount: round2(scopes.supplierPayable * (textNumber(term.percent_of_total) ?? 0) / 100),
    })),
    charges: (values.charges ?? []).map((charge, index) => ({
      label: charge.label, categorySlug: charge.category_slug, categoryName: context.chargeMasters.get(charge.category_slug)?.name ?? "",
      treatment: scopeCharges[index]?.treatment, billedBy: scopeCharges[index]?.billed_by,
      percentValue: charge.charge_type === "PERCENT" ? textNumber(charge.percent_value) ?? 0 : null,
      amount: chargeAmounts[index]?.amount ?? 0, amountIdr: chargeAmounts[index]?.amountIdr ?? 0,
    })),
    chargeDiscount: discounts.length
      ? { amount: round2(discounts.reduce((total, row) => total + row.amount, 0)), amountIdr: round2(discounts.reduce((total, row) => total + row.amountIdr, 0)) }
      : undefined,
    subtotal: scopes.subtotal,
    payable: scopes.supplierPayable,
    payableIdr: scopes.supplierPayableIdr,
  };
}

function formatPrintDate(value: Date | string | null | undefined, dateStyle: "long" | "medium" = "long"): string {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("id-ID", { dateStyle, timeZone: "Asia/Jakarta" });
}

/**
 * BR9, BR11: the one arrival date of a line, for the header and for the text under the item name. The lead time shows only
 * with the global estimate. The print goes to the supplier, so no segment and no comparison shows.
 */
function printArrivalOf(item: NonNullable<ResponsePurchaseOrderDTO["items"]>[number]): Required<Pick<PrintLine, "arrival" | "arrivalParts">> {
  const { date, basis, days } = arrivalEstimate(item);
  return {
    arrival: formatPrintDate(date),
    arrivalParts: [formatPrintDate(date, "medium"), basis === "GLOBAL" ? leadTimeText(days) : null],
  };
}

function renderFields(fields: ReadonlyArray<readonly [string, string?]>): string {
  return fields.map(([label, value = ""]) =>
    `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`,
  ).join("");
}

function renderProducts(po: PrintModel): string {
  const rows = po.lines.map((line, index) => {
    const details = [...(line.arrivalParts ?? [line.arrival]), line.reason ? `Catatan qty: ${line.reason}` : null].filter(Boolean).join(" · ");
    const equivalent = line.amountIdr === null ? "" : `<small>${escapeHtml(line.amountIdr)}</small>`;
    return `<tr>
      <td class="num">${index + 1}</td>
      <td>${escapeHtml(line.sku)}</td>
      <td>${escapeHtml(line.name)}<small>${escapeHtml(details)}</small></td>
      <td class="num">${escapeHtml(line.qty)}${line.itemUnitQty ? `<small>${escapeHtml(line.itemUnitQty)}</small>` : ""}</td>
      <td>${escapeHtml(line.unit)}</td>
      <td class="num">${escapeHtml(line.unitPrice)}</td>
      <td class="num">${escapeHtml(line.amount)}${equivalent}</td>
    </tr>`;
  });

  return rows.join("") || '<tr><td colspan="7">Belum ada baris PO.</td></tr>';
}

function renderPaymentTerms(po: PrintModel): string {
  return po.terms.map((term, index) => `<tr>
    <th scope="row">${escapeHtml(term.percent)}%</th>
    <td>Term ${index + 1}<small>${escapeHtml(term.status ? `${term.dueDate} · ${term.status}` : term.dueDate)}</small></td>
    <td class="num">${escapeHtml(formatCurrencyAmount(term.amount, po.currency))}</td>
  </tr>`).join("");
}

function renderAmountRow(label: string, value: string, total = false): string {
  return `<tr${total ? ' class="total-row"' : ""}><th scope="row">${escapeHtml(label)}</th><td class="num">${escapeHtml(value)}</td></tr>`;
}

function renderFinancialSummary(po: PrintModel, supplierCharges: PrintCharge[]): string {
  const money = (value: number) => formatCurrencyAmount(value, po.currency);
  const isFreight = (charge: PrintCharge) => charge.categorySlug === "freight" && charge.treatment === "LANDED_COST";
  const discountCharges = supplierCharges.filter((charge) => charge.treatment === "DISCOUNT");
  const discount = po.chargeDiscount ?? (discountCharges.length ? {
    amount: discountCharges.reduce((total, charge) => total + charge.amount, 0),
    amountIdr: discountCharges.reduce((total, charge) => total + charge.amountIdr, 0),
  } : undefined);
  const vat = supplierCharges.filter((charge) => charge.treatment === "INPUT_VAT");
  const freight = supplierCharges.filter(isFreight);
  const otherCosts = supplierCharges.filter((charge) =>
    charge.treatment !== "INPUT_VAT" && charge.treatment !== "DISCOUNT" && !isFreight(charge),
  );
  const sum = (charges: PrintCharge[]) => charges.reduce((amount, charge) => amount + charge.amount, 0);
  const rows = [
    renderAmountRow("Subtotal", money(po.subtotal)),
    renderAmountRow("Discount", discount ? formatDeduction(discount.amount, po.currency) : ""),
    renderAmountRow("PPN", vat.length ? money(sum(vat)) : ""),
    renderAmountRow("Other Cost", otherCosts.length ? money(sum(otherCosts)) : ""),
    renderAmountRow("Shipping & Handling", freight.length ? money(sum(freight)) : ""),
    renderAmountRow("Total Amount", money(po.payable), true),
  ];
  if (po.currency !== "IDR") {
    if (discount) rows.push(renderAmountRow("Discount (IDR)", formatDeduction(discount.amountIdr, "IDR")));
    rows.push(renderAmountRow("Total Amount (IDR)", formatIdr(po.payableIdr), true));
  }
  return rows.join("");
}

function renderCharges(title: string, charges: PrintCharge[], currency: Currency, totalLabel?: string): string {
  if (charges.length === 0) return "";
  const rows = charges.map((charge) => {
    const amount = charge.treatment === "DISCOUNT" ? formatDeduction(charge.amount, currency) : formatCurrencyAmount(charge.amount, currency);
    return `<tr><td>${escapeHtml(charge.label)}</td><td>${escapeHtml(charge.categoryName)}</td>
      <td class="num">${charge.percentValue === null ? "" : escapeHtml(`${charge.percentValue}%`)}</td><td class="num">${escapeHtml(amount)}</td></tr>`;
  }).join("");
  const footer = totalLabel ? `<tfoot><tr class="total-row"><th colspan="3" scope="row">${escapeHtml(totalLabel)}</th>
    <td class="num">${escapeHtml(formatCurrencyAmount(charges.reduce((total, charge) => total + charge.amount, 0), currency))}</td></tr></tfoot>` : "";
  return `<table class="charges"><thead><tr><th class="bar" colspan="4">${escapeHtml(title)}</th></tr>
    <tr><th scope="col">Charge</th><th scope="col">Category</th><th scope="col">Rate</th><th scope="col">Amount</th></tr></thead>
    <tbody>${rows}</tbody>${footer}</table>`;
}

/** The PO Number cell: the number text, and the small note under it when the print has one. */
function renderNumberField(po: PrintModel): string {
  const note = po.numberNote ? `<small>${escapeHtml(po.numberNote)}</small>` : "";
  return `<div><dt>PO Number</dt><dd>${escapeHtml(po.numberLabel)}${note}</dd></div>`;
}

const companyNameOf = (): string => import.meta.env.VITE_PO_PRINT_COMPANY_NAME?.trim() || brand.name;

/** One PO document: header to signature boxes. A split proposal prints two of them in one page flow (BR25). */
function renderPurchaseOrderDocument(po: PrintModel): string {
  const companyName = companyNameOf();
  const companyContact = [
    import.meta.env.VITE_PO_PRINT_ADDRESS,
    import.meta.env.VITE_PO_PRINT_PHONE,
    import.meta.env.VITE_PO_PRINT_EMAIL,
  ].map((value) => value?.trim()).filter(Boolean).join("\n");
  const shippingDate = po.shippingDate;
  const arrivalDates = po.lines.map((line) => line.arrival);
  const [firstArrivalDate] = arrivalDates;
  const supplierCharges = po.charges.filter((charge) => charge.billedBy !== "THIRD_PARTY");
  const thirdPartyCharges = po.charges.filter((charge) => charge.billedBy === "THIRD_PARTY");
  const shippingFields = renderFields([
    ["Shipping Method"],
    ["Tracking Number"],
    ["Estimated Arrival Date", arrivalDates.every((date) => date === firstArrivalDate) ? firstArrivalDate : ""],
  ]);

  return `<div class="document">
  <header class="header">
    <div><p class="company">${escapeHtml(companyName)}</p>
      ${companyContact ? `<p class="company-contact">${escapeHtml(companyContact)}</p>` : ""}
      <small>${escapeHtml(po.statusLabel)}</small>
      ${po.unsaved ? "<small>Belum disimpan</small>" : ""}
      ${shippingDate ? `<small>Expected Shipping Date: ${escapeHtml(shippingDate)}</small>` : ""}</div>
    <div><h1>PURCHASE ORDER</h1><dl class="metadata">${renderFields([["Date", po.poDate]])}${renderNumberField(po)}</dl></div>
  </header>
  <section class="bill">
    <h2 class="bar">BILL TO</h2>
    <div class="bill-fields">
      <dl>${renderFields([
        ["Vendor Quotes Ref"], ["Date"], ["Production Time"], ["Expected Finish Date"],
        ["Currency Rate", po.rateText],
      ])}</dl>
      <dl>${renderFields([
        ["Company Name", po.supplier],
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
        <h2 class="bar">Notes</h2><p class="notes">${escapeHtml(po.notes)}</p>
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
  </div>`;
}

/** The print page: the shared head and styles, then one document per model (two for a split proposal, BR25). */
function renderPurchaseOrderPrintHtml(models: PrintModel[]): string {
  const companyName = companyNameOf();
  const poLabel = models.map((model) => model.numberLabel).filter(Boolean).join(" / ");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(poLabel || "Draf PO")} - ${escapeHtml(companyName)}</title>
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
    .document + .document { margin-top: 12mm; }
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
      .document + .document { margin-top: 0; break-before: page; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <button onclick="window.print()">Cetak / Simpan PDF</button>
    <button onclick="window.close()">Tutup</button>
  </div>
  ${models.map(renderPurchaseOrderDocument).join("\n")}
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
  return printHtmlInHost(async () => renderPurchaseOrderPrintHtml([toPrintModel(po)]));
}

const textOf = (value: unknown): string => (typeof value === "string" || typeof value === "number" ? String(value) : "");
const numberOf = (value: unknown): number => {
  const parsed = typeof value === "number" ? value : Number(textOf(value));
  return Number.isFinite(parsed) ? parsed : 0;
};

const TREATMENTS: readonly PurchaseChargeTreatmentDTO[] = ["LANDED_COST", "INPUT_VAT", "PREPAID_TAX", "PERIOD_EXPENSE", "DISCOUNT"];

/**
 * The print model of one proposed state (api.md → Revision read, `proposed`). The rows are loose JSON. The reader reads exactly the keys
 * that the backend writes (`printModelOf`, revision.proposed.shared.ts; test: po.cross-track-keys.test.ts). That model holds no SKU,
 * arrival date, manual reason, or IDR amount: the SKU, the arrival, and the reason come from the current PO line (matched by
 * `line_slug`), and the IDR amounts from the amount and the rate. A charge row carries its category (`category_slug`, `category_name`,
 * `treatment`, `billed_by`); only an older stored row without them takes the category of the current charge of the same label.
 */
function proposedToPrintModel(po: ResponsePurchaseOrderDTO, proposed: PurchaseOrderRevisionPrintModelDTO, numberLabel: string, numberNote: string): PrintModel {
  const header = proposed.header;
  const currency: Currency = (["IDR", "USD", "CNY", "EUR", "JPY"] as const).find((code) => code === header.currency) ?? po.currency;
  const rate = typeof header.exchange_rate === "number" ? header.exchange_rate : po.exchange_rate;
  const idrOf = (amount: number): number => (currency === "IDR" ? amount : round2(amount * (rate ?? 1)));
  const currentLines = new Map((po.items ?? []).map((item) => [item.slug, item] as const));
  const lines = proposed.lines.map((line): PrintLine => {
    const current = currentLines.get(textOf(line.line_slug));
    const lineTotal = numberOf(line.line_total);
    return {
      sku: current === undefined ? "—" : lineSku(current),
      name: textOf(line.item_name) || "—",
      ...(current === undefined ? { arrival: "" } : printArrivalOf(current)),
      reason: current === undefined ? null : po.item_extras?.[current.slug]?.manual_reason ?? null,
      qty: textOf(line.ordered_qty),
      itemUnitQty: null,
      unit: textOf(line.unit) || "—",
      unitPrice: formatUnitPrice(numberOf(line.unit_price), currency),
      amount: formatCurrencyAmount(lineTotal, currency),
      amountIdr: currency === "IDR" ? null : formatIdr(idrOf(lineTotal)),
    };
  });
  const currentCharges = new Map((po.charges ?? []).map((charge) => [charge.label, charge] as const));
  const charges = proposed.charges.map((charge): PrintCharge => {
    const current = currentCharges.get(textOf(charge.label));
    const amount = numberOf(charge.amount);
    // The category comes from the row (printModelOf writes it); an older stored row without it falls back to the current charge.
    const treatment = TREATMENTS.find((value) => value === charge.treatment) ?? current?.treatment;
    const billedBy = charge.billed_by === "THIRD_PARTY" || charge.billed_by === "SUPPLIER" ? charge.billed_by : current?.billed_by;
    return {
      label: textOf(charge.label), categorySlug: textOf(charge.category_slug) || (current?.category.slug ?? ""),
      categoryName: textOf(charge.category_name) || (current?.category.name ?? ""),
      treatment, billedBy,
      percentValue: charge.percent_value === null || charge.percent_value === undefined ? null : numberOf(charge.percent_value),
      amount, amountIdr: idrOf(amount),
    };
  });
  const payable = numberOf(header.supplier_payable_amount);
  const supplierName = textOf(header.supplier_name);
  return {
    currency,
    rateText: rateTextOf(currency, rate),
    numberLabel,
    numberNote,
    statusLabel: purchaseOrderStatusLabel(po.status),
    unsaved: false,
    supplier: supplierName ? `${supplierName} (${po.supplier.code})` : `${po.supplier.name} (${po.supplier.code})`,
    poDate: formatPrintDate(textOf(header.po_date) || po.po_date),
    shippingDate: formatPrintDate(textOf(header.expected_delivery_date)),
    notes: textOf(header.notes),
    lines,
    terms: proposed.payment_terms.map((term) => ({
      percent: textOf(term.percent_of_total),
      dueDate: formatPrintDate(textOf(term.due_date)),
      status: "",
      amount: numberOf(term.amount),
    })),
    charges,
    chargeDiscount: undefined,
    subtotal: numberOf(header.subtotal_amount),
    payable,
    payableIdr: idrOf(payable),
  };
}

/**
 * Open the proposed state of a waiting revision (U14, BR21): "Menunggu Persetujuan" in the number cell and "Usulan Rev <n>" under it.
 * A split prints PO A and PO B as two documents in one print (BR25). It writes nothing and sends no request.
 */
export function printProposedPurchaseOrder(
  po: ResponsePurchaseOrderDTO,
  revision: { proposed: PurchaseOrderRevisionPrintModelDTO; split: Pick<PurchaseOrderRevisionSplitReadDTO, "proposed_b"> | null },
): Promise<void> {
  return printHtmlInHost(async () => {
    const note = `Usulan Rev ${(po.revision_no ?? 0) + 1}`;
    if (!revision.split) return renderPurchaseOrderPrintHtml([proposedToPrintModel(po, revision.proposed, PO_PENDING_NUMBER_TEXT, note)]);
    return renderPurchaseOrderPrintHtml([
      proposedToPrintModel(po, revision.proposed, PO_PENDING_NUMBER_TEXT, `${note} · PO A`),
      proposedToPrintModel(po, revision.split.proposed_b, PO_PENDING_NUMBER_TEXT, "Usulan PO B"),
    ]);
  });
}

/** Open the values on the page as a draft print (BR15, AC18). Saved or not, it writes nothing and sends no request. */
export function printPurchaseOrderPreview(values: PurchaseOrderFormValues, context: PoPreviewContext): Promise<void> {
  return printHtmlInHost(async () => renderPurchaseOrderPrintHtml([previewToPrintModel(values, context)]));
}
