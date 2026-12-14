import {
    RequestPurchaseOrderAmendSchema,
    type RequestPurchaseOrderAmendDTO,
} from "@erp/shared/purchase/po/amend/amend.schema";
import type { SupplierCurrencyDTO } from "@erp/shared";
import type { AmendCalcCharge } from "./po-amend-calc";
import { toChangedFlags, type PoChargeFlags } from "./po-flags";

export type AmendCharge = AmendCalcCharge & { label: string; category_slug: string };
export type AmendSnapshot = {
    expectedDeliveryDate: string;              // YYYY-MM-DD, "" = kosong
    currency: SupplierCurrencyDTO;
    // Negotiated rate; undefined lets a currency change take the master rate by snapshot id.
    exchangeRate?: number;
    exchangeRateHistoryId: string | null;
    // orderedQty: new line quantity (hotfix 2026-11-04); undefined keeps the stored quantity.
    // unitId: the line unit (BR6); a changed unit sends the unit with the quantity and the price (BR24).
    // initialUnitId: the stored line unit of the response; it stands in when the initial snapshot has no unitId.
    items: Array<{ slug: string; unitPrice: number; orderedQty?: number; syncMasterPrice: boolean; unitId?: number; initialUnitId?: number }>;
    charges: AmendCharge[];
    terms: Array<{ slug?: string; amount: number; due_date: string }>;
    // "Tanpa biaya tambahan" and "Non-PPN" (BR14). Optional so an older caller sends none.
    flags?: PoChargeFlags;
    // PO number edit (BR8–BR10). `poDate` is YYYY-MM-DD.
    poDate?: string;
    // The form choice and its optional three-digit sequence.
    numberMode?: "KEEP" | "AUTOMATIC" | "MANUAL";
    sequence?: string;
};

const chargeKey = (charges: readonly AmendCharge[]): string =>
    JSON.stringify(charges.map((c) => [c.label.trim(), c.charge_type, c.percent_value ?? null, c.fixed_amount ?? null, c.category_slug]));
const termKey = (terms: AmendSnapshot["terms"]): string =>
    JSON.stringify(terms.map((t) => [t.slug ?? null, t.amount, t.due_date]));

export function buildPurchaseOrderAmendPayload(input: {
    expectedVersion: number;
    reason: string;
    initial: AmendSnapshot;
    current: AmendSnapshot;
    totalChanged?: boolean;
}): Omit<RequestPurchaseOrderAmendDTO, "idempotency_key"> {
    const { initial, current } = input;
    const payload: Omit<RequestPurchaseOrderAmendDTO, "idempotency_key"> = { expected_version: input.expectedVersion, reason: input.reason.trim() };
    if (initial.expectedDeliveryDate !== current.expectedDeliveryDate) {
        payload.expected_delivery_date = current.expectedDeliveryDate === "" ? null : current.expectedDeliveryDate;
    }
    // Send the date only when it changed. The server builds every number.
    if (current.poDate !== undefined && current.poDate !== initial.poDate) payload.po_date = current.poDate;
    if (current.numberMode === "AUTOMATIC" && current.poDate === initial.poDate) payload.po_number_change = { mode: "AUTOMATIC" };
    if (current.numberMode === "MANUAL") payload.po_number_change = { mode: "MANUAL", sequence: current.sequence ?? "" };
    const currencyChanged = initial.currency !== current.currency;
    if (currencyChanged) {
        payload.currency = current.currency;
        if (current.currency !== "IDR" && current.exchangeRate !== undefined) payload.exchange_rate = current.exchangeRate;
        else payload.expected_exchange_rate_history_id = current.exchangeRateHistoryId;
    } else if (current.currency !== "IDR" && current.exchangeRate !== undefined && current.exchangeRate !== initial.exchangeRate) {
        payload.exchange_rate = current.exchangeRate;
    }
    const initialBySlug = new Map(initial.items.map((item) => [item.slug, item]));
    // sync_master_price only travels with a real price change (amend changes the PO, not master data alone).
    const items = current.items.flatMap((item) => {
        const before = initialBySlug.get(item.slug);
        const priceChanged = currencyChanged || before?.unitPrice !== item.unitPrice;
        const qtyChanged = item.orderedQty !== undefined && before?.orderedQty !== item.orderedQty;
        const storedUnitId = before?.unitId ?? item.initialUnitId;
        const unitChanged = item.unitId !== undefined && storedUnitId !== undefined && storedUnitId !== item.unitId;
        if (!priceChanged && !qtyChanged && !unitChanged) return [];
        return [{
            item_slug: item.slug,
            ...(unitChanged ? { unit_id: item.unitId } : {}),
            ...(priceChanged || unitChanged ? { unit_price: item.unitPrice } : {}),
            ...(qtyChanged || unitChanged ? { ordered_qty: item.orderedQty } : {}),
            ...(priceChanged && item.syncMasterPrice ? { sync_master_price: true } : {}),
        }];
    });
    if (items.length > 0) payload.items = items;
    if (currencyChanged || chargeKey(initial.charges) !== chargeKey(current.charges)) {
        payload.charges = current.charges.map((charge) => ({
            label: charge.label.trim(), charge_type: charge.charge_type, category_slug: charge.category_slug,
            ...(charge.charge_type === "PERCENT" ? { percent_value: charge.percent_value } : { fixed_amount: charge.fixed_amount }),
        }));
    }
    if (input.totalChanged === true || termKey(initial.terms) !== termKey(current.terms)) {
        if (initial.terms.length > 0 || current.terms.length > 0) {
            payload.payment_terms = current.terms.map((term) => ({ ...(term.slug === undefined ? {} : { slug: term.slug }), amount: term.amount, due_date: term.due_date }));
        }
    }
    // A flag goes out only when it differs from the stored value; a flag change alone is a valid change (AC45).
    if (initial.flags && current.flags) Object.assign(payload, toChangedFlags(initial.flags, current.flags));
    const touched = ["expected_delivery_date", "po_date", "po_number_change", "currency", "exchange_rate", "items", "charges", "payment_terms", "no_additional_charges", "vat_exempt"].some((key) => key in payload);
    if (!touched) throw new Error("Tidak ada perubahan pada PO");
    // Validate the wire body but return the input form so dates stay YYYY-MM-DD strings.
    RequestPurchaseOrderAmendSchema.parse({ ...payload, idempotency_key: "00000000-0000-4000-8000-000000000000" });
    return payload;
}

/** The server answer for a manual number another PO or a retired number holds (BR10, BR11). */
export const PO_NUMBER_TAKEN = "Nomor PO sudah dipakai";

/** Identify a taken number by code, with legacy fallback when no code was sent. */
export function isPoNumberTakenError(error: { message: string; body?: unknown }): boolean {
    const body = error.body;
    if (typeof body === "object" && body !== null && "code" in body && typeof body.code === "string") return body.code === "PURCHASE_ORDER_NUMBER_TAKEN";
    if (error.message === PO_NUMBER_TAKEN) return true;
    if (typeof body !== "object" || body === null || !("details" in body) || !Array.isArray(body.details)) return false;
    return body.details.some((detail: unknown) => typeof detail === "object" && detail !== null && "path" in detail
        && Array.isArray(detail.path) && detail.path.length === 2 && detail.path[0] === "po_number_change" && detail.path[1] === "sequence");
}
