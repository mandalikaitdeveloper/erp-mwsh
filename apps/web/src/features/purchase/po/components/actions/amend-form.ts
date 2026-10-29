import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { PurchaseChargeBilledByDTO, PurchaseChargeTreatmentDTO, SupplierCurrencyDTO } from "@erp/shared";
import type { PoChargeFlags } from "../../po-flags";
import type { AmendCharge, AmendSnapshot } from "../../po-amend-payload";
import type { AmendTermRow } from "../../po-amend-calc";
import type { RequestPurchaseOrderAmendDTO } from "@erp/shared/purchase/po/amend/amend.schema";

export type AmendLine = { slug: string; label: string; uom: string | null; effectiveQty: number; initialPrice: number; price: string; syncMasterPrice: boolean };
export type AmendState = {
    expectedDeliveryDate: string;
    currency: SupplierCurrencyDTO;
    // Negotiated rate as typed (IDR: "1"); defaults to the PO rate, or to master after a currency change.
    exchangeRate: string;
    lines: AmendLine[];
    // billed_by drives the supplier-payable preview; category names for the picker come from the PO's charge rows.
    // `treatment` lets the Non-PPN switch see an INPUT_VAT charge; it is never sent.
    charges: Array<{ label: string; charge_type: "PERCENT" | "FIXED"; value: string; category_slug: string; billed_by?: PurchaseChargeBilledByDTO; treatment?: PurchaseChargeTreatmentDTO }>;
    terms: AmendTermRow[];
    flags: PoChargeFlags;
};
export type AmendFormValues = AmendState & Pick<RequestPurchaseOrderAmendDTO, "reason">;

const day = (value: Date | string | null | undefined): string => (value ? new Date(value).toISOString().slice(0, 10) : "");

export function amendStateFromDetail(po: ResponsePurchaseOrderDTO): AmendState {
    return {
        expectedDeliveryDate: day(po.expected_delivery_date),
        currency: po.currency,
        exchangeRate: String(po.exchange_rate),
        lines: (po.items ?? []).map((item) => ({
            slug: item.slug, label: `${item.rm.code ?? ""} ${item.rm.name}`.trim(), uom: item.rm.uom,
            effectiveQty: item.ordered_qty - item.cancelled_qty, initialPrice: item.unit_price, price: String(item.unit_price), syncMasterPrice: false,
        })),
        charges: (po.charges ?? []).map((charge) => ({
            label: charge.label, charge_type: charge.charge_type, category_slug: charge.category.slug, billed_by: charge.billed_by, treatment: charge.treatment,
            value: String(charge.charge_type === "PERCENT" ? charge.percent_value ?? 0 : charge.amount),
        })),
        terms: (po.payment_terms ?? []).map((term) => ({ slug: term.slug, amount: term.amount, due_date: day(term.due_date), locked: term.status === "PAID" })),
        flags: { noAdditionalCharges: po.no_additional_charges ?? false, vatExempt: po.vat_exempt ?? false },
    };
}

export const chargesFromState = (charges: AmendState["charges"]): AmendCharge[] => charges.map((charge) => ({
    label: charge.label, charge_type: charge.charge_type, category_slug: charge.category_slug, billed_by: charge.billed_by,
    ...(charge.charge_type === "PERCENT" ? { percent_value: Number(charge.value) } : { fixed_amount: Number(charge.value) }),
}));

export function snapshotFromState(state: AmendState, exchangeRateHistoryId: string | null): AmendSnapshot {
    return {
        expectedDeliveryDate: state.expectedDeliveryDate,
        currency: state.currency,
        exchangeRate: state.currency === "IDR" ? 1 : Number(state.exchangeRate),
        exchangeRateHistoryId,
        items: state.lines.map((line) => ({ slug: line.slug, unitPrice: Number(line.price), syncMasterPrice: line.syncMasterPrice })),
        charges: chargesFromState(state.charges),
        terms: state.terms.map((term) => ({ ...(term.slug === undefined ? {} : { slug: term.slug }), amount: term.amount, due_date: term.due_date })),
        flags: state.flags,
    };
}

// IDR never has a master snapshot (server resolves it as null); a foreign target uses the latest master snapshot.
export function amendSnapshotId(input: { currencyChanged: boolean; targetCurrency: SupplierCurrencyDTO; ratesId: string | null; poSnapshotId: string | null }): string | null {
    if (!input.currencyChanged) return input.poSnapshotId;
    return input.targetCurrency === "IDR" ? null : input.ratesId;
}

const RENDERED_FIELD = /^(reason|items\.\d+\.(item_slug|unit_price|sync_master_price)|charges\.\d+\.(label|category_slug|percent_value|fixed_amount))$/;

// Only paths the drawer renders become field errors; everything else must surface as a global message.
// The server reports `items.<payload index>`; the payload only carries changed rows, so map back by slug.
export function amendFieldPath(path: string | Array<string | number>, items?: { payload: readonly string[]; lines: readonly string[] }): string | null {
    const key = Array.isArray(path) ? path.join(".") : path;
    if (key === "exchange_rate") return "exchangeRate";
    if (!RENDERED_FIELD.test(key)) return null;
    const match = /^items\.(\d+)\.(.+)$/.exec(key);
    if (!match || !items) return key;
    const slug = items.payload[Number(match[1])];
    const line = slug === undefined ? -1 : items.lines.indexOf(slug);
    return line < 0 ? null : `items.${line}.${match[2]}`;
}
