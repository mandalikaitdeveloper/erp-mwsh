// The classification of an amend request and its canonical request (transaction-control api.md → Revision classification; BR20,
// BR21; S10). The service computes the changes under the PO lock; these functions only decide and shape. The client never sends a
// type or a flag.

/** The changes that the amend core found against the stored PO (a value equal to the stored one is not a change). */
export type AmendChangeFlags = {
    /** A line `unit_price` differs, or the currency changed (a currency change re-prices every line). */
    unitPrice: boolean;
    orderedQty: boolean;
    unit: boolean;
    currency: boolean;
    exchangeRate: boolean;
    charges: boolean;
    noAdditionalCharges: boolean;
    vatExempt: boolean;
    poDate: boolean;
    poNumber: boolean;
    /** The payment terms changed: only with a changed supplier payable do they join the approval group (BR20, ASSUMPTION-A2). */
    terms: boolean;
    supplierPayable: boolean;
};

export type AmendClassification = {
    outcome: "PENDING" | "APPLIED";
    /** The approval group fields that the request changes, in a fixed order; empty for `APPLIED`. */
    approvalFields: string[];
};

/**
 * BR20: a change of a unit price, an ordered quantity, a unit, the currency, the exchange rate, a charge, the VAT setting, the PO
 * date, the PO number, or the payment terms with a changed supplier payable waits for approval. A change of only the ETA, the
 * notes, or same-payable terms applies at once.
 */
export const classifyAmend = (flags: AmendChangeFlags): AmendClassification => {
    const approvalFields = [
        flags.unitPrice ? "unit_price" : null,
        flags.orderedQty ? "ordered_qty" : null,
        flags.unit ? "unit_id" : null,
        flags.currency ? "currency" : null,
        flags.exchangeRate ? "exchange_rate" : null,
        flags.charges ? "charges" : null,
        flags.noAdditionalCharges ? "no_additional_charges" : null,
        flags.vatExempt ? "vat_exempt" : null,
        flags.poDate ? "po_date" : null,
        flags.poNumber ? "po_number_change" : null,
        flags.terms && flags.supplierPayable ? "payment_terms" : null,
    ].filter((field): field is string => field !== null);
    return { outcome: approvalFields.length > 0 ? "PENDING" : "APPLIED", approvalFields };
};

type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
type JsonObject = { [key: string]: JsonValue };

/** One stored line at request time, keyed by the PO line slug. */
export type StoredAmendLine = { line_slug: string; unit_price: number; ordered_qty: number; unit_id: number | null };

/** The request values and the stored values of the changed fields. `buildAmendRequest` reads the keys that changed. */
export type AmendRequestInput = {
    changed: {
        eta: boolean;
        poDate: boolean;
        numberChange: boolean;
        currency: boolean;
        exchangeRate: boolean;
        /** The PO line slugs whose `items[]` row goes into the request. */
        lineSlugs: ReadonlySet<string>;
        charges: boolean;
        choices: ReadonlyArray<"no_additional_charges" | "vat_exempt">;
        terms: boolean;
    };
    after: {
        expectedDeliveryDate: string | null;
        poDate: string | null;
        numberChange: JsonValue | null;
        currency: string;
        exchangeRate: number | null;
        exchangeRateHistoryId: string | null;
        items: ReadonlyArray<{ item_slug: string; unit_price?: number | undefined; ordered_qty?: number | undefined; unit_id?: number | undefined; sync_master_price?: boolean | undefined }>;
        /** `null`: the request sent no `charges`; the charges changed only because a price moved a percent charge (no key is stored). */
        charges: JsonValue | null;
        choices: { no_additional_charges: boolean; vat_exempt: boolean };
        paymentTerms: JsonValue;
    };
    before: {
        expectedDeliveryDate: string | null;
        poDate: string;
        poNumber: string | null;
        currency: string;
        exchangeRate: number;
        exchangeRateHistoryId: string | null;
        lines: ReadonlyMap<string, StoredAmendLine>;
        charges: JsonValue;
        choices: { no_additional_charges: boolean; vat_exempt: boolean };
        paymentTerms: JsonValue;
    };
};

/**
 * The canonical `request` of an `AMEND` row (data.md → Request shape): `after` holds the changed fields with the request values,
 * `before` the stored value of each at request time (the newer-wins check at the approve, BR21, AC40). Every key of `after` has a
 * key in `before`. A line row is `{ line_slug, unit_price?, ordered_qty?, unit_id?, sync_master_price? }`.
 */
export const buildAmendRequest = (input: AmendRequestInput): { after: JsonObject; before: JsonObject } => {
    const { changed, after: next, before: stored } = input;
    const after: JsonObject = {};
    const before: JsonObject = {};
    if (changed.eta) {
        after.expected_delivery_date = next.expectedDeliveryDate;
        before.expected_delivery_date = stored.expectedDeliveryDate;
    }
    if (changed.poDate) {
        after.po_date = next.poDate;
        before.po_date = stored.poDate;
    }
    if (changed.numberChange) {
        after.po_number_change = next.numberChange;
        before.po_number_change = stored.poNumber;
    }
    if (changed.currency) {
        after.currency = next.currency;
        before.currency = stored.currency;
    }
    if (changed.currency || changed.exchangeRate) {
        if (next.exchangeRate !== null) {
            after.exchange_rate = next.exchangeRate;
            before.exchange_rate = stored.exchangeRate;
        }
        if (changed.currency) {
            after.expected_exchange_rate_history_id = next.exchangeRateHistoryId;
            before.expected_exchange_rate_history_id = stored.exchangeRateHistoryId;
        }
    }
    const lines = next.items.filter((row) => changed.lineSlugs.has(row.item_slug));
    if (lines.length > 0) {
        after.items = lines.map((row) => ({
            line_slug: row.item_slug,
            ...(row.unit_price === undefined ? {} : { unit_price: row.unit_price }),
            ...(row.ordered_qty === undefined ? {} : { ordered_qty: row.ordered_qty }),
            ...(row.unit_id === undefined ? {} : { unit_id: row.unit_id }),
            ...(row.sync_master_price === undefined ? {} : { sync_master_price: row.sync_master_price }),
        }));
        before.items = lines.map((row) => {
            const line = stored.lines.get(row.item_slug);
            if (line === undefined) throw new Error(`The amend request has no stored line ${row.item_slug}`);
            return { ...line };
        });
    }
    if (changed.charges && next.charges !== null) {
        after.charges = next.charges;
        before.charges = stored.charges;
    }
    for (const field of changed.choices) {
        after[field] = next.choices[field];
        before[field] = stored.choices[field];
    }
    if (changed.terms) {
        after.payment_terms = next.paymentTerms;
        before.payment_terms = stored.paymentTerms;
    }
    return { after, before };
};

// ---------------------------------------------------------------------------------------------------------------------------
// The split branch (T33; BR24, BR28; data.md → Request shape, `SPLIT`)
// ---------------------------------------------------------------------------------------------------------------------------

export type SplitRequestInput = {
    /** The moved quantity per PO line: `line_slug` is the PO line slug, `quantity` a decimal string with the line scale. */
    lines: ReadonlyArray<{ line_slug: string; quantity: string }>;
    /** Every FIXED charge of PO A with its mode, `KEEP_ON_A` when the request left it out. */
    charges: ReadonlyArray<{ charge_id: string; mode: "KEEP_ON_A" | "MOVE_TO_B" | "DIVIDE" }>;
    termsB: { mode: "COPY_PATTERN" } | { mode: "MANUAL"; payment_terms: ReadonlyArray<{ amount: number; due_date: string }> };
};

/** The stored canonical `request` of a `SPLIT` row (data.md → Request shape). The approve reads it back with this type. */
export type StoredSplitRequest = {
    lines: Array<{ line_slug: string; quantity: string }>;
    charges: Array<{ charge_id: string; mode: "KEEP_ON_A" | "MOVE_TO_B" | "DIVIDE" }>;
    terms_b: { mode: "COPY_PATTERN" } | { mode: "MANUAL"; payment_terms: Array<{ amount: number; due_date: string }> };
};

/**
 * The canonical `request` of a `SPLIT` row (data.md → Request shape). It holds the resolved ids only: the request slugs of a line
 * and a charge are resolved under the PO lock, so a rename or a replaced row cannot change what the approve applies (S10).
 */
export const buildSplitRequest = (input: SplitRequestInput): StoredSplitRequest => ({
    lines: input.lines.map((line) => ({ line_slug: line.line_slug, quantity: line.quantity })),
    charges: input.charges.map((charge) => ({ charge_id: charge.charge_id, mode: charge.mode })),
    terms_b: input.termsB.mode === "COPY_PATTERN"
        ? { mode: "COPY_PATTERN" }
        : { mode: "MANUAL", payment_terms: input.termsB.payment_terms.map((term) => ({ amount: term.amount, due_date: term.due_date })) },
});
