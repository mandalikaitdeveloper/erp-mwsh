import type { PurchaseOrderRevisionChangeDTO } from "@erp/shared/purchase/po/revision/revision.schema";
import type { PurchaseOrderSnapshot } from "./revision.snapshot.shared.js";

// The compare view of a PO Revision (transaction-control README BR19; flow.md → Compare view; api.md → Revision read). One function,
// `buildRevisionChanges`, builds `changes[]` for every row status, so the approve dialog and the compare panel show the same rows.
// A status only differs in the two states it compares (an `APPLIED` row: the two snapshots; a waiting row: the current PO and the
// request applied in memory; a returned or withdrawn row: the stored `before` values and the request), never in the builder.
//
// The key set of a row (the web formats a number by the words in the key: price, rate, percent, amount, total, payable):
//   HEADER  po_number, po_date, expected_delivery_date, currency, exchange_rate, vat_exempt, no_additional_charges, notes,
//           subtotal_amount, total_amount, supplier_payable_amount
//   LINE    unit, ordered_qty, unit_price, cancelled_qty (one row per changed field; `line_slug` names the PO line)
//   CHARGE  charge_label, charge_type, charge_percent, charge_amount (a charge that appears or leaves: one `charge_amount` row with a null side)
//   TERM    term_percent, term_due_date, term_amount (a term that appears or leaves: one `term_amount` row with a null side)

export type CompareValue = string | number | boolean | null;

export type ViewHeader = {
    po_number: string | null;
    po_date: string | null;
    expected_delivery_date: string | null;
    currency: string;
    exchange_rate: number;
    vat_exempt: boolean;
    no_additional_charges: boolean;
    notes: string | null;
    subtotal_amount: number;
    total_amount: number;
    supplier_payable_amount: number;
};
export type ViewLine = { id: string; slug: string | null; item_name: string; unit: string; ordered_qty: number; cancelled_qty: number; unit_price: number };
/** A charge keeps its category snapshot (a stored row, a snapshot, or a request): the totals of an in-memory change need the treatment. */
export type ViewCharge = {
    id: string;
    label: string;
    charge_type: "PERCENT" | "FIXED";
    percent_value: number | null;
    amount: number;
    category: { id: number; treatment: "LANDED_COST" | "INPUT_VAT" | "PREPAID_TAX" | "PERIOD_EXPENSE" | "DISCOUNT"; billed_by: "SUPPLIER" | "THIRD_PARTY" };
};
export type ViewTerm = { id: string; percent_of_total: number; due_date: string; amount: number };

/** The state of a PO as the compare reads it: the same shape for a snapshot, the current rows, and a state computed in memory. */
export type PurchaseOrderView = { header: ViewHeader; lines: ViewLine[]; charges: ViewCharge[]; terms: ViewTerm[]; supplier_name: string };

const asString = (value: unknown): string | null => (typeof value === "string" ? value : null);
const asNumber = (value: unknown): number => (typeof value === "string" || typeof value === "number" ? Number(value) : 0);
const asRecord = (value: unknown): Record<string, unknown> => (typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
const asRows = (value: unknown): Array<Record<string, unknown>> => (Array.isArray(value) ? value.map(asRecord) : []);

const TREATMENTS = ["LANDED_COST", "INPUT_VAT", "PREPAID_TAX", "PERIOD_EXPENSE", "DISCOUNT"] as const;
const BILLED_BY = ["SUPPLIER", "THIRD_PARTY"] as const;

/**
 * The category of a snapshot charge (D07). The totals of a state computed from a snapshot need the treatment, so a charge without
 * its category fails closed: a default would count a DISCOUNT or an INPUT_VAT charge as a landed cost.
 */
const categoryOfSnapshotCharge = (charge: Record<string, unknown>): NonNullable<ViewCharge["category"]> => {
    const treatment = TREATMENTS.find((value) => value === charge.treatment);
    const billedBy = BILLED_BY.find((value) => value === charge.billed_by);
    if (typeof charge.category_id !== "number" || treatment === undefined || billedBy === undefined) {
        throw new Error(`The snapshot charge ${asString(charge.id) ?? "?"} has no category (category_id, treatment, billed_by)`);
    }
    return { id: charge.category_id, treatment, billed_by: billedBy };
};

/** The view of a stored snapshot (data.md → Snapshot shape). A snapshot line holds the line id; `slugById` names it. */
export const viewOfSnapshot = (snapshot: PurchaseOrderSnapshot, slugById: ReadonlyMap<string, string>): PurchaseOrderView => {
    const header = asRecord(snapshot.header);
    return {
        header: {
            po_number: asString(header.po_number),
            po_date: asString(header.po_date),
            expected_delivery_date: asString(header.expected_delivery_date),
            currency: asString(header.currency) ?? "",
            exchange_rate: asNumber(header.exchange_rate),
            vat_exempt: header.vat_exempt === true,
            no_additional_charges: header.no_additional_charges === true,
            notes: asString(header.notes),
            subtotal_amount: asNumber(header.subtotal_amount),
            total_amount: asNumber(header.total_amount),
            supplier_payable_amount: asNumber(header.supplier_payable_amount),
        },
        lines: asRows(snapshot.lines).map((line) => ({
            id: asString(line.id) ?? "",
            slug: slugById.get(asString(line.id) ?? "") ?? null,
            item_name: asString(line.item_name) ?? "",
            unit: asString(line.unit) ?? "",
            ordered_qty: asNumber(line.ordered_qty),
            cancelled_qty: asNumber(line.cancelled_qty),
            unit_price: asNumber(line.unit_price),
        })),
        charges: asRows(snapshot.charges).map((charge) => ({
            id: asString(charge.id) ?? "",
            label: asString(charge.label) ?? "",
            charge_type: charge.charge_type === "PERCENT" ? "PERCENT" : "FIXED",
            percent_value: charge.percent_value === null || charge.percent_value === undefined ? null : asNumber(charge.percent_value),
            amount: asNumber(charge.amount),
            category: categoryOfSnapshotCharge(charge),
        })),
        terms: asRows(snapshot.payment_terms).map((term) => ({
            id: asString(term.id) ?? "",
            percent_of_total: asNumber(term.percent_of_total),
            due_date: asString(term.due_date) ?? "",
            amount: asNumber(term.amount),
        })),
        supplier_name: asString(asRecord(header.supplier).name) ?? "",
    };
};

const HEADER_FIELDS: ReadonlyArray<readonly [keyof ViewHeader, string]> = [
    ["po_number", "Nomor PO"],
    ["po_date", "Tanggal PO"],
    ["expected_delivery_date", "ETA"],
    ["currency", "Mata uang"],
    ["exchange_rate", "Kurs"],
    ["vat_exempt", "Bebas PPN"],
    ["no_additional_charges", "Tanpa biaya tambahan"],
    ["notes", "Catatan"],
    ["subtotal_amount", "Subtotal"],
    ["total_amount", "Total"],
    ["supplier_payable_amount", "Tagihan supplier"],
];

const sameValue = (left: CompareValue, right: CompareValue): boolean => left === right;

/**
 * The compare rows of two states, in a fixed order: the header fields, then the changed fields of each line (matched by line id),
 * then each charge and each term (matched by position). A field that did not change gives no row.
 */
export const buildRevisionChanges = (before: PurchaseOrderView, after: PurchaseOrderView): PurchaseOrderRevisionChangeDTO[] => {
    const rows: PurchaseOrderRevisionChangeDTO[] = [];
    const push = (group: PurchaseOrderRevisionChangeDTO["group"], key: string, label: string, lineSlug: string | null, left: CompareValue, right: CompareValue): void => {
        if (!sameValue(left, right)) rows.push({ group, key, label, line_slug: lineSlug, before: left, after: right });
    };
    for (const [field, label] of HEADER_FIELDS) push("HEADER", field, label, null, before.header[field], after.header[field]);

    const afterLines = new Map(after.lines.map((line) => [line.id, line] as const));
    for (const line of before.lines) {
        const next = afterLines.get(line.id);
        if (next === undefined) continue;
        const name = next.item_name || line.item_name;
        const slug = next.slug ?? line.slug;
        push("LINE", "unit", `Satuan ${name}`, slug, line.unit, next.unit);
        push("LINE", "ordered_qty", `Qty ${name}`, slug, line.ordered_qty, next.ordered_qty);
        push("LINE", "unit_price", `Harga ${name}`, slug, line.unit_price, next.unit_price);
        push("LINE", "cancelled_qty", `Qty batal ${name}`, slug, line.cancelled_qty, next.cancelled_qty);
    }

    for (let index = 0; index < Math.max(before.charges.length, after.charges.length); index += 1) {
        const left = before.charges[index];
        const right = after.charges[index];
        const name = right?.label ?? left?.label ?? "";
        if (left === undefined || right === undefined) {
            push("CHARGE", "charge_amount", `Biaya ${name}`, null, left?.amount ?? null, right?.amount ?? null);
            continue;
        }
        push("CHARGE", "charge_label", `Nama biaya ${index + 1}`, null, left.label, right.label);
        push("CHARGE", "charge_type", `Jenis biaya ${name}`, null, left.charge_type, right.charge_type);
        push("CHARGE", "charge_percent", `Persen biaya ${name}`, null, left.percent_value, right.percent_value);
        push("CHARGE", "charge_amount", `Biaya ${name}`, null, left.amount, right.amount);
    }

    for (let index = 0; index < Math.max(before.terms.length, after.terms.length); index += 1) {
        const left = before.terms[index];
        const right = after.terms[index];
        const name = `Termin ${index + 1}`;
        if (left === undefined || right === undefined) {
            push("TERM", "term_amount", name, null, left?.amount ?? null, right?.amount ?? null);
            continue;
        }
        push("TERM", "term_percent", `${name} persen`, null, left.percent_of_total, right.percent_of_total);
        push("TERM", "term_due_date", `${name} jatuh tempo`, null, left.due_date, right.due_date);
        push("TERM", "term_amount", name, null, left.amount, right.amount);
    }
    return rows;
};
