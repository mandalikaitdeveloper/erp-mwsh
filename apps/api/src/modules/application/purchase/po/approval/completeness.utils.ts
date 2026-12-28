import { Prisma } from "@prisma/client";

// The PO completeness gate (README BR5, BR6, BR10; flow.md → Completeness gate). Pure: the caller
// reads every input inside its transaction, after the lock step, and passes the values here.

export type CompletenessItem = {
    slug: string;
    // False when the item of the line is trashed; the gate reports it as `items[<slug>].item` (BR18, T34).
    rmActive: boolean;
    orderedQty: Prisma.Decimal;
    unitPrice: Prisma.Decimal;
    // Master price of the supplier for this RM; undefined when no comparable master price exists.
    masterPrice: Prisma.Decimal | undefined;
    overrideReason: string | null;
    manualReason: string | null;
    // Quantity above the allocation of the line (`manual_qty`, BR6). Read from the stored line.
    manualQty: Prisma.Decimal;
    // Σ over the line's WOs of (WO quantity − reserved by other active POs); null without allocation.
    woOpenQty: Prisma.Decimal | null;
};

export type CompletenessInput = {
    supplierActive: boolean;
    expectedDeliveryDate: Date | null;
    exchangeRate: Prisma.Decimal;
    supplierPayable: Prisma.Decimal;
    termAmounts: readonly Prisma.Decimal[];
    chargeTreatments: readonly string[];
    noAdditionalCharges: boolean;
    vatExempt: boolean;
    items: readonly CompletenessItem[];
};

const hasText = (value: string | null): boolean => value !== null && value.trim().length > 0;

// PU1 (BR6, BR9): the delivery date, the payment terms, and the WO quantity note above an allocation are required again.
// These keys stay optional at submit and approve (BR9). The checks stay in place; remove a key from this set to require it.
// The PO has no destination warehouse (receipt flow BR7): the shipment sets it.
const TEMPORARILY_OPTIONAL_KEYS: ReadonlySet<string> = new Set(["charges", "vat", "override_reason"]);
const required = (key: string): boolean => !TEMPORARILY_OPTIONAL_KEYS.has(key);

/** Returns the missing field keys, in a fixed order; an empty list means the PO is complete. */
export function findMissingFields(input: CompletenessInput): string[] {
    const missing: string[] = [];
    if (!input.supplierActive) missing.push("supplier");
    if (input.items.length === 0 || input.items.some((item) => item.orderedQty.lte(0) || item.unitPrice.lte(0))) missing.push("items");
    for (const item of input.items) {
        if (!item.rmActive) missing.push(`items[${item.slug}].item`);
        // BR6: only an allocated line above its allocation needs the note; a line below the open WO quantity needs none.
        if (item.woOpenQty !== null && item.manualQty.gt(0) && !hasText(item.manualReason) && required("manual_reason")) {
            missing.push(`items[${item.slug}].manual_reason`);
        }
        if ((item.masterPrice === undefined || !item.unitPrice.equals(item.masterPrice)) && !hasText(item.overrideReason) && required("override_reason")) {
            missing.push(`items[${item.slug}].override_reason`);
        }
    }
    // Same bounds as assertPurchaseExchangeRate; a missing master snapshot is not a gap.
    if (input.exchangeRate.lte(0) || input.exchangeRate.gt(1_000_000)) missing.push("exchange_rate");
    if (input.expectedDeliveryDate === null && required("expected_delivery_date")) missing.push("expected_delivery_date");
    const termsTotal = input.termAmounts.reduce((sum, amount) => sum.plus(amount), new Prisma.Decimal(0));
    // Terms must exist and equal the supplier payable (BR9).
    const noTerms = input.termAmounts.length === 0;
    if ((noTerms && required("payment_terms")) || (!noTerms && !termsTotal.equals(input.supplierPayable))) missing.push("payment_terms");
    if (input.chargeTreatments.length === 0 && !input.noAdditionalCharges && required("charges")) missing.push("charges");
    if (!input.chargeTreatments.includes("INPUT_VAT") && !input.vatExempt && required("vat")) missing.push("vat");
    return missing;
}
